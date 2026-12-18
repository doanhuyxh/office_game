using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Sales.Domain;
using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Features;

public sealed record InboundWebhookDto(Guid Id, string Name, Guid OwnerEmployeeId, string OwnerName, string CreatedByName, AcquisitionChannel Channel,
    string? Platform, string? Source, string? Campaign, string SecretHint, bool IsActive, DateTimeOffset CreatedAt, DateTimeOffset? LastCalledAt,
    int CreatedCount, int DuplicateCount, int FailedCount, bool CanEdit);
/// <param name="Secret">Khoá bí mật — chỉ trả MỘT lần (tạo / cấp lại); DB giữ hash.</param>
public sealed record InboundWebhookSecretDto(InboundWebhookDto Webhook, string Secret);
public sealed record UpsertInboundWebhook(string Name, AcquisitionChannel? Channel = null, Guid? OwnerEmployeeId = null, string? Platform = null,
    string? Source = null, string? Campaign = null, bool IsActive = true);
public sealed record InboundWebhookCallDto(Guid Id, DateTimeOffset At, InboundCallStatus Status, int HttpStatus, Guid? CustomerId, string? CustomerCode,
    string? ExternalId, string? Ip, string? Message, string? Payload);
/// <summary>Phản hồi cho hệ thống gửi: <c>status</c> created | duplicate | replayed, <c>reference</c> = id dòng nhật ký.</summary>
public sealed record InboundReceipt(string Status, Guid Reference);

/// <summary>
/// Webhook nhận khách hàng từ hệ thống ngoài. Quản lý (web, đăng nhập): nhân viên có hồ sơ tạo kết nối, người phụ trách khách mới = mình hoặc cấp dưới;
/// thấy / sửa: người tạo + người thấy / sửa được khách của người phụ trách (<see cref="SalesViewer"/>). Nhận (công khai): <c>POST /api/sales/public/webhooks/{id}</c>
/// + header <c>X-Webhook-Key</c>; dữ liệu đi đúng luồng tạo khách (kiểm hợp lệ, chống trùng SĐT / email → ghi lượt quay lại).
/// </summary>
internal static class InboundWebhookEndpoints
{
    public const string RateLimitPolicy = "sales-inbound-webhook";

