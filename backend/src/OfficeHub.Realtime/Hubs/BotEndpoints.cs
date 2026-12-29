using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.Realtime.Simulation;

namespace OfficeHub.Realtime.Hubs;

public static class BotEndpoints
{
    public static void MapBots(this IEndpointRouteBuilder app)
    {
        app.MapPost(BotActivityRoute.Path, ReportAsync);
        app.MapPost(ChatRelayRoute.Path, RelayChatAsync);
        app.MapPost(BotMoveRoute.Path, MoveAsync);
        app.MapGet(BotMoveRoute.PlacesPath, PlacesAsync);
        app.MapGet(OfficePresenceRoute.Path, OfficePresence);
    }

    private static IResult OfficePresence(HttpRequest http, IOptions<ChatSettings> settings, Presence presence, BotPresence bots, OfficeMap map, TimeProvider clock) =>
        BotActivityRoute.KeyMatches(http.Headers[BotActivityRoute.KeyHeader].ToString(), settings.Value.ApiRealtimeKey)
            ? Results.Ok(OfficeRoster.Build(presence, bots, map, clock.GetUtcNow()))
            : Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized);

    private static List<OfficePlace> PlacesFor(string? userId, OfficeMap map, Presence presence) =>
        OfficePlaces.List(map, presence.All.Select(p => (p.UserId, p.Name)), userId);

    private static IResult PlacesAsync(string? userId, HttpRequest http, IOptions<ChatSettings> settings, OfficeMap map, Presence presence)
    {
        if (!BotActivityRoute.KeyMatches(http.Headers[BotActivityRoute.KeyHeader].ToString(), settings.Value.McpRealtimeKey))
            return Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized);
        return Results.Ok(PlacesFor(userId, map, presence).Select(p => new OfficePlaceInfo(p.Id, p.Kind, p.Name)));
    }

    private static async Task<IResult> MoveAsync(BotMove body, HttpRequest http, IOptions<ChatSettings> settings, BotPresence bots,
        Presence presence, OfficeMap map, IHubContext<OfficeRoomHub, IOfficeClient> hub, TimeProvider clock, Screens.BotScreens shows, Screens.RoomScreens screens)
    {
        if (!BotActivityRoute.KeyMatches(http.Headers[BotActivityRoute.KeyHeader].ToString(), settings.Value.McpRealtimeKey))
            return Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized);
        var a = body?.Activity;
        if (a is null || a.UserId == Guid.Empty || string.IsNullOrWhiteSpace(a.Name) || string.IsNullOrWhiteSpace(body!.Place))
            return Results.Problem("Thiếu bot / chỗ cần tới", statusCode: StatusCodes.Status400BadRequest);
        var userId = a.UserId.ToString();
        if (presence.TryGet(userId, out _))
            return Results.Problem("Tài khoản này đang được người thật dùng trong văn phòng 3D — bot không tự di chuyển được lúc này",
                statusCode: StatusCodes.Status409Conflict);

        var places = PlacesFor(userId, map, presence);
        var place = OfficePlaces.Resolve(body.Place, places, out var ambiguous);
        if (place is null)
        {
            var hint = ambiguous.Count > 0 ? ambiguous : places;
            return Results.Json(new
            {
                title = ambiguous.Count > 0 ? $"\"{body.Place}\" khớp nhiều chỗ — chọn một" : $"Không tìm thấy chỗ \"{body.Place}\"",
                status = 404,
                places = hint.Take(40).Select(p => new OfficePlaceInfo(p.Id, p.Kind, p.Name)),
            }, statusCode: StatusCodes.Status404NotFound);
        }

        var (bot, placed) = bots.Record(a, clock.GetUtcNow());
        var group = hub.Clients.Group(OfficeRoomHub.OfficeGroup);
        if (placed) { await group.PlayerLeft(bot.UserId); await group.PlayerJoined(OfficeRoomHub.ToDto(bot, map)); }
        await group.BotStatus(bot.UserId, bot.Activity);

        if (bots.GoTo(userId, place, out var distance) is { } err) return Results.Problem(err, statusCode: StatusCodes.Status409Conflict);
        await BotScreenEndpoints.SweepAsync(shows, bots, screens, presence, map, hub, clock.GetUtcNow());
        return Results.Ok(new BotMoveResult(new OfficePlaceInfo(place.Id, place.Kind, place.Name), bot.Spot?.PlaceName ?? place.Name,
            Math.Round(distance, 1), Math.Round(distance / BotPresence.Speed, 1), bot.Spot?.Sit == true));
    }

    private static async Task<IResult> RelayChatAsync(Chat.SendResultDto body, HttpRequest http, IOptions<ChatSettings> settings, Chat.ChatFanout fanout)
    {
        if (!BotActivityRoute.KeyMatches(http.Headers[BotActivityRoute.KeyHeader].ToString(), settings.Value.McpRealtimeKey))
            return Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized);
        if (body?.Message is not { } m || m.Id == Guid.Empty || m.SenderId == Guid.Empty || !m.ByBot)
            return Results.Problem("Chỉ chuyển tiếp tin của bot", statusCode: StatusCodes.Status400BadRequest);
        await fanout.PublishMessageAsync(body);
        return Results.NoContent();
    }

    private static async Task<IResult> ReportAsync(BotActivity body, HttpRequest http, IOptions<ChatSettings> settings, BotPresence bots,
        Presence presence, OfficeMap map, IHubContext<OfficeRoomHub, IOfficeClient> hub, TimeProvider clock)
    {
        if (!BotActivityRoute.KeyMatches(http.Headers[BotActivityRoute.KeyHeader].ToString(), settings.Value.McpRealtimeKey))
            return Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized);
        if (body.UserId == Guid.Empty || string.IsNullOrWhiteSpace(body.Name) || string.IsNullOrWhiteSpace(body.Activity))
            return Results.Problem("Thiếu userId / name / activity", statusCode: StatusCodes.Status400BadRequest);

        var errorBefore = bots.TryGet(body.UserId.ToString(), out var known) ? known.Error : null;
        var (bot, placed) = bots.Record(body, clock.GetUtcNow());
        var group = hub.Clients.Group(OfficeRoomHub.OfficeGroup);
        if (!presence.TryGet(bot.UserId, out _) && placed)
        {
            await group.PlayerLeft(bot.UserId);
            await group.PlayerJoined(OfficeRoomHub.ToDto(bot, map));
        }
        await group.BotStatus(bot.UserId, bot.Activity);
        if (!Equals(errorBefore, bot.Error) && !(placed && !presence.TryGet(bot.UserId, out _))) await group.BotAlert(bot.UserId, OfficeRoomHub.AlertOf(bot));
        return Results.NoContent();
    }
}

public sealed class BotSweeper(BotPresence bots, Presence presence, IHubContext<OfficeRoomHub, IOfficeClient> hub, TimeProvider clock,
    Screens.BotScreens shows, Screens.RoomScreens screens, OfficeMap map, BotActivityFeed feed, ILogger<BotSweeper> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15));
        while (await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                foreach (var b in bots.Expire(clock.GetUtcNow()))
                {
                    feed.Clear(b.UserId);
                    var group = hub.Clients.Group(OfficeRoomHub.OfficeGroup);
                    if (presence.TryGet(b.UserId, out _)) { await group.BotStatus(b.UserId, null); await group.BotAlert(b.UserId, null); }
                    else await group.PlayerLeft(b.UserId);
                }
                bots.Settle(clock.GetUtcNow());
                feed.Sweep(clock.GetUtcNow());
                await BotScreenEndpoints.SweepAsync(shows, bots, screens, presence, map, hub, clock.GetUtcNow());
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Lỗi quét bot offline");
            }
        }
    }
}
