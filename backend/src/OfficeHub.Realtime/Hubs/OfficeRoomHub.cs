using OfficeHub.BuildingBlocks.Http;
using System.Diagnostics;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Realtime.Auth;
using OfficeHub.Realtime.Chat;
using OfficeHub.Realtime.Screens;
using OfficeHub.Realtime.Simulation;
using OfficeHub.Realtime.Voice;

namespace OfficeHub.Realtime.Hubs;

public sealed record PlayerDto(string Id, string Name, float X, float Z, float R, byte Anim, string? Look = null, bool Bot = false, string? Status = null,
    BotAlertDto? Alert = null);
public sealed record BotAlertDto(string Kind, string Text, BotAlertItemDto[] Items);
public sealed record BotAlertItemDto(string Kind, string? Code, string Title, string? Link);
public sealed record PositionDto(string Id, float X, float Z, float R, byte Anim);
public sealed record WelcomeDto(string SelfId, string MapName, PlayerDto[] Players);
// At là chuỗi ISO 8601 UTC 'Z' vì MessagePack không có kiểu thời điểm chuẩn cho JS
public sealed record ChatDto(string Id, string Name, string Text, string At, string Channel = "office", string? RoomId = null, string? RoomName = null,
    OfficeHub.Realtime.Chat.ChatMentionDto[]? Mentions = null);

public interface IOfficeClient
{
    Task Welcome(WelcomeDto welcome);
    Task PlayerJoined(PlayerDto player);
    Task PlayerLeft(string id);
    Task Positions(PositionDto[] positions);
    Task Chat(ChatDto message);
    Task Teleport(float x, float z);
    Task Kicked(string reason);
    Task LookChanged(string id, string? look);
    Task NameChanged(string id, string name);
    Task ScreenChanged(string roomId, ScreenDto? screen);
    Task BotStatus(string id, string? status);
    Task BotAlert(string id, BotAlertDto? alert);
    Task BotActivity(BotActivityDto batch);
    Task BotWatchEnded(string botId, string reason);
}

