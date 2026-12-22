using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Chat.Domain;

public static class ChatRules
{
    public const int MaxTextLength = 1000;
    public const int MaxAttachments = 5;
    public const long MaxImageSize = 10L * 1024 * 1024;
    public const long MaxFileSize = 25L * 1024 * 1024;
    public const int MaxPreviewLength = 80;
    public const string DeletedPreview = "Tin nhắn đã thu hồi";
    public const string SystemSenderName = "OfficeHub";
    public const int BotMessagesPerHour = 60;
    public static readonly TimeSpan BotQuotaWindow = TimeSpan.FromHours(1);
    public const string AiNotBotMessage = "Chỉ tài khoản bot (HR đánh dấu) được nhắn tin qua trợ lý AI — nhắn trên web hoặc trong văn phòng 3D";

    public static bool BotCanUse(ConversationType type) => type is ConversationType.Office or ConversationType.Direct or ConversationType.Room;

    public static readonly TimeSpan EditWindow = TimeSpan.FromHours(24);
    public const string EditExpiredMessage = "Chỉ sửa được tin nhắn trong 24 giờ sau khi gửi";
    public const int MaxEmojiLength = 32;
    public const int MaxReactionKinds = 20;
    public const int MaxGroupTitleLength = 100;
    public const int MaxGroupMembers = 100;
    public const int MinSearchLength = 2;
    public const int MaxSearchResults = 50;

    public const int MaxMentions = 10;
    public const int MaxMentionCandidates = 20;
    public const int MaxPeople = 20;

    public static bool CanMention(ConversationType type) => type != ConversationType.Direct;

