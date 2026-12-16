using System.Text.RegularExpressions;
using System.Text.Json;
using System.Text.Json.Nodes;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Notification.Contracts;

namespace OfficeHub.Modules.Settings.Domain;

/// <summary>Định nghĩa nhóm: tên hiển thị + khoá bí mật (không bao giờ trả ra API).</summary>
public sealed record SettingsGroupDef(string Group, string Name, string[] SecretKeys);

/// <summary>Kết quả chuẩn hoá một lần lưu: giá trị thường + bí mật cuối cùng (đã gộp giá trị cũ khi ô bí mật để trống).</summary>
public sealed record NormalizedSettings(JsonObject Values, Dictionary<string, string> Secrets);

/// <summary>Kiểm tra + chuẩn hoá cấu hình admin gửi lên (TEST-41). Hàm thuần — test ở OfficeHub.Modules.Settings.Tests.</summary>
public static partial class SettingsRules
{
    public static readonly IReadOnlyList<SettingsGroupDef> Groups =
    [
        new(SettingsGroups.S3, "Lưu trữ file (S3)", ["secretKey"]),
        new(SettingsGroups.Smtp, "Gửi mail (SMTP)", ["password"]),
        new(SettingsGroups.Fcm, "Thông báo đẩy (FCM)", ["serviceAccountJson"]),
        new(SettingsGroups.OfficeIps, "IP văn phòng", []),
        new(SettingsGroups.Telegram, "Telegram (đánh thức agent)", ["botToken"]),
        new(SettingsGroups.YouTube, "YouTube Data API", ["apiKey"]),
        new(SettingsGroups.TwoFactor, "Xác thực 2 lớp", []),
        new(SettingsGroups.Session, "Phiên đăng nhập", []),
        new(SettingsGroups.Password, "Mật khẩu & đăng nhập sai", []),
        new(SettingsGroups.Company, "Thông tin công ty", []),
    ];

    public static SettingsGroupDef? Find(string group) => Groups.FirstOrDefault(g => g.Group == group);

    public const int MaxIpRanges = 100;

    /// <param name="currentSecret">Bí mật đang có hiệu lực (DB / .env) — ô bí mật để trống thì giữ giá trị này.</param>
    /// <param name="stored">Giá trị đang lưu trong DB (null = chưa lưu) — trường chỉ endpoint riêng được đặt (logo công ty) lấy từ đây, không từ body.</param>
    public static NormalizedSettings Normalize(SettingsGroupDef def, JsonObject? input, IReadOnlyDictionary<string, string?>? secretsIn,
        IReadOnlyCollection<string>? clear, Func<string, string?> currentSecret, Validation v, JsonObject? stored = null)
    {
        input ??= [];
        var secrets = new Dictionary<string, string>();
        foreach (var key in def.SecretKeys)
        {
            var typed = secretsIn?.GetValueOrDefault(key);
            if (!string.IsNullOrWhiteSpace(typed)) secrets[key] = typed.Trim();
            else if (clear?.Contains(key) != true && currentSecret(key) is { Length: > 0 } old) secrets[key] = old;
        }
        var values = def.Group switch
        {
            SettingsGroups.S3 => S3(input, secrets, v),
            SettingsGroups.Smtp => Smtp(input, v),
            SettingsGroups.Fcm => Fcm(input, secrets, v),
            SettingsGroups.OfficeIps => OfficeIps(input, v),
            SettingsGroups.Telegram => Telegram(input, secrets, v),
            SettingsGroups.YouTube => YouTube(secretsIn, stored, secrets, v),
            SettingsGroups.TwoFactor => TwoFactor(input, v),
            SettingsGroups.Session => Session(input, v),
            SettingsGroups.Password => Password(input, v),
            SettingsGroups.Company => Company(input, stored, v),
            _ => [],
        };
        return new(values, secrets);
    }

