using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Notification.Infrastructure;

namespace OfficeHub.Modules.Notification.Features;

public sealed record NotificationTargetDto(string Type, Guid? Id, IReadOnlyDictionary<string, string>? Params);
public sealed record NotificationDto(Guid Id, string Category, string Title, string Body, NotificationTargetDto Target, DateTimeOffset CreatedAt, bool Read);
public sealed record NotificationListDto(int UnreadCount, IReadOnlyList<NotificationDto> Items);
public sealed record UnreadCountDto(int Count);
public sealed record PushTokenRequest(string Token);
public sealed record NotificationPreferencesDto(bool EmailEnabled);

public sealed record NotificationPage(IReadOnlyList<NotificationDto> Items, int Total, int Page, int PageSize, int UnreadCount)
    : PagedResult<NotificationDto>(Items, Total, Page, PageSize);

internal static class NotificationEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/", ListAsync);
        g.MapGet("/unread-count", UnreadCountAsync);
        g.MapPost("/{id:guid}/read", ReadAsync);
        g.MapPost("/read-all", ReadAllAsync);
        g.MapPut("/push-tokens", RegisterPushTokenAsync);
        g.MapDelete("/push-tokens", UnregisterPushTokenAsync);
        g.MapGet("/preferences", GetPreferencesAsync);
        g.MapPut("/preferences", SavePreferencesAsync);
    }

    private static async Task<Results<Ok<NotificationListDto>, Ok<NotificationPage>>> ListAsync(int? take, int? page, int? pageSize, bool? unread,
        ClaimsPrincipal user, NotificationDbContext db, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var mine = db.Notifications.AsNoTracking().Where(x => x.UserId == uid);
        var unreadCount = await mine.CountAsync(x => x.ReadAt == null, ct);
        var q = unread == true ? mine.Where(x => x.ReadAt == null) : mine;
        var rows = q.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
            .Select(x => new Row(x.Id, x.Category, x.Title, x.Body, x.TargetType, x.TargetId, x.TargetParams, x.CreatedAt, x.ReadAt != null));
        if (page is { } pg)
        {
            var p = await rows.ToPagedAsync(pg, pageSize, ct);
            return TypedResults.Ok(new NotificationPage([.. p.Items.Select(ToDto)], p.Total, p.Page, p.PageSize, unreadCount));
        }
        var items = await rows.Take(Math.Clamp(take ?? 20, 1, 100)).ToListAsync(ct);
        return TypedResults.Ok(new NotificationListDto(unreadCount, [.. items.Select(ToDto)]));
    }

    private sealed record Row(Guid Id, string Category, string Title, string Body, string TargetType, Guid? TargetId, string? TargetParams,
        DateTimeOffset CreatedAt, bool Read);

    private static NotificationDto ToDto(Row r) => new(r.Id, r.Category, r.Title, r.Body,
        new NotificationTargetDto(r.TargetType, r.TargetId, Domain.NotificationTargets.ParseParams(r.TargetParams)),
        r.CreatedAt, r.Read);

    private static async Task<Ok<UnreadCountDto>> UnreadCountAsync(ClaimsPrincipal user, NotificationDbContext db, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        return TypedResults.Ok(new UnreadCountDto(await db.Notifications.CountAsync(x => x.UserId == uid && x.ReadAt == null, ct)));
    }

    private static async Task<Results<NoContent, NotFound>> ReadAsync(Guid id, ClaimsPrincipal user, NotificationDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var n = await db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == uid, ct);
        if (n is null) return TypedResults.NotFound();
        n.ReadAt ??= clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<NoContent> ReadAllAsync(ClaimsPrincipal user, NotificationDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var now = clock.GetUtcNow();
        await db.Notifications.Where(x => x.UserId == uid && x.ReadAt == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.ReadAt, now), ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<NotificationPreferencesDto>> GetPreferencesAsync(ClaimsPrincipal user, NotificationDbContext db, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var p = await db.Preferences.AsNoTracking().FirstOrDefaultAsync(x => x.UserId == uid, ct);
        return TypedResults.Ok(new NotificationPreferencesDto(p?.EmailEnabled ?? true));
    }

    private static async Task<Ok<NotificationPreferencesDto>> SavePreferencesAsync(NotificationPreferencesDto req, ClaimsPrincipal user,
        NotificationDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var p = await db.Preferences.FirstOrDefaultAsync(x => x.UserId == uid, ct);
        if (p is null) db.Preferences.Add(p = new Domain.NotificationPreference { UserId = uid });
        p.EmailEnabled = req.EmailEnabled;
        p.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new NotificationPreferencesDto(p.EmailEnabled));
    }

    private static async Task<Results<NoContent, ValidationProblem>> RegisterPushTokenAsync(PushTokenRequest req, ClaimsPrincipal user,
        NotificationDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var v = new Validation();
        v.Required(req.Token, "token", "Token").MaxLength(req.Token, 400, "token", "Token");
        if (v.Failed) return v.Problem();

        var uid = user.GetUserId()!.Value;
        var now = clock.GetUtcNow();
        var existing = await db.PushTokens.FirstOrDefaultAsync(t => t.Token == req.Token, ct);
        if (existing is null) db.PushTokens.Add(new Domain.PushToken { UserId = uid, Token = req.Token, CreatedAt = now, LastSeenAt = now });
        else { existing.UserId = uid; existing.LastSeenAt = now; }
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<NoContent> UnregisterPushTokenAsync([FromBody] PushTokenRequest req, ClaimsPrincipal user, NotificationDbContext db,
        CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        await db.PushTokens.Where(t => t.Token == req.Token && t.UserId == uid).ExecuteDeleteAsync(ct);
        return TypedResults.NoContent();
    }
}
