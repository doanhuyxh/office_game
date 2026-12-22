namespace OfficeHub.Modules.Assets.Domain;

public static class AssetRules
{
    public const int ReminderDays = 30;
    public const int UrgentReminderDays = 7;

    public static string DeviceCode(string categoryCode, int seq) => $"TB-{categoryCode}-{seq:00000}";

    public static string? CannotAssign(DeviceStatus status, bool employeeActive)
    {
        if (!employeeActive) return "Nhân viên đã nghỉ việc hoặc không tồn tại";
        return status switch
        {
            DeviceStatus.InStock => null,
            DeviceStatus.InUse => "Thiết bị đang có người dùng, hãy thu hồi trước",
            DeviceStatus.Repair => "Thiết bị đang bảo trì",
            _ => "Thiết bị đã thanh lý hoặc mất",
        };
    }

    public static string? CannotChangeStatus(DeviceStatus from, DeviceStatus to, string? reason)
    {
        if (to == DeviceStatus.InUse) return "Dùng chức năng \"Cấp phát\" để giao thiết bị";
        if (from is DeviceStatus.Retired or DeviceStatus.Lost) return "Thiết bị đã thanh lý hoặc mất, không đổi trạng thái được";
        if (from == to) return "Thiết bị đang ở trạng thái này";
        if (from == DeviceStatus.InUse && to is DeviceStatus.Repair or DeviceStatus.Retired)
            return "Thiết bị đang có người dùng, hãy thu hồi trước";
        if (to is DeviceStatus.Retired or DeviceStatus.Lost && string.IsNullOrWhiteSpace(reason)) return "Cần nhập lý do";
        return null;
    }

    public static string? CannotGrantSeat(ServiceStatus status, int? seatLimit, int seatsUsed)
    {
        if (status != ServiceStatus.Active) return "Dịch vụ đã huỷ";
        if (seatLimit is { } limit && seatsUsed >= limit) return "Đã hết ghế";
        return null;
    }

    public static int DueReminder(DateOnly? deadline, DateOnly today, bool reminded30, bool reminded7)
    {
        if (deadline is not { } d) return 0;
        var left = d.DayNumber - today.DayNumber;
        if (left < 0 || left > ReminderDays) return 0;
        if (left <= UrgentReminderDays) return reminded7 ? 0 : UrgentReminderDays;
        return reminded30 ? 0 : ReminderDays;
    }

    public static decimal MonthlyCost(BillingCycle cycle, decimal? cost) => cycle switch
    {
        BillingCycle.Monthly => cost ?? 0,
        BillingCycle.Yearly => Math.Round((cost ?? 0) / 12m, 0),
        _ => 0,
    };

    public static bool HasRenewalCost(ServiceStatus status, BillingCycle cycle, decimal? cost, DateOnly? renewalDate) =>
        status == ServiceStatus.Active && cycle != BillingCycle.None && cost is > 0 && renewalDate is not null;

    public static long CostVnd(decimal cost) => (long)Math.Round(cost, MidpointRounding.AwayFromZero);

    public const int MaxDepreciationMonths = 600;

    public static int? DefaultDepreciationMonths(string categoryCode) => categoryCode switch
    {
        "MT" or "MH" or "KH" => 36,
        "DT" or "PK" => 24,
        _ => null,
    };

    public static int FullMonthsBetween(DateOnly from, DateOnly to)
    {
        if (to <= from) return 0;
        var m = (to.Year - from.Year) * 12 + to.Month - from.Month;
        var anchorDay = Math.Min(from.Day, DateTime.DaysInMonth(to.Year, to.Month));
        if (to.Day < anchorDay) m--;
        return Math.Max(0, m);
    }

    public sealed record Depreciation(int Months, int MonthsUsed, decimal Accumulated, decimal BookValue);