    private static JsonObject S3(JsonObject i, Dictionary<string, string> secrets, Validation v)
    {
        var region = Str(i, "region"); var bucket = Str(i, "bucketFiles"); var access = Str(i, "accessKey");
        var serviceUrl = Str(i, "serviceUrl"); var prefix = Str(i, "keyPrefix") ?? "";
        var presign = Int(i, "presignMinutes") ?? 5;
        v.Required(region, "region", "Region").MaxLength(region, 50, "region", "Region");
        v.Required(bucket, "bucketFiles", "Bucket").MaxLength(bucket, 100, "bucketFiles", "Bucket");
        v.Required(access, "accessKey", "Access key").MaxLength(access, 200, "accessKey", "Access key");
        v.When(!secrets.ContainsKey("secretKey"), "secretKey", "Secret key không được để trống");
        v.When(serviceUrl is not null && !(Uri.TryCreate(serviceUrl, UriKind.Absolute, out var u) && u.Scheme is "http" or "https"),
            "serviceUrl", "Endpoint phải là URL http(s), vd https://s3.example.com");
        v.When(prefix.Contains("..") || prefix.Length > 200, "keyPrefix", "Thư mục gốc không hợp lệ (tối đa 200 ký tự, không có \"..\")");
        v.When(presign is < 1 or > 1440, "presignMinutes", "Hạn link tạm từ 1 đến 1440 phút");
        return new()
        {
            ["region"] = region, ["serviceUrl"] = serviceUrl, ["forcePathStyle"] = Bool(i, "forcePathStyle") ?? false, ["accessKey"] = access,
            ["bucketFiles"] = bucket, ["keyPrefix"] = prefix, ["presignMinutes"] = presign,
        };
    }

    private static JsonObject Smtp(JsonObject i, Validation v)
    {
        var host = Str(i, "host"); var from = Str(i, "fromEmail"); var user = Str(i, "username");
        var port = Int(i, "port") ?? 587;
        v.Required(host, "host", "Máy chủ SMTP").MaxLength(host, 200, "host", "Máy chủ SMTP");
        v.When(port is < 1 or > 65535, "port", "Cổng từ 1 đến 65535");
        v.Required(from, "fromEmail", "Email người gửi").Email(from, "fromEmail");
        v.MaxLength(user, 200, "username", "Tài khoản");
        var name = Str(i, "fromName") ?? "OfficeHub";
        v.MaxLength(name, 100, "fromName", "Tên người gửi");
        return new()
        {
            ["host"] = host, ["port"] = port, ["useSsl"] = Bool(i, "useSsl") ?? false, ["username"] = user, ["fromEmail"] = from,
            ["fromName"] = name, ["checkCertificateRevocation"] = Bool(i, "checkCertificateRevocation") ?? true,
        };
    }

