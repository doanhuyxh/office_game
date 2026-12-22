using OfficeHub.BuildingBlocks.Storage;

namespace OfficeHub.Modules.Projects.Domain;

public static class MilestoneFileRules
{
    public const int MaxAttachments = 10;

    public static string TooMany => $"Mỗi mốc đính kèm tối đa {MaxAttachments} tệp";

    public static string? CountError(int existing, int adding) => existing + adding > MaxAttachments ? TooMany : null;

    public static bool HasRoom(int existing) => existing < MaxAttachments;

    public static string FileKey(Guid projectId, Guid milestoneId, Guid ticketId, string fileName) =>
        $"projects/{projectId:N}/milestones/{milestoneId:N}/{ticketId:N}/{CommentFileRules.SafeKeyName(fileName)}";

    public static class Preview
    {
        public const string Image = "image", Pdf = "pdf", Docx = "docx", Html = "html", Text = "text", None = "none";
    }

    public const long MaxTextPreviewSize = 2L * 1024 * 1024;

    public const string TooLargeToPreview = "Tệp quá lớn để xem trước — tải về";
    public const string NoPreview = "Loại tệp này không xem trước được — tải về";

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

    public static string? ContentError(string kind, long size) => kind switch
    {
        Preview.Pdf or Preview.Docx => null,
        Preview.Html or Preview.Text => size > MaxTextPreviewSize ? TooLargeToPreview : null,
        _ => NoPreview,
    };
}
