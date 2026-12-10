namespace OfficeHub.Modules.Chat.Domain;

/// <summary>
/// Quy tắc thuần của nhóm chat (TEST-286, chủ dự án chốt 2026-12-10): mọi thành viên đổi được ảnh + tên nhóm; nhóm có một chủ nhóm,
/// chủ rời thì chuyển quyền (người chủ chọn hoặc thành viên vào sớm nhất); chủ là người cuối → nhóm không còn chủ.
/// </summary>
public static class ChatGroupRules
{
    /// <summary>Ảnh nhóm: JPEG vuông cạnh 256 px (server cắt giữa + thu nhỏ).</summary>
    public const int GroupAvatarSide = 256;

    /// <summary>Ảnh nhóm chỉ nhận JPEG / PNG / WebP (không GIF động), ≤ <see cref="ChatRules.MaxImageSize"/>.</summary>
    public static bool IsAvatarType(string contentType) => ChatRules.IsScreenImage(contentType);

    /// <summary>Khoá S3 ảnh nhóm — mỗi lần đổi một khoá mới (link cũ trong cache trình duyệt không hiện nhầm ảnh mới).</summary>
    public static string AvatarKey(Guid conversationId, Guid fileId) => $"chat/avatars/{conversationId:N}/{fileId:N}.jpg";

    /// <summary>Lỗi tên nhóm (null = hợp lệ): trim, 1–<see cref="ChatRules.MaxGroupTitleLength"/> ký tự như khi tạo nhóm.</summary>
    public static string? TitleError(string? title) =>
        string.IsNullOrWhiteSpace(title) ? "Nhập tên nhóm"
        : title.Trim().Length > ChatRules.MaxGroupTitleLength ? $"Tên nhóm tối đa {ChatRules.MaxGroupTitleLength} ký tự"
        : null;

    /// <summary>
    /// Chủ nhóm ban đầu cho nhóm có sẵn trước TEST-286 (migration <c>ChatGroupOwnerAvatar</c> làm đúng quy tắc này bằng SQL):
    /// người tạo nếu còn là thành viên, không thì thành viên vào sớm nhất, nhóm rỗng → null.
    /// </summary>
    public static Guid? InitialOwner(Guid? createdBy, IEnumerable<(Guid UserId, DateTimeOffset JoinedAt)> members)
    {
        var list = members.ToList();
        if (createdBy is { } c && list.Any(m => m.UserId == c)) return c;
        return Earliest(list);
    }

    /// <summary>Thành viên vào sớm nhất (cùng lúc → UserId nhỏ hơn, để kết quả cố định); rỗng → null.</summary>
    public static Guid? Earliest(IEnumerable<(Guid UserId, DateTimeOffset JoinedAt)> members) =>
        members.OrderBy(m => m.JoinedAt).ThenBy(m => m.UserId).Select(m => (Guid?)m.UserId).FirstOrDefault();

    /// <summary>
    /// Chủ mới khi chủ rời. <paramref name="remaining"/> = thành viên còn lại (đã bỏ người rời). Nhóm rỗng → (null, null);
    /// <paramref name="requested"/> có mà không phải thành viên còn lại → lỗi; không gửi → thành viên vào sớm nhất (client cũ không bị chặn).
    /// </summary>
    public static (Guid? Owner, string? Error) NextOwner(IReadOnlyCollection<(Guid UserId, DateTimeOffset JoinedAt)> remaining, Guid? requested)
    {
        if (remaining.Count == 0) return (null, null);
        if (requested is { } r && r != Guid.Empty)
            return remaining.Any(m => m.UserId == r) ? (r, null) : (null, "Người nhận quyền chủ nhóm phải là thành viên còn lại của nhóm");
        return (Earliest(remaining), null);
    }

    // ---------------- Tin hệ thống trong nhóm ----------------

    public static string AvatarChangedText(string actor) => $"{actor} đã đổi ảnh nhóm";
    public static string AvatarRemovedText(string actor) => $"{actor} đã gỡ ảnh nhóm";
    public static string TitleChangedText(string actor, string title) => $"{actor} đã đổi tên nhóm thành \"{title}\"";
    public static string OwnerLeftText(string actor, string newOwner) => $"{actor} đã rời nhóm · {newOwner} là chủ nhóm mới";
}
