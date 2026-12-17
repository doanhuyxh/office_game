using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record ForgotPasswordRequest([Required] string Email);
public sealed record ResetPasswordRequest([Required] Guid UserId, [Required] string Token, [Required] string NewPassword);

/// <summary>Quy tắc mật khẩu đang áp dụng (TEST-260) — trang đổi / đặt mật khẩu hiển thị. <paramref name="Description"/> = câu mô tả sẵn.</summary>
public sealed record PasswordPolicyDto(int MinLength, bool RequireDigit, bool RequireLowercase, bool RequireUppercase, bool RequireNonAlphanumeric,
    string Description);

/// <summary>Quên mật khẩu + đặt mật khẩu qua link (dùng chung cho link mời và link quên mật khẩu).</summary>
internal static class PasswordEndpoints
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth").WithTags("Auth").AllowAnonymous();
        g.MapPost("/forgot-password", ForgotAsync).RequireRateLimiting(RateLimits.Auth);
        g.MapPost("/reset-password", ResetAsync).RequireRateLimiting(RateLimits.Auth);
        // Ẩn danh: trang đặt mật khẩu qua link mời / quên mật khẩu chưa đăng nhập. Không có gì bí mật (chính sách áp chung).
        g.MapGet("/password-policy", PolicyAsync);
    }

    private static Ok<PasswordPolicyDto> PolicyAsync(RuntimeConfig runtime)
    {
        var p = runtime.Password;
        return TypedResults.Ok(new PasswordPolicyDto(p.MinLength, p.RequireDigit, p.RequireLowercase, p.RequireUppercase, p.RequireNonAlphanumeric, p.Describe()));
    }

    /// <summary>Tối đa số email quên mật khẩu / địa chỉ / giờ (chống spam hộp thư người khác).</summary>
    public const int ForgotPerEmailPerHour = 3;

    /// <summary>
    /// Luôn trả 204 NGAY (không tiết lộ email có tồn tại hay không): email gửi ở nền qua hàng đợi DB (<see cref="PasswordResetMailer"/>), nên thời gian
    /// phản hồi không phụ thuộc SMTP. Quá <see cref="ForgotPerEmailPerHour"/> lần / giờ cho cùng địa chỉ → vẫn 204 nhưng không gửi.
    /// </summary>
    private static async Task<NoContent> ForgotAsync(ForgotPasswordRequest req, UserManager<AppUser> users,
        OfficeIdentityDbContext db, IAttemptStore counter, TimeProvider clock, CancellationToken ct)
    {
        var email = (req.Email ?? "").Trim();
        if (email.Length == 0 || await counter.HitAsync("forgot|" + email.ToLowerInvariant(), TimeSpan.FromHours(1), ct) > ForgotPerEmailPerHour)
            return TypedResults.NoContent();
        var user = await users.FindByEmailAsync(email);
        // Ghi yêu cầu vào hàng đợi DB (TEST-28) — job PasswordResetMailer tạo token + gửi. Chống spam = hạn mức 3 / địa chỉ / giờ ở trên.
        if (user is { IsActive: true, Email: not null })
        {
            var now = clock.GetUtcNow();
            db.PasswordResetRequests.Add(new PasswordResetRequest { UserId = user.Id, CreatedAt = now, NextAttemptAt = now });
            await db.SaveChangesAsync(ct);
        }
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> ResetAsync(
        ResetPasswordRequest req, UserManager<AppUser> users, OfficeIdentityDbContext db, AuthCacheInvalidator cache, TimeProvider clock,
        CancellationToken ct)
    {
        var user = await users.FindByIdAsync(req.UserId.ToString());
        if (user is not { IsActive: true })
            return TypedResults.Problem("Link không hợp lệ hoặc đã hết hạn", statusCode: StatusCodes.Status400BadRequest);

        var result = await users.ResetPasswordAsync(user, req.Token, req.NewPassword);
        // Link mời (72 giờ, chỉ cho tài khoản chưa có mật khẩu). Chấp nhận cả token mời cũ (mục đích "ResetPassword") đã gửi trước bản này.
        if (!result.Succeeded && result.Errors.Any(e => e.Code == "InvalidToken") && !await users.HasPasswordAsync(user)
            && (await users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, PasswordResetTokens.InvitePurpose, req.Token)
                || await users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, UserManager<AppUser>.ResetPasswordTokenPurpose, req.Token)))
            result = await users.AddPasswordAsync(user, req.NewPassword); // đổi security stamp → link mời dùng một lần
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code == "InvalidToken"))
                return TypedResults.Problem("Link không hợp lệ hoặc đã hết hạn", statusCode: StatusCodes.Status400BadRequest);
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = [.. result.Errors.Select(e => e.Description)],
            });
        }

        user.EmailConfirmed = true; // bấm được link trong email = email đúng
        user.MustChangePassword = false;
        await users.UpdateAsync(user);
        await users.SetLockoutEndDateAsync(user, null);
        await users.ResetAccessFailedCountAsync(user); // mở khoá + xoá số lần sai (TEST-306): mật khẩu mới bắt đầu từ 0
        // ResetPasswordAsync đã đổi security stamp (đăng xuất mọi phiên); quên mật khẩu = có thể bị lộ → thu hồi luôn token AI.
        await AiAccessRevoker.RevokeAllAsync(db, cache, user.Id, clock.GetUtcNow(), ct);
        return TypedResults.NoContent();
    }
}
