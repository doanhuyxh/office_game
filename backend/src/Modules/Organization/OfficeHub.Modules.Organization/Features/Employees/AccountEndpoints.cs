using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Domain;
using OfficeHub.Modules.Organization.Infrastructure;

namespace OfficeHub.Modules.Organization.Features.Employees;

internal static class AccountEndpoints
{
    public static void Map(RouteGroupBuilder org)
    {
        var g = org.MapGroup("/employees/{id:guid}/account").WithTags("Organization").RequireAuthorization(AuthPolicies.Hr);
        g.MapPost("/", CreateAsync);
        g.MapPost("/resend-invite", ResendInviteAsync);
        g.MapPost("/reset-password", ResetPasswordAsync);
        g.MapPut("/roles", SetRolesAsync);
        g.MapPost("/reset-2fa", ResetTwoFactorAsync);
        g.MapPut("/bot", SetBotAsync);
        g.MapPost("/sign-out-all", SignOutAllAsync);
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> SetBotAsync(
        Guid id, SetBotRequest req, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        var targetIsAdmin = (await accounts.GetAsync(uid, ct))?.Roles.Contains(Roles.Admin) == true;
        if (ToProblem(AdminProtection.CanSetBot(user.IsInRole(Roles.Admin), targetIsAdmin)) is { } denied) return denied;
        if (!await accounts.SetBotAsync(uid, req.IsBot, ct)) return TypedResults.NotFound();
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<AccountCreatedResponse>, NotFound, ValidationProblem, ProblemHttpResult>> CreateAsync(
        Guid id, CreateAccountRequest req, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, RuntimeConfig runtime, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e is null) return TypedResults.NotFound();
        if (e.UserId is not null) return Problems.Conflict("Nhân viên đã có tài khoản");
        if (e.Status == EmployeeStatus.Resigned) return Problems.Conflict("Nhân viên đã nghỉ việc");

        var roles = NormalizeRoles(req.Roles);
        if (CheckRoleGrant(user, roles) is { } denied) return denied;
        var userName = string.IsNullOrWhiteSpace(req.UserName) ? e.Code : req.UserName.Trim();
        var account = new NewAccount(userName, e.Email, e.FullName, roles);

        var mode = req.Mode?.ToLowerInvariant();
        if (mode is not ("invite" or "password"))
            return new Validation().Add("mode", "Chọn 'invite' (mời qua email) hoặc 'password' (mật khẩu tạm)").Problem();
        if (mode == "invite" && string.IsNullOrWhiteSpace(e.Email))
            return new Validation().Add("mode", "Nhân viên chưa có email, hãy nhập email hoặc chọn cấp mật khẩu tạm").Problem();

        var temp = mode == "password" ? GenerateTempPassword(runtime.Password) : null;
        var result = temp is null
            ? await accounts.CreateInvitedAsync(account, ct)
            : await accounts.CreateWithPasswordAsync(account, temp, ct);
        if (!result.Succeeded) return new Validation().Add("account", string.Join(" ", result.Errors)).Problem();

        e.UserId = result.UserId;
        await db.SaveChangesAsync(ct);

        if (temp is null)
        {
            var sent = await accounts.SendInviteAsync(result.UserId!.Value, ct);
            if (!sent.Succeeded)
                return sent.Code == AccountErrors.EmailFailed
                    ? EmailFailed()
                    : Problems.Conflict(string.Join(" ", sent.Errors));
        }
        return TypedResults.Ok(new AccountCreatedResponse(result.UserId!.Value, userName, temp, InviteSent: temp is null));
    }

    private static ProblemHttpResult EmailFailed() => TypedResults.Problem(
        "Đã tạo tài khoản nhưng gửi email thất bại. Kiểm tra cấu hình SMTP rồi bấm 'Gửi lại lời mời'.",
        statusCode: StatusCodes.Status502BadGateway);

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> ResendInviteAsync(
        Guid id, OrgDbContext db, IAccountService accounts, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        var r = await accounts.SendInviteAsync(uid, ct);
        if (r.Succeeded) return TypedResults.NoContent();
        return r.Code == AccountErrors.EmailFailed
            ? TypedResults.Problem("Gửi email thất bại. Kiểm tra cấu hình SMTP rồi thử lại.", statusCode: StatusCodes.Status502BadGateway)
            : Problems.Conflict(string.Join(" ", r.Errors));
    }

    private static async Task<Results<Ok<TempPasswordResponse>, NotFound, ProblemHttpResult>> ResetPasswordAsync(
        Guid id, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, INotifier notifier, RuntimeConfig runtime, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        if (await IsAdminTargetByNonAdminAsync(user, uid, accounts, ct)) return Forbidden("Chỉ admin được đặt lại mật khẩu của admin");
        var temp = GenerateTempPassword(runtime.Password);
        var r = await accounts.ResetToTempPasswordAsync(uid, temp, ct);
        if (!r.Succeeded) return Problems.Conflict(string.Join(" ", r.Errors));
        if (uid != user.GetUserId())
            await notifier.NotifyAsync(new NotificationRequest([uid], NotificationCategories.AccountSecurity, "Mật khẩu đã được đặt lại",
                $"{user.FindFirstValue(ClaimNames.FullName) ?? "Bộ phận Nhân sự"} vừa đặt lại mật khẩu tài khoản của bạn bằng mật khẩu tạm. " +
                "Mọi phiên đăng nhập và kết nối AI cũ đã bị đăng xuất. Nếu bạn không yêu cầu, hãy báo ngay cho bộ phận Nhân sự.",
                NotificationTarget.Page("profile")), ct);
        return TypedResults.Ok(new TempPasswordResponse(temp));
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> SetRolesAsync(
        Guid id, SetRolesRequest req, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        var roles = NormalizeRoles(req.Roles);
        if (CheckRoleGrant(user, roles) is { } denied) return denied;
        if (await IsAdminTargetByNonAdminAsync(user, uid, accounts, ct)) return Forbidden("Chỉ admin được đổi vai trò của admin");
        if (uid == user.GetUserId() && user.IsInRole(Roles.Admin) && !roles.Contains(Roles.Admin))
            return Forbidden("Không thể tự gỡ vai trò admin của chính mình");
        if (await accounts.GetAsync(uid, ct) is { IsActive: true } target && target.Roles.Contains(Roles.Admin) && !roles.Contains(Roles.Admin))
        {
            var admins = (await accounts.ListByRoleAsync(Roles.Admin, ct)).Select(a => a.Id).ToList();
            if (ToProblem(AdminProtection.CanDropAdminRole(uid, true, false, admins)) is { } last) return last;
        }
        var r = await accounts.SetRolesAsync(uid, roles, ct);
        return r.Succeeded ? TypedResults.NoContent() : Problems.Conflict(string.Join(" ", r.Errors));
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> ResetTwoFactorAsync(
        Guid id, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, INotifier notifier, CancellationToken ct)
    {
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        if (uid == user.GetUserId()) return Forbidden("Không thể tự đặt lại xác thực 2 lớp của chính mình — nhờ admin / HR khác");
        if (await IsAdminTargetByNonAdminAsync(user, uid, accounts, ct)) return Forbidden("Chỉ admin được đặt lại xác thực 2 lớp của admin");
        var r = await accounts.ResetTwoFactorAsync(uid, ct);
        if (!r.Succeeded) return Problems.Conflict(string.Join(" ", r.Errors));
        await notifier.NotifyAsync(new NotificationRequest([uid], NotificationCategories.AccountSecurity, "Xác thực 2 lớp đã được đặt lại",
            $"{user.FindFirstValue(ClaimNames.FullName) ?? "Bộ phận Nhân sự"} vừa đặt lại xác thực 2 lớp cho tài khoản của bạn. " +
            "Đăng nhập lại và quét mã QR mới trong ứng dụng xác thực. Nếu bạn không yêu cầu, hãy báo ngay cho bộ phận Nhân sự.",
            NotificationTarget.Page("profile")), ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> SignOutAllAsync(
        Guid id, ClaimsPrincipal user, OrgDbContext db, IAccountService accounts, CancellationToken ct)
    {
        if (user.IsAccessToken()) return Forbidden("Chỉ đăng xuất thiết bị của nhân viên trên web");
        var e = await db.Employees.FindAsync([id], ct);
        if (e?.UserId is not { } uid) return TypedResults.NotFound();
        if (uid == user.GetUserId()) return Forbidden("Đăng xuất thiết bị của chính mình ở Hồ sơ cá nhân");
        if (await IsAdminTargetByNonAdminAsync(user, uid, accounts, ct)) return Forbidden("Chỉ admin được đăng xuất thiết bị của admin");
        var r = await accounts.SignOutAllDevicesAsync(uid, ct);
        return r.Succeeded ? TypedResults.NoContent() : Problems.Conflict(string.Join(" ", r.Errors));
    }

    private static string[] NormalizeRoles(string[]? roles) =>
        [.. (roles ?? []).Select(r => r.Trim().ToLowerInvariant()).Append(Roles.Employee).Distinct()];

    private static ProblemHttpResult? CheckRoleGrant(ClaimsPrincipal user, string[] roles) =>
        roles.Contains(Roles.Admin) && !user.IsInRole(Roles.Admin) ? Forbidden("Chỉ admin được cấp vai trò admin") : null;

    private static async Task<bool> IsAdminTargetByNonAdminAsync(ClaimsPrincipal user, Guid targetUserId, IAccountService accounts, CancellationToken ct) =>
        !user.IsInRole(Roles.Admin) && (await accounts.GetAsync(targetUserId, ct))?.Roles.Contains(Roles.Admin) == true;

    private static ProblemHttpResult Forbidden(string msg) => TypedResults.Problem(msg, statusCode: StatusCodes.Status403Forbidden);

    internal static ProblemHttpResult? ToProblem(AdminProtection.Check c) =>
        c.Forbidden is { } f ? Forbidden(f) : c.Conflict is { } x ? Problems.Conflict(x) : null;

    internal static async Task<ProblemHttpResult?> ResignGuardAsync(ClaimsPrincipal user, IEnumerable<Employee> rows, IAccountService accounts,
        CancellationToken ct)
    {
        var uids = rows.Where(e => e.UserId != null).Select(e => e.UserId!.Value).Distinct().ToList();
        if (uids.Count == 0) return null;
        var infos = await accounts.GetManyAsync(uids, ct);
        var targets = uids.Select(u => new AdminProtection.Target(u, infos.TryGetValue(u, out var a) && a.Roles.Contains(Roles.Admin))).ToList();
        var admins = targets.Any(t => t.IsAdmin) ? (await accounts.ListByRoleAsync(Roles.Admin, ct)).Select(a => a.Id).ToList() : [];
        return ToProblem(AdminProtection.CanResign(user.GetUserId(), user.IsInRole(Roles.Admin), targets, admins));
    }

    internal static string GenerateTempPassword(PasswordPolicySettings policy)
    {
        const string lower = "abcdefghijkmnpqrstuvwxyz", upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", digits = "23456789", special = "!@#$%*-_";
        const string all = lower + upper + digits;
        var required = new List<char> { Pick(lower), Pick(upper), Pick(digits) };
        if (policy.RequireNonAlphanumeric) required.Add(Pick(special));
        var length = Math.Max(10, policy.MinLength);
        var chars = required.Concat(Enumerable.Range(0, length - required.Count).Select(_ => Pick(all))).ToArray();
        RandomNumberGenerator.Shuffle(chars.AsSpan());
        return new string(chars);
        static char Pick(string s) => s[RandomNumberGenerator.GetInt32(s.Length)];
    }
}
