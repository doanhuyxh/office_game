using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record SessionDto(Guid Id, string? Browser, string? Os, string? UserAgent, string? Ip, DateTimeOffset SignedInAt,
    DateTimeOffset LastSeenAt, bool Current);
public sealed record SessionListDto(bool ConfirmRequired, int MaxDevices, List<SessionDto> Sessions);
public sealed record RevokeSessionsRequest(string? Confirm = null);
public sealed record RevokedSessionsDto(int Revoked);

internal static class SessionEndpoints
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth/sessions").WithTags("Auth").RequireAuthorization().RequireRateLimiting(RateLimits.Auth);
        g.MapGet("/", ListAsync);
        g.MapDelete("/{id:guid}", RevokeAsync);
        g.MapPost("/revoke-others", RevokeOthersAsync);
    }

    private static async Task<Results<Ok<SessionListDto>, ProblemHttpResult>> ListAsync(
        ClaimsPrincipal user, UserSessions sessions, RuntimeConfig runtime, TimeProvider clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return WebOnly();
        var current = user.GetSessionId();
        var rows = await sessions.ActiveAsync(user.GetUserId()!.Value, ct);
        var recent = ReauthRules.IsRecentLogin(rows.FirstOrDefault(x => x.Id == current)?.SignedInAt, clock.GetUtcNow());
        return TypedResults.Ok(new SessionListDto(!recent, runtime.Session.MaxDevices, rows
            .OrderByDescending(x => x.Id == current).ThenByDescending(x => x.LastSeenAt)
            .Select(x => new SessionDto(x.Id, x.Browser, x.Os, x.UserAgent, x.Ip, x.SignedInAt, x.LastSeenAt, x.Id == current))
            .ToList()));
    }

    private static async Task<Results<NoContent, NotFound, ValidationProblem, ProblemHttpResult>> RevokeAsync(
        Guid id, [FromBody] RevokeSessionsRequest? req, ClaimsPrincipal user, UserSessions sessions, UserManager<AppUser> users,
        IHttpContextAccessor http, TimeProvider clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return WebOnly();
        var rows = await sessions.ActiveAsync(user.GetUserId()!.Value, ct);
        var target = rows.FirstOrDefault(x => x.Id == id);
        if (target is null) return TypedResults.NotFound();
        var current = user.GetSessionId();
        if (id == current) return Problems.Conflict("Đây là phiên hiện tại, dùng Đăng xuất");
        if (!await ReauthAsync(users, user, rows.FirstOrDefault(x => x.Id == current), req?.Confirm, clock.GetUtcNow())) return ConfirmError();
        await sessions.RevokeByUserAsync([target], current, AuditActor.From(http), ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<RevokedSessionsDto>, ValidationProblem, ProblemHttpResult>> RevokeOthersAsync(
        [FromBody] RevokeSessionsRequest? req, ClaimsPrincipal user, UserSessions sessions, UserManager<AppUser> users,
        IHttpContextAccessor http, TimeProvider clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return WebOnly();
        var rows = await sessions.ActiveAsync(user.GetUserId()!.Value, ct);
        var current = user.GetSessionId();
        if (!await ReauthAsync(users, user, rows.FirstOrDefault(x => x.Id == current), req?.Confirm, clock.GetUtcNow())) return ConfirmError();
        var others = rows.Where(x => x.Id != current).ToList();
        await sessions.RevokeByUserAsync(others, current, AuditActor.From(http), ct);
        return TypedResults.Ok(new RevokedSessionsDto(others.Count));
    }

    private static async Task<bool> ReauthAsync(UserManager<AppUser> users, ClaimsPrincipal principal, UserSession? current, string? confirm,
        DateTimeOffset now)
    {
        if (ReauthRules.IsRecentLogin(current?.SignedInAt, now)) return true;
        var account = await users.GetUserAsync(principal);
        if (account is null) return false;
        if (await AccessTokenEndpoints.ConfirmAsync(users, account, confirm)) return true;
        await users.AccessFailedAsync(account);
        return false;
    }

    private static ValidationProblem ConfirmError() =>
        new Validation().Add("confirm", "Nhập đúng mật khẩu hiện tại hoặc mã xác thực 2 lớp để đăng xuất thiết bị khác").Problem();

    private static ProblemHttpResult WebOnly() =>
        TypedResults.Problem("Chỉ quản lý phiên đăng nhập trên web", statusCode: StatusCodes.Status403Forbidden);
}
