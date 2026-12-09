using OfficeHub.BuildingBlocks.Storage;

namespace OfficeHub.Modules.Projects.Domain;

/// <summary>
/// Tệp biên bản / ảnh nghiệm thu mốc (TEST-277) — quy tắc thuần, test: tests/OfficeHub.Modules.Projects.Tests/MilestoneFileRulesTests.cs.
/// Loại / cỡ tệp, tên hiển thị, hạn vé / link dùng chung <see cref="CommentFileRules"/> (ảnh ≤ 10 MB, tệp khác ≤ 25 MB). Chỉ quản lý dự án / HR thêm / xoá;
/// đính kèm được khi nghiệm thu và sau khi đã nghiệm thu; dự án đã đóng → chặn thêm / xoá, vẫn xem được.
/// </summary>
public static class MilestoneFileRules
{
    /// <summary>Tối đa số tệp của một mốc (đã gắn + đang gắn thêm).</summary>
    public const int MaxAttachments = 10;

    public static string TooMany => $"Mỗi mốc đính kèm tối đa {MaxAttachments} tệp";

    /// <summary>Lỗi khi gắn thêm <paramref name="adding"/> tệp vào mốc đang có <paramref name="existing"/> tệp; null = được.</summary>
    public static string? CountError(int existing, int adding) => existing + adding > MaxAttachments ? TooMany : null;

    /// <summary>Còn chỗ để xin thêm vé tải lên (mốc đã đủ tệp → chặn ngay khi xin vé).</summary>
    public static bool HasRoom(int existing) => existing < MaxAttachments;

    /// <summary>Khoá S3 riêng của mốc: <c>projects/{dự án}/milestones/{mốc}/{vé}/{tên}</c> (tên gốc lưu ở DB).</summary>
    public static string FileKey(Guid projectId, Guid milestoneId, Guid ticketId, string fileName) =>
        $"projects/{projectId:N}/milestones/{milestoneId:N}/{ticketId:N}/{CommentFileRules.SafeKeyName(fileName)}";

    /// <summary>Cách xem trước tệp trên web (TEST-284), trả trong DTO <c>previewKind</c>.</summary>
    public static class Preview
    {
        public const string Image = "image", Pdf = "pdf", Docx = "docx", Html = "html", Text = "text", None = "none";
    }

    /// <summary>HTML / chữ thuần lớn hơn mức này → không xem trước (400), chỉ tải về.</summary>
    public const long MaxTextPreviewSize = 2L * 1024 * 1024;

    public const string TooLargeToPreview = "Tệp quá lớn để xem trước — tải về";
    public const string NoPreview = "Loại tệp này không xem trước được — tải về";

    /// <summary>
    /// Loại xem trước theo đuôi tệp: ảnh (jpeg / png / webp / gif) · pdf · docx (Word mới; .doc cũ không) · html / htm · txt / csv / md;
    /// còn lại (xlsx, pptx, zip…) → none = chỉ tải về.
    /// </summary>
    public static string PreviewKind(string fileName)
    {
        if (CommentFileRules.IsImage(FileTypes.ContentTypeFor(fileName))) return Preview.Image;
        return Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".pdf" => Preview.Pdf,
            ".docx" => Preview.Docx,
            ".html" or ".htm" => Preview.Html,
            ".txt" or ".csv" or ".md" => Preview.Text,
            _ => Preview.None,
        };
    }

    /// <summary>Lỗi khi lấy nội dung xem trước (<c>GET /milestone-attachments/{id}/content</c>); null = được. Ảnh dùng <c>/preview</c> → cũng lỗi ở đây.</summary>
    public static string? ContentError(string kind, long size) => kind switch
    {
        Preview.Pdf or Preview.Docx => null,
        Preview.Html or Preview.Text => size > MaxTextPreviewSize ? TooLargeToPreview : null,
        _ => NoPreview,
    };
}