    private static JsonObject Fcm(JsonObject i, Dictionary<string, string> secrets, Validation v)
    {
        var projectId = Str(i, "projectId");
        string? jsonProject = null;
        if (!secrets.TryGetValue("serviceAccountJson", out var json))
            v.Add("serviceAccountJson", "Chưa có service account JSON (Firebase Console → Project settings → Service accounts → Generate new private key)");
        else
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                string? Prop(string n) => root.ValueKind == JsonValueKind.Object && root.TryGetProperty(n, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
                if (Prop("type") != "service_account" || string.IsNullOrWhiteSpace(Prop("private_key")) || string.IsNullOrWhiteSpace(Prop("client_email")))
                    v.Add("serviceAccountJson", "Không phải file service account của Firebase (thiếu type = service_account / private_key / client_email)");
                jsonProject = Prop("project_id");
            }
            catch (JsonException) { v.Add("serviceAccountJson", "Service account không phải JSON hợp lệ"); }
        }
        projectId ??= jsonProject;
        v.MaxLength(projectId, 100, "projectId", "Project ID");
        return new() { ["projectId"] = projectId };
    }

    /// <summary>Bật thì bắt buộc chat id + bot token đúng dạng; tắt thì được để trống (lưu sẵn để bật sau).</summary>
    private static JsonObject Telegram(JsonObject i, Dictionary<string, string> secrets, Validation v)
    {
        var enabled = Bool(i, "enabled") ?? false;
        var chatId = Str(i, "chatId");
        if (chatId is not null && !TelegramRules.ChatId().IsMatch(chatId))
            v.Add("chatId", "Chat id là số (nhóm dạng -100…) hoặc @tenkenh");
        else if (enabled && chatId is null) v.Add("chatId", "Bật kênh thì phải có chat id");
        if (secrets.TryGetValue("botToken", out var token) && !TelegramRules.BotToken().IsMatch(token))
            v.Add("botToken", "Bot token dạng 123456789:AA… (lấy từ @BotFather)");
        else if (enabled && token is null) v.Add("botToken", "Bật kênh thì phải có bot token");
        return new() { ["enabled"] = enabled, ["chatId"] = chatId };
    }

    /// <summary>
    /// Khoá YouTube Data API (TEST-298): bắt buộc có khoá. Lần lưu đầu (chưa có dòng DB) phải gõ khoá — không chép ngầm khoá .env vào DB
    /// (đổi .env sau đó vẫn có tác dụng khi chưa lưu trên trang). Đã lưu rồi thì để trống = giữ khoá cũ. Khoá Google Cloud: chữ, số, "-", "_".
    /// </summary>
    private static JsonObject YouTube(IReadOnlyDictionary<string, string?>? typed, JsonObject? stored, Dictionary<string, string> secrets, Validation v)
    {
        if (stored is null && string.IsNullOrWhiteSpace(typed?.GetValueOrDefault("apiKey"))) secrets.Remove("apiKey");
        if (!secrets.TryGetValue("apiKey", out var key)) v.Add("apiKey", "Nhập khoá YouTube Data API (Google Cloud → APIs & Services → Credentials)");
        else if (!YouTubeKeyRegex().IsMatch(key)) v.Add("apiKey", "Khoá YouTube chỉ gồm chữ, số, \"-\", \"_\" (20–200 ký tự), vd AIza…");
        return [];
    }

    [GeneratedRegex("^[A-Za-z0-9_-]{20,200}$")]
    private static partial Regex YouTubeKeyRegex();

    /// <summary>Phạm vi bắt buộc 2FA (TEST-258): admin_hr / managers / all. Admin + HR luôn bắt buộc — không có lựa chọn bỏ.</summary>
    private static JsonObject TwoFactor(JsonObject i, Validation v)
    {
        var scope = Str(i, "scope") ?? TwoFactorScopes.AdminHr;
        v.When(!TwoFactorScopes.Values.Contains(scope), "scope", "Phạm vi chỉ chọn: admin + HR / thêm quản lý / mọi người");
        return new() { ["scope"] = scope };
    }

    /// <summary>Thời hạn phiên (TEST-259): idleHours 1–720 (mặc định 168); maxDays 0–365 (0 = không giới hạn), nếu đặt thì ≥ thời gian không hoạt động.</summary>
    private static JsonObject Session(JsonObject i, Validation v)
    {
        var idle = Int(i, "idleHours") ?? SessionSettings.DefaultIdleHours;
        var max = Int(i, "maxDays") ?? 0;
        v.When(idle is < SessionSettings.MinIdleHours or > SessionSettings.MaxIdleHours, "idleHours",
            $"Thời gian không hoạt động từ {SessionSettings.MinIdleHours} đến {SessionSettings.MaxIdleHours} giờ");
        v.When(max is < 0 or > SessionSettings.MaxMaxDays, "maxDays", $"Thời hạn tối đa từ 0 (không giới hạn) đến {SessionSettings.MaxMaxDays} ngày");
        v.When(max > 0 && max * 24 < idle, "maxDays", "Thời hạn tối đa phải dài hơn thời gian không hoạt động");
        return new() { ["idleHours"] = idle, ["maxDays"] = max };
    }

    /// <summary>Chính sách mật khẩu (TEST-260): độ dài 8–64, 4 loại ký tự bật / tắt, số lần sai 3–20, thời gian chặn 1–1440 phút.</summary>
    private static JsonObject Password(JsonObject i, Validation v)
    {
        var d = new PasswordPolicySettings();
        var min = Int(i, "minLength") ?? d.MinLength;
        var fails = Int(i, "maxFailures") ?? d.MaxFailures;
        var block = Int(i, "blockMinutes") ?? d.BlockMinutes;
        v.When(min is < PasswordPolicySettings.MinMinLength or > PasswordPolicySettings.MaxMinLength, "minLength",
            $"Độ dài tối thiểu từ {PasswordPolicySettings.MinMinLength} đến {PasswordPolicySettings.MaxMinLength} ký tự");
        v.When(fails is < PasswordPolicySettings.MinMaxFailures or > PasswordPolicySettings.MaxMaxFailures, "maxFailures",
            $"Số lần sai từ {PasswordPolicySettings.MinMaxFailures} đến {PasswordPolicySettings.MaxMaxFailures}");
        v.When(block is < PasswordPolicySettings.MinBlockMinutes or > PasswordPolicySettings.MaxBlockMinutes, "blockMinutes",
            $"Thời gian chặn từ {PasswordPolicySettings.MinBlockMinutes} đến {PasswordPolicySettings.MaxBlockMinutes} phút");
        return new()
        {
            ["minLength"] = min, ["requireDigit"] = Bool(i, "requireDigit") ?? d.RequireDigit, ["requireLowercase"] = Bool(i, "requireLowercase") ?? d.RequireLowercase,
            ["requireUppercase"] = Bool(i, "requireUppercase") ?? d.RequireUppercase,
            ["requireNonAlphanumeric"] = Bool(i, "requireNonAlphanumeric") ?? d.RequireNonAlphanumeric,
            ["maxFailures"] = fails, ["blockMinutes"] = block,
        };
    }

    /// <summary>Mã số thuế VN: 10 số, chi nhánh thêm "-" + 3 số.</summary>
    [GeneratedRegex(@"^\d{10}(-\d{3})?$")]
    private static partial Regex TaxCodeRegex();

    /// <summary>
    /// Thông tin công ty (TEST-261): tên hiển thị bắt buộc ≤ 100; tên pháp lý ≤ 200; MST 10 số (+ "-xxx"); địa chỉ ≤ 300; điện thoại ≤ 30;
    /// email; website http(s). <c>logoKey</c> KHÔNG lấy từ body (không cho trỏ sang file S3 khác) — giữ giá trị đang lưu.
    /// </summary>
    private static JsonObject Company(JsonObject i, JsonObject? stored, Validation v)
    {
        var name = Str(i, "name"); var legal = Str(i, "legalName"); var tax = Str(i, "taxCode"); var address = Str(i, "address");
        var phone = Str(i, "phone"); var email = Str(i, "email"); var website = Str(i, "website");
        v.Required(name, "name", "Tên công ty").MaxLength(name, 100, "name", "Tên công ty");
        v.MaxLength(legal, 200, "legalName", "Tên pháp lý").MaxLength(address, 300, "address", "Địa chỉ").MaxLength(phone, 30, "phone", "Điện thoại");
        v.When(tax is not null && !TaxCodeRegex().IsMatch(tax), "taxCode", "Mã số thuế gồm 10 chữ số (chi nhánh: 10 số + \"-\" + 3 số)");
        if (email is not null) v.Email(email, "email").MaxLength(email, 200, "email", "Email");
        v.When(website is not null && (website.Length > 200 || !(Uri.TryCreate(website, UriKind.Absolute, out var u) && u.Scheme is "http" or "https")),
            "website", "Website phải là URL http(s), vd https://congty.vn");
        var logo = stored is null ? null : Str(stored, "logoKey");
        return new()
        {
            ["name"] = name, ["legalName"] = legal, ["taxCode"] = tax, ["address"] = address, ["phone"] = phone, ["email"] = email,
            ["website"] = website, ["logoKey"] = CompanySettings.IsLogoKey(logo) ? logo : null,
        };
    }

    private static JsonObject OfficeIps(JsonObject i, Validation v)
    {
        var ranges = new JsonArray();
        var items = i["ranges"] as JsonArray ?? [];
        if (items.Count > MaxIpRanges) { v.Add("ranges", $"Tối đa {MaxIpRanges} dải IP"); return new() { ["ranges"] = ranges }; }
        for (var k = 0; k < items.Count; k++)
        {
            var o = items[k] as JsonObject ?? [];
            var cidr = Str(o, "cidr"); var note = Str(o, "note");
            var net = OfficeIpSettings.TryParse(cidr);
            if (net is null)
                v.Add($"ranges[{k}].cidr", string.IsNullOrEmpty(cidr) ? "Nhập IP hoặc dải CIDR" : $"\"{cidr}\" không phải IP / CIDR hợp lệ (vd 203.0.113.10 hoặc 203.0.113.0/24)");
            v.MaxLength(note, 200, $"ranges[{k}].note", "Ghi chú");
            ranges.Add(new JsonObject { ["cidr"] = net?.ToString() ?? cidr, ["note"] = note });
        }
        return new() { ["ranges"] = ranges };
    }

    private static string? Str(JsonObject o, string k) =>
        o[k] is JsonValue val && val.GetValueKind() == JsonValueKind.String && val.GetValue<string>() is { } s && !string.IsNullOrWhiteSpace(s) ? s.Trim() : null;
    private static bool? Bool(JsonObject o, string k) =>
        o[k] is JsonValue val && val.GetValueKind() is JsonValueKind.True or JsonValueKind.False ? val.GetValue<bool>() : null;
    private static int? Int(JsonObject o, string k) =>
        o[k] is JsonValue val && val.GetValueKind() == JsonValueKind.Number && val.TryGetValue<int>(out var n) ? n : null;
}