    public static Depreciation? Depreciate(decimal? price, DateOnly? purchaseDate, int? months, DateOnly today, DeviceStatus status)
    {
        if (price is not { } p || purchaseDate is not { } pd) return null;
        if (months is not { } n || n <= 0) return new(0, 0, 0, status is DeviceStatus.Retired or DeviceStatus.Lost ? 0 : p);
        var used = Math.Min(n, FullMonthsBetween(pd, today));
        var acc = used >= n ? p : Math.Round(p * used / n, 0, MidpointRounding.AwayFromZero);
        var book = status is DeviceStatus.Retired or DeviceStatus.Lost ? 0 : p - acc;
        return new(n, used, acc, book);
    }

    public static int? EffectiveMonths(int? deviceMonths, int? categoryMonths) => deviceMonths ?? categoryMonths;

    public const long MaxAttachmentBytes = 20 * 1024 * 1024;
    public const int MaxAttachmentsPerDevice = 30;
    public static readonly TimeSpan UploadUrlTtl = TimeSpan.FromMinutes(15);

    private static readonly HashSet<string> ImageExt = [".png", ".jpg", ".jpeg", ".webp", ".heic"];
    private static readonly HashSet<string> InvoiceExt = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic", ".xml", ".zip"];
    private static readonly HashSet<string> OtherExt = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic", ".xml", ".zip", ".docx", ".doc", ".xlsx", ".xls", ".txt"];

    public static string CleanFileName(string? name)
    {
        var n = new string((Path.GetFileName(name?.Replace('\\', '/') ?? "") ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (n.Length <= 200) return n;
        var ext = Path.GetExtension(n);
        return n[..(200 - ext.Length)] + ext;
    }


    public static List<(string Field, string Message)> ValidateAttachment(AttachmentKind kind, string fileName, long size)
    {
        var e = new List<(string, string)>();
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        if (fileName.Length == 0) e.Add(("fileName", "Thiếu tên tệp"));
        else if (kind == AttachmentKind.Photo && !ImageExt.Contains(ext)) e.Add(("fileName", "Ảnh chỉ nhận PNG, JPG, WEBP, HEIC"));
        else if (kind == AttachmentKind.Invoice && !InvoiceExt.Contains(ext)) e.Add(("fileName", "Hoá đơn chỉ nhận PDF, ảnh, XML hoá đơn điện tử, zip"));
        else if (kind == AttachmentKind.Other && !OtherExt.Contains(ext)) e.Add(("fileName", "Chỉ nhận PDF, ảnh, Word, Excel, XML, zip, txt"));
        if (size <= 0) e.Add(("size", "Tệp rỗng"));
        else if (size > MaxAttachmentBytes) e.Add(("size", "Tệp tối đa 20 MB"));
        return e;
    }

    public static string AttachmentKey(Guid deviceId, Guid id, string fileName)
    {
        var safe = new string(fileName.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_').ToArray()).Trim('_');
        return $"assets/devices/{deviceId:N}/{id:N}/{(safe.Length == 0 ? "file" : safe)}";
    }

    public static bool IsInline(string contentType) => contentType == "application/pdf" || contentType.StartsWith("image/", StringComparison.Ordinal);

    public const int HandoverRemindAfterDays = 3;

    public static string HandoverNumber(int year, int seq) => $"BB-{year}-{seq:00000}";

    public static string? CannotConfirmHandover(bool isOwner, bool requiresConfirmation, bool alreadyConfirmed)
    {
        if (!isOwner) return "Chỉ người nhận / trả thiết bị xác nhận biên bản";
        if (!requiresConfirmation) return "Biên bản này không cần xác nhận";
        if (alreadyConfirmed) return "Biên bản đã được xác nhận";
        return null;
    }

    public static bool HandoverReminderDue(bool requiresConfirmation, DateTimeOffset? confirmedAt, DateTimeOffset? remindedAt, DateTimeOffset createdAt,
        DateTimeOffset now) =>
        requiresConfirmation && confirmedAt is null && remindedAt is null && now - createdAt >= TimeSpan.FromDays(HandoverRemindAfterDays);
}
