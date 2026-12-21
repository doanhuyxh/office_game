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

/// <summary>Tuỳ chọn hiển thị của tôi. <c>Theme</c> / <c>Display</c> null = chưa lưu (FE đẩy bản localStorage lên lần đầu).</summary>
public sealed record PreferencesDto(ThemePreference? Theme, DisplayPreference? Display);

/// <summary>
/// Tuỳ chọn hiển thị theo tài khoản (TEST-317, TEST-332): mỗi người chỉ đọc / ghi của chính mình, không có tham số người khác.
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
        var row = await db.UserPreferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == uid, ct);
        return TypedResults.Ok(ToDto(row));
    }

    /// <summary>
    /// Body <c>{ theme?, display? }</c> ≤ 4 KB. Khoá có trong body → ghi đè phần đó (<c>null</c> = xoá); khoá không có → giữ nguyên
    /// (client cũ chỉ gửi <c>theme</c>). Cả hai phần đều null → xoá dòng. Trả bản đã chuẩn hoá.
    /// </summary>
    private static async Task<Results<Ok<PreferencesDto>, ValidationProblem>> SaveAsync(JsonElement body, ClaimsPrincipal user,
        OfficeIdentityDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (PreferenceRules.TooLarge(body.GetRawText()))
            return Invalid(new() { ["body"] = $"Dữ liệu tuỳ chọn tối đa {PreferenceRules.MaxBytes / 1024} KB" });
        if (body.ValueKind != JsonValueKind.Object) return Invalid(new() { ["body"] = "Dữ liệu tuỳ chọn không hợp lệ" });

        var hasTheme = body.TryGetProperty("theme", out var t);
        var hasDisplay = body.TryGetProperty("display", out var d);
        var theme = PreferenceRules.NormalizeTheme(hasTheme ? t : null, out var errors);
        var display = PreferenceRules.NormalizeDisplay(hasDisplay ? d : null, out var displayErrors);
        foreach (var (k, v) in displayErrors) errors[k] = v;
        if (errors.Count > 0) return Invalid(errors);

        var uid = user.GetUserId()!.Value;
        var row = await db.UserPreferences.FirstOrDefaultAsync(p => p.UserId == uid, ct);
        if (row is null && !hasTheme && !hasDisplay) return TypedResults.Ok(new PreferencesDto(null, null));
        if (row is null) db.UserPreferences.Add(row = new UserPreference { UserId = uid });
        if (hasTheme) row.Theme = theme is null ? null : JsonSerializer.Serialize(theme, PreferenceRules.Json);
        if (hasDisplay) row.Display = display is null ? null : JsonSerializer.Serialize(display, PreferenceRules.Json);
        row.UpdatedAt = clock.GetUtcNow();

        var dto = ToDto(row);
        if (dto is { Theme: null, Display: null })
        {
            if (db.Entry(row).State == EntityState.Added) db.Entry(row).State = EntityState.Detached;
            else db.UserPreferences.Remove(row);
        }
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(dto);
    }

    private static ValidationProblem Invalid(Dictionary<string, string> errors) =>
        TypedResults.ValidationProblem(errors.ToDictionary(e => e.Key, e => new[] { e.Value }));

    private static PreferencesDto ToDto(UserPreference? row) =>
        new(Read(row?.Theme, PreferenceRules.NormalizeTheme), Read(row?.Display, PreferenceRules.NormalizeDisplay));

    private delegate T? Normalizer<T>(JsonElement? value, out Dictionary<string, string> errors);

    /// <summary>Dữ liệu cũ hỏng / quy tắc đổi → coi như chưa lưu (FE dùng bản localStorage).</summary>
    private static T? Read<T>(string? json, Normalizer<T> normalize) where T : class
    {
        if (json is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var value = normalize(doc.RootElement.Clone(), out var errors);
            return errors.Count == 0 ? value : null;
        }
        catch (JsonException) { return null; }
    }
}
