using System.ComponentModel.DataAnnotations;

namespace OfficeHub.BuildingBlocks.Configuration;

public sealed class AppSettings
{
    public const string Section = "App";
    [Required(ErrorMessage = "Thiếu App__Name trong .env")] public string Name { get; set; } = "OfficeHub";
    [Required(ErrorMessage = "Thiếu App__BaseUrl trong .env"), Url] public string BaseUrl { get; set; } = "";
}

public sealed class DataProtectionSettings
{
    public const string Section = "DataProtection";
    [Required(ErrorMessage = "Thiếu DataProtection__KeysPath trong .env")] public string KeysPath { get; set; } = "";
}

public sealed class S3Settings
{
    public const string Section = "S3";
    [Required(ErrorMessage = "Thiếu S3__Region trong .env")] public string Region { get; set; } = "";
    public string? ServiceUrl { get; set; }
    public bool ForcePathStyle { get; set; }
    [Required(ErrorMessage = "Thiếu S3__AccessKey trong .env")] public string AccessKey { get; set; } = "";
    [Required(ErrorMessage = "Thiếu S3__SecretKey trong .env")] public string SecretKey { get; set; } = "";
    [Required(ErrorMessage = "Thiếu S3__BucketFiles trong .env")] public string BucketFiles { get; set; } = "";
    public string KeyPrefix { get; set; } = "";
    public string FilesPrefix => NormalizePrefix(KeyPrefix) + "files/";
    private static string NormalizePrefix(string p) => string.IsNullOrWhiteSpace(p) ? "" : p.Trim().Trim('/') + "/";
    [Range(1, 1440)] public int PresignMinutes { get; set; } = 5;
}

public sealed class EncryptionSettings
{
    public const string Section = "Encryption";
    public const string DefaultKeyId = "k1";
    public const string KeyIdError = "Encryption__KeyId chỉ gồm chữ thường / số / - (1–16 ký tự), vd k2";
    public const string PreviousError = "Encryption__PreviousKeys dạng \"id:base64;id:base64\" — id như Encryption__KeyId, khoá base64 đúng 32 byte";

    [Required(ErrorMessage = "Thiếu Encryption__Key trong .env")] public string Key { get; set; } = "";
    public string? KeyId { get; set; }
    public string? PreviousKeys { get; set; }

    public static bool IsValidKeyId(string id) => id.Length is >= 1 and <= 16 && id.All(c => char.IsAsciiLetterLower(c) || char.IsAsciiDigit(c) || c == '-');

    public static List<(string Id, byte[] Key)>? ParsePrevious(string? value)
    {
        var list = new List<(string, byte[])>();
        foreach (var part in (value ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var sep = part.IndexOf(':');
            if (sep <= 0) return null;
            var id = part[..sep].Trim();
            byte[]? key;
            try { key = Convert.FromBase64String(part[(sep + 1)..].Trim()) is { Length: 32 } k ? k : null; } catch (FormatException) { key = null; }
            if (!IsValidKeyId(id) || key is null) return null;
            list.Add((id, key));
        }
        return list;
    }
}

public sealed class ChatSettings : IValidatableObject
{
    public const string Section = "Chat";
    [Required(ErrorMessage = "Thiếu Chat__InternalKey trong .env"), MinLength(32, ErrorMessage = "Chat__InternalKey phải dài tối thiểu 32 ký tự (openssl rand -base64 32)")]
    public string InternalKey { get; set; } = "";
    public string? McpToRealtimeKey { get; set; }
    public string? RealtimeToApiKey { get; set; }
    public string? McpToApiKey { get; set; }
    public string? ApiToRealtimeKey { get; set; }

    public string McpApiKey => string.IsNullOrWhiteSpace(McpToApiKey) ? InternalKey : McpToApiKey.Trim();
    public string McpRealtimeKey => string.IsNullOrWhiteSpace(McpToRealtimeKey) ? InternalKey : McpToRealtimeKey.Trim();
    public string RealtimeApiKey => string.IsNullOrWhiteSpace(RealtimeToApiKey) ? InternalKey : RealtimeToApiKey.Trim();

    public string ApiRealtimeKey => string.IsNullOrWhiteSpace(ApiToRealtimeKey) ? InternalKey : ApiToRealtimeKey.Trim();

    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (!string.IsNullOrWhiteSpace(McpToRealtimeKey) && McpToRealtimeKey.Trim().Length < 32)
            yield return new("Chat__McpToRealtimeKey phải dài tối thiểu 32 ký tự (hoặc để trống = dùng Chat__InternalKey)", [nameof(McpToRealtimeKey)]);
        if (!string.IsNullOrWhiteSpace(RealtimeToApiKey) && RealtimeToApiKey.Trim().Length < 32)
            yield return new("Chat__RealtimeToApiKey phải dài tối thiểu 32 ký tự (hoặc để trống = dùng Chat__InternalKey)", [nameof(RealtimeToApiKey)]);
        if (!string.IsNullOrWhiteSpace(McpToApiKey) && McpToApiKey.Trim().Length < 32)
            yield return new("Chat__McpToApiKey phải dài tối thiểu 32 ký tự (hoặc để trống = dùng Chat__InternalKey)", [nameof(McpToApiKey)]);
        if (!string.IsNullOrWhiteSpace(ApiToRealtimeKey) && ApiToRealtimeKey.Trim().Length < 32)
            yield return new("Chat__ApiToRealtimeKey phải dài tối thiểu 32 ký tự (hoặc để trống = dùng Chat__InternalKey)", [nameof(ApiToRealtimeKey)]);
    }
}

public sealed class SmtpSettings
{
    public const string Section = "Smtp";
    [Required(ErrorMessage = "Thiếu Smtp__Host trong .env")] public string Host { get; set; } = "";
    [Range(1, 65535)] public int Port { get; set; } = 587;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public bool UseSsl { get; set; }
    [Required(ErrorMessage = "Thiếu Smtp__FromEmail trong .env"), EmailAddress] public string FromEmail { get; set; } = "";
    public string FromName { get; set; } = "OfficeHub";
    public bool CheckCertificateRevocation { get; set; } = true;
}

public sealed class OfficeSettings
{
    public const string Section = "Office";
    [Required(ErrorMessage = "Thiếu Office__TimeZone trong .env")] public string TimeZone { get; set; } = "Asia/Ho_Chi_Minh";
    public string IpRanges { get; set; } = "";
    [Range(1, 240)] public int InactiveMinutes { get; set; } = 15;
}
