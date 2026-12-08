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
}
