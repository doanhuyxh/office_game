using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

/// <summary>Tuỳ chọn hiển thị của tôi. <c>Theme</c> null = chưa lưu (FE đẩy bản localStorage lên lần đầu).</summary>
public sealed record PreferencesDto(ThemePreference? Theme);

/// <summary>
/// Tuỳ chọn hiển thị theo tài khoản (TEST-317): mỗi người chỉ đọc / ghi của chính mình, không có tham số người khác.
/// Token AI không dùng được (không có trong allowlist AccessTokenAuth).
/// </summary>
internal static class PreferenceEndpoints
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/me/preferences").WithTags("Auth").RequireAuthorization();
        g.MapGet("/", GetAsync);
        g.MapPut("/", SaveAsync);
    }

    private static async Task<Ok<PreferencesDto>> GetAsync(ClaimsPrincipal user, OfficeIdentityDbContext db, CancellationToken ct)
    {
        var uid = user.GetUserId()!.Value;
        var json = await db.UserPreferences.AsNoTracking().Where(p => p.UserId == uid).Select(p => p.Theme).FirstOrDefaultAsync(ct);
        return TypedResults.Ok(new PreferencesDto(Read(json)));
    }

    /// <summary>Ghi đè toàn bộ. Body <c>{ theme }</c> ≤ 4 KB; <c>theme: null</c> = xoá. Trả bản đã chuẩn hoá.</summary>
    private static async Task<Results<Ok<PreferencesDto>, ValidationProblem>> SaveAsync(JsonElement body, ClaimsPrincipal user,
        OfficeIdentityDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (PreferenceRules.TooLarge(body.GetRawText()))
            return Invalid(new() { ["body"] = $"Dữ liệu tuỳ chọn tối đa {PreferenceRules.MaxBytes / 1024} KB" });
        if (body.ValueKind != JsonValueKind.Object) return Invalid(new() { ["body"] = "Dữ liệu tuỳ chọn không hợp lệ" });

        JsonElement? raw = body.TryGetProperty("theme", out var t) ? t : null;
        var theme = PreferenceRules.NormalizeTheme(raw, out var errors);
        if (errors.Count > 0) return Invalid(errors);

        var uid = user.GetUserId()!.Value;
        if (theme is null)
        {
            await db.UserPreferences.Where(p => p.UserId == uid).ExecuteDeleteAsync(ct);
            return TypedResults.Ok(new PreferencesDto(null));
        }
        var row = await db.UserPreferences.FirstOrDefaultAsync(p => p.UserId == uid, ct);
        if (row is null) db.UserPreferences.Add(row = new UserPreference { UserId = uid });
        row.Theme = JsonSerializer.Serialize(theme, PreferenceRules.Json);
        row.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new PreferencesDto(theme));
    }

    private static ValidationProblem Invalid(Dictionary<string, string> errors) =>
        TypedResults.ValidationProblem(errors.ToDictionary(e => e.Key, e => new[] { e.Value }));

    /// <summary>Dữ liệu cũ hỏng / quy tắc đổi → coi như chưa lưu (FE dùng bản localStorage).</summary>
    private static ThemePreference? Read(string? json)
    {
        if (json is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            return PreferenceRules.NormalizeTheme(doc.RootElement.Clone(), out _);
        }
        catch (JsonException) { return null; }
    }
}
