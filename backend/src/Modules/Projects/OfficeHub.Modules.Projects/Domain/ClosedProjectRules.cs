namespace OfficeHub.Modules.Projects.Domain;

public static class ClosedProjectRules
{
    public const string Closed = "Dự án đã đóng";
    public const string MemberOnlyComment = "Dự án đã đóng — bạn chỉ bình luận được";
    public const string NoAgent = "Dự án đã đóng — trợ lý AI không sửa việc ở dự án đã đóng";

    public static bool CanWriteTasks(bool active, bool canManage, bool byToken) => active || (canManage && !byToken);

    public static string? TaskWriteError(bool active, bool canManage, bool byToken) =>
        CanWriteTasks(active, canManage, byToken) ? null : canManage ? NoAgent : MemberOnlyComment;

    public static bool CanAttachFiles(bool active, bool viaUploadLink) => active || !viaUploadLink;

    public static bool WakesBots(bool active) => active;
}