    /// <summary>Theo IP + đường dẫn (mỗi webhook một hạn mức).</summary>
    public static void AddRateLimit(IServiceCollection services) =>
        services.Configure<RateLimiterOptions>(o => o.AddPolicy(RateLimitPolicy, ctx => RateLimitPartition.GetFixedWindowLimiter(
            $"{ctx.Connection.RemoteIpAddress}|{ctx.Request.Path}",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = InboundWebhookRules.RequestsPerMinute, Window = TimeSpan.FromMinutes(1) })));

    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/webhooks", ListAsync);
        g.MapPost("/webhooks", CreateAsync);
        g.MapPut("/webhooks/{id:guid}", UpdateAsync);
        g.MapDelete("/webhooks/{id:guid}", DeleteAsync);
        g.MapPost("/webhooks/{id:guid}/secret", RotateAsync);
        g.MapGet("/webhooks/{id:guid}/calls", CallsAsync);
    }

    /// <summary>Nhóm công khai <c>/api/sales/public/webhooks</c>: AllowAnonymous, khoá trong header.</summary>
    public static void MapPublic(RouteGroupBuilder g) => g.MapPost("/{id:guid}", ReceiveAsync);

    // ---------- Quản lý ----------

    private static bool CanSee(SalesViewer v, InboundWebhook w) => v.CanSee(w.OwnerEmployeeId) || w.CreatedByEmployeeId == v.Employee?.Id;
    private static bool CanEdit(SalesViewer v, InboundWebhook w) => v.CanEdit(w.OwnerEmployeeId) || w.CreatedByEmployeeId == v.Employee?.Id;

    private static async Task<InboundWebhookDto> ToDtoAsync(InboundWebhook w, SalesViewer v, SalesAccess access, CancellationToken ct) =>
        new(w.Id, w.Name, w.OwnerEmployeeId, await access.NameOfAsync(w.OwnerEmployeeId, ct), w.CreatedByName, w.Channel, w.Platform, w.Source, w.Campaign,
            w.SecretHint, w.IsActive, w.CreatedAt, w.LastCalledAt, w.CreatedCount, w.DuplicateCount, w.FailedCount, CanEdit(v, w));

    private static async Task<Ok<List<InboundWebhookDto>>> ListAsync(ClaimsPrincipal user, SalesDbContext db, SalesAccess access, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var rows = await db.InboundWebhooks.AsNoTracking().OrderByDescending(w => w.CreatedAt).ToListAsync(ct);
        var list = new List<InboundWebhookDto>();
        foreach (var w in rows.Where(w => CanSee(v, w))) list.Add(await ToDtoAsync(w, v, access, ct));
        return TypedResults.Ok(list);
    }

    private static async Task<Validation> ValidateAsync(UpsertInboundWebhook r, InboundWebhook? existing, SalesViewer v, IEmployeeDirectory dir, CancellationToken ct)
    {
        var platform = r.Platform?.Trim().ToLowerInvariant();
        var val = new Validation().Required(r.Name, "name", "Tên kết nối").MaxLength(r.Name?.Trim(), 100, "name", "Tên kết nối")
            .When(r.Channel is null, "channel", "Chọn kênh khách đến mặc định")
            .When(r.Channel is { } c && !Enum.IsDefined(c), "channel", "Kênh không hợp lệ")
            .When(!string.IsNullOrEmpty(platform) && !AttributionRules.Platforms.Contains(platform), "platform", "Nền tảng không hợp lệ")
            .MaxLength(r.Source?.Trim(), 100, "source", "Nguồn").MaxLength(r.Campaign?.Trim(), 200, "campaign", "Chiến dịch");
        var owner = r.OwnerEmployeeId ?? existing?.OwnerEmployeeId ?? v.Employee?.Id;
        if (owner is { } o && o != existing?.OwnerEmployeeId && await CustomerEndpoints.CheckOwnerAsync(o, v, dir, ct) is { } err) val.Add("ownerEmployeeId", err);
        return val;
    }

    private static void Apply(InboundWebhook w, UpsertInboundWebhook r)
    {
        w.Name = r.Name.Trim();
        w.Channel = r.Channel!.Value;
        w.Platform = string.IsNullOrWhiteSpace(r.Platform) ? null : r.Platform.Trim().ToLowerInvariant();
        w.Source = string.IsNullOrWhiteSpace(r.Source) ? null : r.Source.Trim().ToLowerInvariant();
        w.Campaign = string.IsNullOrWhiteSpace(r.Campaign) ? null : r.Campaign.Trim().ToLowerInvariant();
        if (r.OwnerEmployeeId is { } o) w.OwnerEmployeeId = o;
    }

    private static async Task<Results<Ok<InboundWebhookSecretDto>, ValidationProblem, ProblemHttpResult>> CreateAsync(UpsertInboundWebhook r, ClaimsPrincipal user,
        SalesDbContext db, SalesAccess access, IEmployeeDirectory dir, SalesClock clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return CustomerEndpoints.Forbidden("Tạo webhook chỉ làm trên web");
        var v = await access.ViewerAsync(user, ct);
        if (v.Employee is null) return CustomerEndpoints.Forbidden("Chỉ nhân viên có hồ sơ mới tạo được webhook");
        if (await db.InboundWebhooks.CountAsync(w => w.CreatedByEmployeeId == v.Employee.Id, ct) >= InboundWebhookRules.MaxPerCreator)
            return Problems.Conflict($"Mỗi người tối đa {InboundWebhookRules.MaxPerCreator} webhook — xoá bớt kết nối không dùng");
        var val = await ValidateAsync(r, null, v, dir, ct);
        if (val.Failed) return val.Problem();
        var secret = InboundWebhookRules.NewSecret();
        var w = new InboundWebhook
        {
            Name = r.Name.Trim(), OwnerEmployeeId = r.OwnerEmployeeId ?? v.Employee.Id, CreatedByEmployeeId = v.Employee.Id, CreatedByName = v.Name,
            SecretHash = InboundWebhookRules.Hash(secret), SecretHint = InboundWebhookRules.Hint(secret), IsActive = r.IsActive, CreatedAt = clock.Now,
        };
        Apply(w, r);
        db.InboundWebhooks.Add(w);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new InboundWebhookSecretDto(await ToDtoAsync(w, v, access, ct), secret));
    }

    private static async Task<Results<Ok<InboundWebhookDto>, NotFound, ValidationProblem, ProblemHttpResult>> UpdateAsync(Guid id, UpsertInboundWebhook r,
        ClaimsPrincipal user, SalesDbContext db, SalesAccess access, IEmployeeDirectory dir, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var w = await db.InboundWebhooks.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (w is null || !CanSee(v, w)) return TypedResults.NotFound();
        if (!CanEdit(v, w) || user.IsAccessToken()) return CustomerEndpoints.Forbidden("Bạn không sửa được webhook này");
        var val = await ValidateAsync(r, w, v, dir, ct);
        if (val.Failed) return val.Problem();
        Apply(w, r);
        w.IsActive = r.IsActive;
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await ToDtoAsync(w, v, access, ct));
    }

    /// <summary>Xoá kết nối + nhật ký gọi; khách đã tạo giữ nguyên.</summary>
    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> DeleteAsync(Guid id, ClaimsPrincipal user, SalesDbContext db, SalesAccess access,
        CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var w = await db.InboundWebhooks.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (w is null || !CanSee(v, w)) return TypedResults.NotFound();
        if (!CanEdit(v, w) || user.IsAccessToken()) return CustomerEndpoints.Forbidden("Bạn không xoá được webhook này");
        db.InboundWebhooks.Remove(w);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    /// <summary>Cấp khoá mới — khoá cũ hết hiệu lực ngay.</summary>
    private static async Task<Results<Ok<InboundWebhookSecretDto>, NotFound, ProblemHttpResult>> RotateAsync(Guid id, ClaimsPrincipal user, SalesDbContext db,
        SalesAccess access, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var w = await db.InboundWebhooks.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (w is null || !CanSee(v, w)) return TypedResults.NotFound();
        if (!CanEdit(v, w) || user.IsAccessToken()) return CustomerEndpoints.Forbidden("Bạn không sửa được webhook này");
        var secret = InboundWebhookRules.NewSecret();
        w.SecretHash = InboundWebhookRules.Hash(secret);
        w.SecretHint = InboundWebhookRules.Hint(secret);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new InboundWebhookSecretDto(await ToDtoAsync(w, v, access, ct), secret));
    }

    /// <summary>50 lần gọi gần nhất (giữ 30 ngày). Mã khách chỉ hiện khi người xem thấy được khách đó.</summary>
    private static async Task<Results<Ok<List<InboundWebhookCallDto>>, NotFound>> CallsAsync(Guid id, ClaimsPrincipal user, SalesDbContext db, SalesAccess access,
        CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var w = await db.InboundWebhooks.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (w is null || !CanSee(v, w)) return TypedResults.NotFound();
        var calls = await db.InboundWebhookCalls.AsNoTracking().Where(c => c.WebhookId == id).OrderByDescending(c => c.At).Take(50).ToListAsync(ct);
        var ids = calls.Where(c => c.CustomerId != null).Select(c => c.CustomerId!.Value).Distinct().ToList();
        var customers = await db.Customers.AsNoTracking().Where(c => ids.Contains(c.Id)).Select(c => new { c.Id, c.Number, c.OwnerEmployeeId })
            .ToDictionaryAsync(c => c.Id, ct);
        return TypedResults.Ok(calls.Select(c =>
        {
            var visible = c.CustomerId is { } cid && customers.TryGetValue(cid, out var cu) && v.CanSee(cu.OwnerEmployeeId) ? cu : null;
            return new InboundWebhookCallDto(c.Id, c.At, c.Status, c.HttpStatus, visible?.Id, visible is null ? null : SalesRules.CustomerCode(visible.Number),
                c.ExternalId, c.Ip, c.Message, c.Payload);
        }).ToList());
    }

    // ---------- Nhận dữ liệu (công khai) ----------

    private static async Task<IResult> ReceiveAsync(Guid id, HttpContext http, SalesDbContext db, IEmployeeDirectory dir, INotifier notifier, SalesClock clock,
        CancellationToken ct)
    {
        var w = await db.InboundWebhooks.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (w is null) return TypedResults.NotFound();
        var now = clock.Now;
        var call = new InboundWebhookCall { WebhookId = w.Id, At = now, Ip = http.Connection.RemoteIpAddress?.ToString() };
        w.LastCalledAt = now;

        async Task<IResult> Finish(InboundCallStatus status, string? message, IResult result, int? httpStatus = null)
        {
            call.Status = status;
            call.HttpStatus = httpStatus ?? InboundWebhookRules.HttpStatusOf(status);
            call.Message = InboundWebhookRules.Truncate(message, 1000);
            if (status is InboundCallStatus.Created) w.CreatedCount++;
            else if (status is InboundCallStatus.Duplicate) w.DuplicateCount++;
            else if (status is not InboundCallStatus.Replayed) w.FailedCount++;
            db.InboundWebhookCalls.Add(call);
            await db.SaveChangesAsync(ct);
            // Dọn nhật ký quá hạn của webhook này
            var cutoff = now - InboundWebhookRules.LogRetention;
            await db.InboundWebhookCalls.Where(c => c.WebhookId == w.Id && c.At < cutoff).ExecuteDeleteAsync(ct);
            return result;
        }
        IResult Problem(InboundCallStatus s, string detail) => TypedResults.Problem(detail, statusCode: InboundWebhookRules.HttpStatusOf(s));

        // Sai khoá: không lưu body (có thể là người ngoài dò)
        if (!InboundWebhookRules.Matches(http.Request.Headers[InboundWebhookRules.Header].ToString(), w.SecretHash))
            return await Finish(InboundCallStatus.Unauthorized, $"Thiếu hoặc sai header {InboundWebhookRules.Header}",
                Problem(InboundCallStatus.Unauthorized, $"Thiếu hoặc sai header {InboundWebhookRules.Header}"));

        // Quá cỡ: tự trả 413 (không để Kestrel ném lỗi thành log 500); body chunked không có Content-Length → bắt khi đọc
        var tooLarge = $"Body quá {InboundWebhookRules.MaxBodyBytes / 1024} KB";
        if (http.Request.ContentLength > InboundWebhookRules.MaxBodyBytes)
            return await Finish(InboundCallStatus.Invalid, tooLarge, TypedResults.Problem(tooLarge, statusCode: StatusCodes.Status413PayloadTooLarge), StatusCodes.Status413PayloadTooLarge);
        string body;
        try
        {
            using var reader = new StreamReader(http.Request.Body, Encoding.UTF8);
            body = await reader.ReadToEndAsync(ct);
        }
        catch (BadHttpRequestException e) when (e.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return await Finish(InboundCallStatus.Invalid, tooLarge, TypedResults.Problem(tooLarge, statusCode: StatusCodes.Status413PayloadTooLarge), StatusCodes.Status413PayloadTooLarge);
        }
        call.Payload = InboundWebhookRules.Truncate(body, InboundWebhookRules.MaxPayloadLog);

        if (!w.IsActive) return await Finish(InboundCallStatus.Paused, "Webhook đang tạm dừng", Problem(InboundCallStatus.Paused, "Webhook đang tạm dừng"));

        var (lead, parseError) = InboundWebhookRules.Parse(body);
        if (lead is null) return await Finish(InboundCallStatus.Invalid, parseError, Problem(InboundCallStatus.Invalid, parseError!));
        call.ExternalId = InboundWebhookRules.Truncate(lead.ExternalId?.Trim(), 200);

        // Gửi lại cùng externalId (hệ thống ngoài thử lại) → không tạo lần hai
        if (call.ExternalId is { Length: > 0 } ext)
        {
            var prev = await db.InboundWebhookCalls.AsNoTracking()
                .Where(c => c.WebhookId == w.Id && c.ExternalId == ext && (c.Status == InboundCallStatus.Created || c.Status == InboundCallStatus.Duplicate))
                .OrderBy(c => c.At).FirstOrDefaultAsync(ct);
            if (prev is not null)
            {
                call.CustomerId = prev.CustomerId;
                return await Finish(InboundCallStatus.Replayed, "Đã nhận externalId này trước đó — bỏ qua",
                    TypedResults.Ok(new InboundReceipt("replayed", prev.Id)));
            }
        }

        if (await dir.GetAsync(w.OwnerEmployeeId, ct) is not { IsActive: true } owner)
            return await Finish(InboundCallStatus.Failed, "Người phụ trách của webhook đã nghỉ việc — đổi người phụ trách trong OfficeHub",
                Problem(InboundCallStatus.Failed, "Webhook chưa cấu hình xong người phụ trách — liên hệ người quản lý webhook"));

        // Kiểm như form tạo khách
        var name = InboundWebhookRules.NameOf(lead);
        var r = new UpsertCustomer(name ?? "", lead.Kind ?? CustomerKind.Individual, lead.TaxCode, lead.Address, lead.Phone, lead.Email, null,
            InboundWebhookRules.BuildNote(lead));
        var val = CustomerEndpoints.Validate(r)
            .When(string.IsNullOrWhiteSpace(lead.Phone) && string.IsNullOrWhiteSpace(lead.Email), "phone", "Cần SĐT hoặc email để liên hệ khách")
            .MaxLength(lead.ExternalId, 200, "externalId", "externalId");
        await CustomerEndpoints.CheckTaxCodeAsync(val, lead.TaxCode, null, db, ct);
        var input = InboundWebhookRules.WithDefaults(lead.Attribution, w);
        var attribution = AttributionRules.Build(input, null, now, InboundWebhookRules.CapturedBy);
        foreach (var (field, msg) in AttributionRules.Validate(input, attribution)) val.Add(field, msg);
        if (val.Failed)
            return await Finish(InboundCallStatus.Invalid, string.Join("; ", val.Errors.Select(e => $"{e.Key}: {string.Join(", ", e.Value)}")), val.Problem());

        var via = new SalesViewer(Guid.Empty, InboundWebhookRules.Truncate($"Webhook: {w.Name}", 200)!, null, FinancePermission.None, new HashSet<Guid>());
        var phone = CustomerEndpoints.Phone(lead.Phone);
        var email = CustomerEndpoints.Clean(lead.Email)?.ToLowerInvariant();

        // Trùng SĐT / email → ghi lượt quay lại cho khách có sẵn + báo người phụ trách khách đó
        var dups = await CustomerTouchEndpoints.FindDuplicatesAsync(db, phone, email, ct);
        if (dups.Count > 0)
        {
            var hit = dups[0];
            await CustomerTouchEndpoints.RecordAsync(db, notifier, dir, hit.Id, attribution, via, "Webhook nhận lại SĐT / email đã có", now, notify: true, ct);
            call.CustomerId = hit.Id;
            return await Finish(InboundCallStatus.Duplicate, $"Trùng SĐT / email với {SalesRules.CustomerCode(hit.Number)} — ghi lượt quay lại",
                TypedResults.Ok(new InboundReceipt("duplicate", call.Id)));
        }

        var c = new Customer
        {
            Name = name!, Kind = r.Kind, TaxCode = CustomerEndpoints.Clean(r.TaxCode), Address = CustomerEndpoints.Clean(r.Address), Phone = phone, Email = email,
            Source = InboundWebhookRules.Truncate(via.Name, 100), Attribution = AttributionRules.Serialize(attribution), Note = CustomerEndpoints.Clean(r.Note),
            OwnerEmployeeId = w.OwnerEmployeeId, IsActive = true, CreatedAt = now,
        };
        db.Customers.Add(c);
        db.CustomerTouches.Add(new CustomerTouch { CustomerId = c.Id, At = now, LastAt = now, Attribution = c.Attribution, CreatedByName = via.Name });
        call.CustomerId = c.Id;
        var result = await Finish(InboundCallStatus.Created, null, TypedResults.Created((string?)null, new InboundReceipt("created", call.Id)));
        if (owner.UserId is { } uid)
        {
            try
            {
                await notifier.NotifyAsync(new NotificationRequest([uid], NotificationCategories.CustomerInbound, $"Khách mới qua webhook: {c.Name}",
                    $"Kết nối \"{w.Name}\" vừa nhận khách mới, bạn là người phụ trách.", NotificationTarget.SalesCustomer(c.Id), SendEmail: false), ct);
            }
            catch (Exception) { /* lỗi gửi thông báo không làm hỏng việc nhận khách */ }
        }
        return result;
    }
}
