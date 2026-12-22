using System.Globalization;
using System.Text;
using OfficeHub.BuildingBlocks.Storage;

namespace OfficeHub.Modules.Projects.Domain;

public static class CommentFileRules
{
    public const int MaxAttachments = 5;
    public const long MaxImageSize = 10L * 1024 * 1024;
    public const long MaxFileSize = 25L * 1024 * 1024;
    public const int BotUploadsPerHour = 30;
    public static readonly TimeSpan BotQuotaWindow = TimeSpan.FromHours(1);
    public static readonly TimeSpan UploadUrlTtl = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan AttachmentUrlTtl = TimeSpan.FromMinutes(60);
    public static readonly TimeSpan AiAttachmentUrlTtl = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan TicketCleanupAfter = TimeSpan.FromHours(24);
    public const int PreviewMaxSide = 1280;
    public const int PreviewMinSide = 64;

    private static readonly HashSet<string> Blocked = new(StringComparer.OrdinalIgnoreCase)
    {
        ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".ps1", ".vbs", ".jar", ".apk", ".dll", ".sh", ".app", ".dmg", ".pkg",
    };

    private static readonly HashSet<string> ImageTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/gif",
    };

    public static bool IsImage(string contentType) => ImageTypes.Contains(contentType);

    public static long MaxSizeOf(string contentType) => IsImage(contentType) ? MaxImageSize : MaxFileSize;

    public static bool QuotaLeft(int usedLastHour) => usedLastHour < BotUploadsPerHour;

    public static List<(string Field, string Message)> ValidateUpload(string fileName, string contentType, long size)
    {
        var e = new List<(string, string)>();
        if (fileName.Length == 0) e.Add(("fileName", "Thiếu tên tệp"));
        else if (Blocked.Contains(Path.GetExtension(fileName))) e.Add(("fileName", "Không gửi file chạy chương trình (.exe, .bat, .apk…)"));
        else if (!FileTypes.IsAllowed(fileName)) e.Add(("fileName", $"Không gửi được loại tệp {Path.GetExtension(fileName)}"));
        if (size <= 0) e.Add(("size", "Tệp rỗng"));
        else if (size > MaxSizeOf(contentType)) e.Add(("size", IsImage(contentType) ? "Ảnh tối đa 10 MB" : "Tệp tối đa 25 MB"));
        return e;
    }

    public static List<(string Field, string Message)> ValidateComment(string? content, int attachmentCount)
    {
        var e = new List<(string, string)>();
        var text = content?.Trim() ?? "";
        if (text.Length == 0 && attachmentCount == 0) e.Add(("content", "Nhập nội dung hoặc đính kèm ít nhất một tệp"));
        if (text.Length > TaskRules.MaxComment) e.Add(("content", $"Nội dung tối đa {TaskRules.MaxComment} ký tự"));
        if (attachmentCount > MaxAttachments) e.Add(("uploadIds", $"Mỗi bình luận đính kèm tối đa {MaxAttachments} tệp"));
        return e;
    }

    public static string CleanFileName(string? fileName)
    {
        var name = new string(Path.GetFileName((fileName ?? "").Replace('\\', '/')).Where(c => !char.IsControl(c)).ToArray()).Trim();
        return name.Length > 300 ? name[^300..] : name;
    }

    public static string SafeKeyName(string fileName)
    {
        var sb = new StringBuilder();
        foreach (var c in fileName.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            var ch = c is 'đ' ? 'd' : c is 'Đ' ? 'D' : c;
            var o = char.IsAsciiLetterOrDigit(ch) || ch is '.' or '_' ? ch : '-';
            if (o == '-' && sb.Length > 0 && sb[^1] == '-') continue;
            if (o == '.' && sb.Length > 0 && sb[^1] == '-') sb.Length--;
            sb.Append(o);
        }
        var s = sb.ToString().Trim('-', '.');
        if (s.Length > 120) s = s[^120..];
        return s.Length == 0 ? "file" : s;
    }

    public static string FileKey(DateTimeOffset now, Guid ticketId, string fileName) =>
        $"projects/comments/{now:yyyy}/{now:MM}/{ticketId:N}/{SafeKeyName(fileName)}";

    public static string Preview(string content, IReadOnlyList<(string FileName, bool IsImage)> files)
    {
        var s = content.Length > 0 ? content
            : files.Count > 0 ? $"{(files[0].IsImage ? "[Ảnh]" : "[Tệp]")} {files[0].FileName}" + (files.Count > 1 ? $" +{files.Count - 1}" : "")
            : "";
        return s.Length > 200 ? s[..200] + "…" : s;
    }
}