    public static List<Guid> MentionTargets(string? text, IEnumerable<(Guid UserId, string Code)> candidates, Guid senderId)
    {
        var codes = OfficeHub.BuildingBlocks.Text.MentionCodes.Parse(text, MaxMentions * 2);
        if (codes.Count == 0) return [];
        var byCode = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);
        foreach (var (userId, code) in candidates) byCode.TryAdd(code, userId);
        var list = new List<Guid>();
        foreach (var code in codes)
            if (byCode.TryGetValue(code, out var u) && u != senderId && !list.Contains(u) && list.Count < MaxMentions) list.Add(u);
        return list;
    }

    public static string MentionPushTitle(string senderName, string where) => $"{senderName} nhắc bạn · {where}";

    public static bool CanEdit(DateTimeOffset createdAt, DateTimeOffset now) => now - createdAt <= EditWindow;

    public static string? NormalizeEmoji(string? emoji)
    {
        var e = emoji?.Trim();
        if (string.IsNullOrEmpty(e) || e.Length > MaxEmojiLength || new StringInfo(e).LengthInTextElements != 1) return null;
        var symbol = false;
        foreach (var r in e.EnumerateRunes())
        {
            var cat = Rune.GetUnicodeCategory(r);
            if (Rune.IsLetter(r) || Rune.IsWhiteSpace(r) || cat is UnicodeCategory.Control or UnicodeCategory.PrivateUse) return null;
            if (cat == UnicodeCategory.OtherSymbol) symbol = true;
        }
        return symbol ? e : null;
    }

    public static List<(string Field, string Message)> ValidateGroup(string? title, int memberCount)
    {
        var e = new List<(string, string)>();
        if (string.IsNullOrWhiteSpace(title)) e.Add(("title", "Nhập tên nhóm"));
        else if (title.Trim().Length > MaxGroupTitleLength) e.Add(("title", $"Tên nhóm tối đa {MaxGroupTitleLength} ký tự"));
        if (memberCount < 1) e.Add(("userIds", "Chọn ít nhất một đồng nghiệp"));
        else if (memberCount + 1 > MaxGroupMembers) e.Add(("userIds", $"Nhóm tối đa {MaxGroupMembers} người"));
        return e;
    }

    public static string LikeContains(string term) =>
        "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";

    public const int LibraryDefaultTake = 30;
    public const int LibraryMaxTake = 50;

    public static LibraryKind? ParseLibraryKind(string? kind) => kind?.Trim().ToLowerInvariant() switch
    {
        "media" => LibraryKind.Media,
        "files" => LibraryKind.Files,
        "links" => LibraryKind.Links,
        _ => null,
    };

    public static int LibraryTake(int? take) => Math.Clamp(take ?? LibraryDefaultTake, 1, LibraryMaxTake);

    private static readonly Regex UrlPattern = new(@"https?://[^\s<>""'`]+",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled, TimeSpan.FromMilliseconds(200));

    public static List<(string Url, string Host)> ExtractLinks(string? text)
    {
        var list = new List<(string Url, string Host)>();
        if (string.IsNullOrEmpty(text) || !text.Contains("://", StringComparison.Ordinal)) return list;
        foreach (Match m in UrlPattern.Matches(text))
        {
            var url = TrimUrlTail(m.Value);
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || uri.Host.Length == 0) continue;
            if (list.Exists(x => x.Url == url)) continue;
            list.Add((url, uri.Host));
        }
        return list;
    }

    private static string TrimUrlTail(string url)
    {
        while (url.Length > 0)
        {
            var c = url[^1];
            if (".,;:!?'\"".Contains(c)) { url = url[..^1]; continue; }
            if (c is ')' or ']' or '}')
            {
                var open = c == ')' ? '(' : c == ']' ? '[' : '{';
                if (url.Count(x => x == c) > url.Count(x => x == open)) { url = url[..^1]; continue; }
            }
            break;
        }
        return url;
    }

    public static bool BotQuotaLeft(int sentLastHour) => sentLastHour < BotMessagesPerHour;
    public const int BotUploadsPerHour = 30;
    public static bool BotUploadQuotaLeft(int usedLastHour) => usedLastHour < BotUploadsPerHour;
    public static readonly TimeSpan MinSendInterval = TimeSpan.FromSeconds(1);
    public static readonly TimeSpan UploadUrlTtl = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan AttachmentUrlTtl = TimeSpan.FromMinutes(60);
    public static readonly TimeSpan AiAttachmentUrlTtl = TimeSpan.FromMinutes(10);
    public const int PreviewMaxSide = 1280;
    public const int PreviewMinSide = 64;
    public const int ScreenMaxSide = 1920;
    public static readonly TimeSpan TicketCleanupAfter = TimeSpan.FromHours(24);

    public const string OfficeAlias = "office";
    public const string RoomAliasPrefix = "room:";

    private static readonly HashSet<string> Blocked = new(StringComparer.OrdinalIgnoreCase)
    {
        ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".ps1", ".vbs", ".jar", ".apk", ".dll", ".sh", ".app", ".dmg", ".pkg",
    };

    private static readonly HashSet<string> ImageTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/gif",
    };

    public static (Guid Low, Guid High) DirectPair(Guid a, Guid b) =>
        string.CompareOrdinal(a.ToString(), b.ToString()) <= 0 ? (a, b) : (b, a);

    public static string Fold(string? s)
    {
        var sb = new StringBuilder();
        foreach (var c in (s ?? "").Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(c is 'đ' or 'Đ' ? 'd' : char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }

    public static string? NormalizeText(string? text)
    {
        var t = text?.Trim();
        return string.IsNullOrEmpty(t) ? null : t;
    }

    public static List<(string Field, string Message)> ValidateMessage(string? text, int attachmentCount)
    {
        var e = new List<(string, string)>();
        if (text is null && attachmentCount == 0) e.Add(("text", "Nhập nội dung hoặc đính kèm ít nhất một tệp"));
        if (text is { Length: > MaxTextLength }) e.Add(("text", $"Tin nhắn tối đa {MaxTextLength} ký tự"));
        if (attachmentCount > MaxAttachments) e.Add(("uploadIds", $"Mỗi tin đính kèm tối đa {MaxAttachments} tệp"));
        return e;
    }

    public static bool IsBlocked(string fileName) => Blocked.Contains(Path.GetExtension(fileName));

    public static bool IsImageType(string contentType) => ImageTypes.Contains(contentType);

    public static bool IsImage(string contentType) => IsImageType(NormalizeContentType(contentType));

    public static bool IsScreenImage(string contentType) => NormalizeContentType(contentType) is "image/png" or "image/jpeg" or "image/webp";

    public static long MaxSizeOf(string contentType) => IsImage(contentType) ? MaxImageSize : MaxFileSize;

    public static List<(string Field, string Message)> ValidateUpload(string fileName, string contentType, long size)
    {
        var e = new List<(string, string)>();
        if (fileName.Length == 0) e.Add(("fileName", "Thiếu tên tệp"));
        else if (IsBlocked(fileName)) e.Add(("fileName", "Không gửi file chạy chương trình (.exe, .bat, .apk…)"));
        else if (!OfficeHub.BuildingBlocks.Storage.FileTypes.IsAllowed(fileName)) e.Add(("fileName", $"Không gửi được loại tệp {Path.GetExtension(fileName)}"));
        if (size <= 0) e.Add(("size", "Tệp rỗng"));
        else if (size > MaxSizeOf(contentType))
            e.Add(("size", IsImage(contentType) ? "Ảnh tối đa 10 MB" : "Tệp tối đa 25 MB"));
        return e;
    }

    public static string NormalizeContentType(string? contentType)
    {
        var ct = contentType?.Split(';')[0].Trim().ToLowerInvariant();
        return ct is { Length: > 2 and <= 150 } && ct.Count(c => c == '/') == 1 && ct.All(c => char.IsAsciiLetterOrDigit(c) || "/.+-_".Contains(c))
            ? ct : "application/octet-stream";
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
        $"chat/{now:yyyy}/{now:MM}/{ticketId:N}/{SafeKeyName(fileName)}";

    public static string Preview(string? text, IReadOnlyList<(string FileName, bool IsImage)> attachments)
    {
        var s = text is not null ? text.ReplaceLineEndings(" ")
            : attachments.Count > 0 ? $"{(attachments[0].IsImage ? "[Ảnh]" : "[Tệp]")} {attachments[0].FileName}"
            : "";
        return s.Length > MaxPreviewLength ? s[..(MaxPreviewLength - 1)] + "…" : s;
    }
}
