using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record CreateAccessTokenRequest(string Name, int? ExpiresInDays, string? Confirm = null);
public sealed record AccessTokenDto(Guid Id, string Name, string Prefix, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt,
    DateTimeOffset? LastUsedAt, DateTimeOffset? RevokedAt, string Status);
public sealed record AccessTokenCreatedDto(AccessTokenDto AccessToken, string Token);

internal static class AccessTokenEndpoints
{
    public static readonly int[] AllowedLifetimes = [30, 90, 180, 365];
    public const int MaxActivePerUser = 10;

    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth/access-tokens").WithTags("Auth").RequireAuthorization();
        g.MapGet("/", ListAsync);
        g.MapPost("/", CreateAsync);
        g.MapDelete("/{id:guid}", RevokeAsync);
        api.MapGet("/auth/ai-connections", ConnectionsAsync).WithTags("Auth").RequireAuthorization(AuthPolicies.Hr);
    }

    public sealed record AiConnectionDto(string Kind, Guid Id, Guid UserId, string UserName, string FullName, string Name,
        DateTimeOffset CreatedAt, DateTimeOffset? LastUsedAt, DateTimeOffset ExpiresAt);

    private static async Task<Results<Ok<List<AiConnectionDto>>, Ok<PagedResult<AiConnectionDto>>, ProblemHttpResult>> ConnectionsAsync(int? page, int? pageSize,
        ClaimsPrincipal user, OfficeIdentityDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return TokenNotAllowed();
        var now = clock.GetUtcNow();
        var tokens = await db.AccessTokens.AsNoTracking()
            .Where(t => t.GrantId == null && t.RevokedAt == null && t.ExpiresAt > now)
            .Join(db.Users, t => t.UserId, u => u.Id, (t, u) => new AiConnectionDto("token", t.Id, u.Id, u.UserName!, u.FullName, t.Name,
                t.CreatedAt, t.LastUsedAt, t.ExpiresAt))
            .ToListAsync(ct);
        var apps = await db.OAuthGrants.AsNoTracking()
            .Where(g => g.RevokedAt == null && g.RefreshExpiresAt > now)
            .Join(db.Users, g => g.UserId, u => u.Id, (g, u) => new AiConnectionDto("app", g.Id, u.Id, u.UserName!, u.FullName, g.ClientName,
                g.CreatedAt, g.LastUsedAt, g.RefreshExpiresAt))
            .ToListAsync(ct);
        var all = tokens.Concat(apps).OrderByDescending(c => c.LastUsedAt ?? c.CreatedAt).ToList();
        if (page is { } pg) return TypedResults.Ok(Paging.Of(all, pg, pageSize));
        return TypedResults.Ok(all);
    }

    private static async Task<Ok<List<AccessTokenDto>>> ListAsync(ClaimsPrincipal user, OfficeIdentityDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var now = clock.GetUtcNow();
        var rows = await db.AccessTokens.AsNoTracking().Where(t => t.UserId == uid && t.GrantId == null)
            .OrderByDescending(t => t.CreatedAt).Take(50).ToListAsync(ct);
        return TypedResults.Ok(rows.Select(t => ToDto(t, now)).ToList());
    }

    private static async Task<Results<Ok<AccessTokenCreatedDto>, ValidationProblem, ProblemHttpResult>> CreateAsync(
        CreateAccessTokenRequest req, ClaimsPrincipal user, OfficeIdentityDbContext db, UserManager<AppUser> users, TimeProvider clock,
        UserSessions sessions, CancellationToken ct)
    {
        if (user.IsAccessToken()) return TokenNotAllowed();
        var uid = user.GetUserId()!.Value;
        var now = clock.GetUtcNow();
        var days = req.ExpiresInDays ?? 90;
        var v = new Validation()
            .Required(req.Name, "name", "Tên").MaxLength(req.Name?.Trim(), 100, "name", "Tên")
            .When(!AllowedLifetimes.Contains(days), "expiresInDays", "Thời hạn chỉ được 30, 90, 180 hoặc 365 ngày");
        if (v.Failed) return v.Problem();

        var account = await users.FindByIdAsync(uid.ToString());
        if (account is null) return TypedResults.Problem("Không tìm thấy tài khoản", statusCode: StatusCodes.Status401Unauthorized);
        var current = user.GetSessionId();
        var signedInAt = (await sessions.ActiveAsync(uid, ct)).FirstOrDefault(x => x.Id == current)?.SignedInAt;
        if (!ReauthRules.IsRecentLogin(signedInAt, now) && !await ConfirmAsync(users, account, req.Confirm))
        {
            await users.AccessFailedAsync(account);
            return new Validation().Add("confirm", "Nhập đúng mật khẩu hiện tại hoặc mã xác thực 2 lớp để tạo token").Problem();
        }

        var active = await db.AccessTokens.CountAsync(t => t.UserId == uid && t.GrantId == null && t.RevokedAt == null && t.ExpiresAt > now, ct);
        if (active >= MaxActivePerUser)
            return Problems.Conflict($"Tối đa {MaxActivePerUser} token đang hoạt động. Thu hồi bớt token cũ trước.");

        var raw = AccessTokens.Generate();
        var token = new AccessToken
        {
            UserId = uid,
            Name = req.Name!.Trim(),
            TokenHash = AccessTokens.Hash(raw),
            Prefix = AccessTokens.DisplayPrefix(raw),
            CreatedAt = now,
            ExpiresAt = now.AddDays(days),
        };
        db.AccessTokens.Add(token);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new AccessTokenCreatedDto(ToDto(token, now), raw));
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> RevokeAsync(
        Guid id, ClaimsPrincipal user, OfficeIdentityDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return TokenNotAllowed();
        var uid = user.GetUserId()!.Value;
        var token = await db.AccessTokens.FirstOrDefaultAsync(t => t.Id == id && t.GrantId == null, ct);
        if (token is null || (token.UserId != uid && !user.IsHr())) return TypedResults.NotFound();
        if (token.RevokedAt is null)
        {
            token.RevokedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
        }
        return TypedResults.NoContent();
    }

    internal static async Task<bool> ConfirmAsync(UserManager<AppUser> users, AppUser account, string? confirm)
    {
        if (string.IsNullOrWhiteSpace(confirm) || await users.IsLockedOutAsync(account)) return false;
        if (account.TwoFactorEnabled && TwoFactorRules.IsTotpFormat(TwoFactorRules.NormalizeCode(confirm)))
            return await TwoFactorEndpoints.VerifyTotpAsync(users, account, confirm);
        return await users.CheckPasswordAsync(account, confirm);
    }

    private static ProblemHttpResult TokenNotAllowed() =>
        TypedResults.Problem("Chỉ quản lý token khi đăng nhập trên web", statusCode: StatusCodes.Status403Forbidden);

    private static AccessTokenDto ToDto(AccessToken t, DateTimeOffset now) =>
        new(t.Id, t.Name, t.Prefix, t.CreatedAt, t.ExpiresAt, t.LastUsedAt, t.RevokedAt,
            t.RevokedAt is not null ? "Revoked" : t.ExpiresAt <= now ? "Expired" : "Active");
}