[Authorize]
public sealed class OfficeRoomHub(Presence presence, BotPresence bots, OfficeMap map, SessionValidator sessions, VoiceGuard voice, RoomScreens screens, BotScreens botScreens,
    BotWatch botWatch, ChatApi chatApi, ChatFanout chatFanout, TimeProvider clock, ILogger<OfficeRoomHub> log) : Hub<IOfficeClient>
{
    public const string Path = "/rt/hub/office";
    public const string OfficeGroup = "office";
    private const string Room = OfficeGroup;
    private const float MaxSpeed = 7f, Slack = 2.5f;
    private const float MaxStepSeconds = 1f;
    private const byte AnimSit = 2;

    private string UserId => Context.UserIdentifier ?? throw new HubException("unauthorized");

    public override async Task OnConnectedAsync()
    {
        if (Context.User?.HasClaim(ClaimNames.MustChangePassword, "true") == true || Context.User?.MustSetup() == true)
        {
            Context.Abort();
            return;
        }
        var authCookie = SessionValidator.AuthCookieHeader(Context.GetHttpContext()?.Request.Headers.Cookie.ToString());
        var (state, look, freshName) = await sessions.CheckWithProfileAsync(authCookie, Context.ConnectionAborted);
        if (state == SessionState.Invalid)
        {
            await Clients.Caller.Kicked(SessionWatch.ExpiredReason);
            Context.Abort();
            return;
        }
        var name = freshName ?? Context.User?.FindFirstValue(ClaimNames.FullName) ?? Context.User?.Identity?.Name ?? "?";
        var p = new Player
        {
            UserId = UserId, Name = name, ConnectionId = Context.ConnectionId, Context = Context, AuthCookie = authCookie, Look = look,
            X = (float)map.Spawn.X, Z = (float)map.Spawn.Z, LastMoveTicks = Stopwatch.GetTimestamp(), LastActiveAt = clock.GetUtcNow(),
        };
        var old = presence.Add(p);
        if (old is not null)
        {
            await Clients.Client(old.ConnectionId).Kicked("Tài khoản vừa đăng nhập ở nơi khác");
            _ = Task.Delay(500).ContinueWith(_ => old.Context.Abort(), TaskScheduler.Default);
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, Room);
        await Clients.Caller.Welcome(new WelcomeDto(UserId, map.Name,
            [.. presence.All.Select(ToDto), .. bots.All.Where(b => !presence.TryGet(b.UserId, out _)).Select(b => ToDto(b, map))]));
        if (bots.TryGet(p.UserId, out _)) await Clients.OthersInGroup(Room).PlayerLeft(p.UserId);
        await Clients.OthersInGroup(Room).PlayerJoined(ToDto(p));
        log.LogInformation("{User} vào văn phòng ({Count} online)", name, presence.Count);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        botWatch.Stop(Context.ConnectionId);
        if (Context.UserIdentifier is not { } uid || !presence.TryGet(uid, out var p) || !presence.Remove(uid, Context.ConnectionId)) return;
        if (p.VoiceRoom is { } voiceRoom) voice.Kick(voiceRoom, uid);
        await Clients.OthersInGroup(Room).PlayerLeft(uid);
        if (bots.TryGet(uid, out var bot)) await Clients.OthersInGroup(Room).PlayerJoined(ToDto(bot, map));
    }

    public async Task Move(float x, float z, float r, byte anim)
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        if (!float.IsFinite(x) || !float.IsFinite(z) || !float.IsFinite(r) || anim > AnimSit) return;
        var now = Stopwatch.GetTimestamp();
        var elapsed = (float)Stopwatch.GetElapsedTime(p.LastMoveTicks, now).TotalSeconds;
        var allowed = MaxSpeed * MathF.Min(elapsed, MaxStepSeconds) + Slack;
        var dist = MathF.Sqrt((x - p.X) * (x - p.X) + (z - p.Z) * (z - p.Z));
        if (!map.CanStand(x, z) || dist > allowed)
        {
            await Clients.Caller.Teleport(p.X, p.Z);
            return;
        }
        var before = RoomOf(p);
        lock (p)
        {
            p.X = x; p.Z = z; p.R = r; p.Anim = anim; p.Dirty = true;
            p.LastMoveTicks = now;
            p.LastActiveAt = clock.GetUtcNow();
        }
        if (RoomOf(p) is { } after && after.Id != before?.Id)
        {
            JoinRoomChannelInBackground(p, after.Id);
            if (screens.Get(after.Id) is { } screen) await Clients.Caller.ScreenChanged(after.Id, screen);
        }
    }

    private void JoinRoomChannelInBackground(Player p, string roomId)
    {
        lock (p.JoinedRooms) { if (p.JoinedRooms.Contains(roomId)) return; }
        _ = Task.Run(async () =>
        {
            try
            {
                await chatApi.JoinRoomAsync(p.UserId, roomId);
                lock (p.JoinedRooms) p.JoinedRooms.Add(roomId);
            }
            catch (Exception ex)
            {
                log.LogWarning("Chưa cấp được quyền kênh chat phòng {Room} cho {User}: {Message}", roomId, p.Name, ex.Message);
            }
        });
    }

    public async Task RefreshLook()
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        var now = clock.GetUtcNow();
        if (now - p.LastLookAt < TimeSpan.FromSeconds(2)) throw new HubException("Đổi nhân vật chậm lại một chút");
        p.LastLookAt = now;
        var (state, look, _) = await sessions.CheckWithProfileAsync(p.AuthCookie, Context.ConnectionAborted);
        if (state != SessionState.Valid) throw new HubException("Chưa tải được nhân vật mới, thử lại sau");
        p.Look = look;
        await Clients.Group(Room).LookChanged(p.UserId, look);
    }

    private PlayerDto ToDto(Player p) =>
        bots.TryGet(p.UserId, out var b)
            ? new(p.UserId, p.Name, p.X, p.Z, p.R, p.Anim, p.Look, Status: b.Activity, Alert: AlertOf(b))
            : new(p.UserId, p.Name, p.X, p.Z, p.R, p.Anim, p.Look);

    internal static PlayerDto ToDto(Bot b, OfficeMap map) => new(b.UserId, b.Name, b.X, b.Z, b.R, b.Anim, b.Look, true, b.Activity, AlertOf(b));

    public static BotAlertDto? AlertOf(Bot b)
    {
        var (error, waiting) = (b.Error, b.Waiting);
        if (error is null && waiting.Count == 0) return null;
        var items = new List<BotAlertItemDto>(waiting.Count + 1);
        if (error is not null)
            items.Add(new BotAlertItemDto("error", BotPresence.CodeOf(error.Task), error.Task ?? error.Text, TaskLink(error.ProjectId, error.TaskId)));
        foreach (var w in waiting) items.Add(new BotAlertItemDto(w.Kind, w.Code, w.Title, TaskLink(w.ProjectId, w.TaskId)));
        var text = BotPresence.AttentionBubble(error, waiting) ?? "";
        return new BotAlertDto(error is not null ? "error" : "waiting", text, [.. items]);
    }

    private static string? TaskLink(Guid? projectId, Guid? taskId) =>
        projectId is { } p && taskId is { } t && p != Guid.Empty && t != Guid.Empty ? $"/projects/{p}?task={t}" : null;

    public async Task SendChat(string text)
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        text = (text ?? "").Trim();
        if (text.Length == 0) return;
        if (text.Length > 200) text = text[..200];
        var now = clock.GetUtcNow();
        if (now - p.LastChatAt < TimeSpan.FromSeconds(1)) throw new HubException("Gửi chậm lại một chút");
        p.LastChatAt = now;
        p.LastActiveAt = now;
        var result = await chatApi.SendAsync(p.AuthCookie, ChatApi.OfficeId, text, null, null, Context.ConnectionAborted);
        await chatFanout.PublishMessageAsync(result);
    }

    public async Task SendRoomChat(string text)
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        text = (text ?? "").Trim();
        if (text.Length == 0) return;
        if (text.Length > 200) text = text[..200];
        var now = clock.GetUtcNow();
        if (now - p.LastChatAt < TimeSpan.FromSeconds(1)) throw new HubException("Gửi chậm lại một chút");
        var room = RoomOf(p);
        if (room is null) throw new HubException("Bạn đang ở khu mở — vào một phòng có tường để chat riêng trong phòng");
        p.LastChatAt = now;
        p.LastActiveAt = now;
        await EnsureRoomChannelAsync(p, room.Id);
        var result = await chatApi.SendAsync(p.AuthCookie, ChatApi.RoomConversation(room.Id), text, null, null, Context.ConnectionAborted);
        await chatFanout.PublishMessageAsync(result);
    }

    private async Task EnsureRoomChannelAsync(Player p, string roomId)
    {
        lock (p.JoinedRooms) { if (p.JoinedRooms.Contains(roomId)) return; }
        try
        {
            await chatApi.JoinRoomAsync(p.UserId, roomId, Context.ConnectionAborted);
        }
        catch (Exception ex) when (ex is HubException or HttpRequestException)
        {
            log.LogWarning("Chưa cấp được quyền kênh chat phòng {Room} cho {User}: {Message}", roomId, p.Name, ex.Message);
            throw new HubException("Chưa vào được kênh chat của phòng, thử lại sau");
        }
        lock (p.JoinedRooms) p.JoinedRooms.Add(roomId);
    }

    public ScreenDto? GetScreen() =>
        presence.TryGet(UserId, out var p) && p.ConnectionId == Context.ConnectionId && RoomOf(p) is { } room ? screens.Get(room.Id) : null;

    public async Task PinScreen(string assetId)
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        if (!Guid.TryParse(assetId, out var id)) throw new HubException("Tài liệu không hợp lệ");
        var room = RoomOf(p) ?? throw new HubException("Vào một phòng có tường (phòng họp…) để chiếu tài liệu lên màn hình");
        var now = clock.GetUtcNow();
        if (now - p.LastScreenAt < TimeSpan.FromSeconds(3)) throw new HubException("Chiếu chậm lại một chút");
        p.LastScreenAt = now;
        var (screen, error) = await screens.FetchAsync(p.AuthCookie, id, room, p.Name, Context.ConnectionAborted);
        if (screen is null) throw new HubException(error ?? "Chưa chiếu được tài liệu");
        if (botScreens.Get(room.Id) is { } bot) botScreens.End(room.Id, bot);
        screens.Set(screen);
        await Clients.Clients(InRoom(room.Id)).ScreenChanged(room.Id, screen);
        log.LogInformation("{User} chiếu tài liệu {Asset} ở {Room}", p.Name, id, room.Name);
    }

    public async Task ClearScreen()
    {
        if (!presence.TryGet(UserId, out var p) || p.ConnectionId != Context.ConnectionId) return;
        var room = RoomOf(p) ?? throw new HubException("Bạn không ở trong phòng nào");
        botScreens.MarkCleared(room.Id, clock.GetUtcNow());
        if (botScreens.Get(room.Id) is { } bot) botScreens.End(room.Id, bot);
        if (screens.Clear(room.Id)) await Clients.Clients(InRoom(room.Id)).ScreenChanged(room.Id, null);
    }

    public BotWatchDto WatchBot(string botUserId)
    {
        var (result, error) = botWatch.Start(Context.ConnectionId, UserId, (botUserId ?? "").Trim());
        return result ?? throw new HubException(error ?? "Chưa xem được bot này");
    }

    public void UnwatchBot() => botWatch.Stop(Context.ConnectionId);

    private List<string> InRoom(string roomId) => presence.All.Where(o => RoomOf(o)?.Id == roomId).Select(o => o.ConnectionId).ToList();

    private Simulation.Room? RoomOf(Player p) => map.WallRoomOf(p);
}
