using OfficeHub.Modules.Chat.Domain;

namespace OfficeHub.Modules.Chat.Features;

/// <summary>Type = Office | Room | Direct | Group. Title: "Toàn văn phòng" / tên phòng / tên người đối diện (Direct) / tên nhóm (Group).</summary>
/// <param name="MentionedUnread">Số tin chưa đọc có @nhắc tới tôi (TEST-70) — FE hiện "@", bot (list_chats) ưu tiên đọc.</param>
/// <param name="PeerIsBot">Direct với tài khoản bot (AI) — FE nhắc "tin nhắn được gửi tới trợ lý AI bên ngoài".</param>
/// <param name="AvatarUrl">Ảnh nhóm (chỉ Group, TEST-286): link presigned 60 phút; null = biểu tượng mặc định.</param>
/// <param name="OwnerId">Chủ nhóm (chỉ Group); null = nhóm không còn chủ (người cuối đã rời) hoặc loại khác.</param>
/// <param name="CanClear">Tôi được xoá lịch sử hội thoại (TEST-287): 1-1 → hai người; nhóm → chủ nhóm; kênh phòng / Toàn văn phòng → HR. Token AI luôn false.</param>
public sealed record ConversationDto(Guid Id, ConversationType Type, string Title, string? RoomId, Guid? PeerUserId,
    DateTimeOffset? LastMessageAt, string? LastPreview, int Unread, bool PeerIsBot = false, int MentionedUnread = 0,
    string? AvatarUrl = null, Guid? OwnerId = null, bool CanClear = false);

/// <summary>Thành viên nhóm (Group). IsCreator = người tạo nhóm (lịch sử); IsOwner = chủ nhóm hiện tại (TEST-286).</summary>
public sealed record GroupMemberDto(Guid UserId, string FullName, string? Code, bool IsCreator, bool IsOwner = false);

/// <summary>
/// Đổi ảnh / tên nhóm (<c>PATCH conversations/{id}</c>), rời nhóm (<c>DELETE members/me</c>) — TEST-286. Realtime phát <c>ConversationUpdated</c>
/// + từng tin hệ thống (<paramref name="Messages"/>, có thể rỗng) tới <paramref name="Recipients"/> (thành viên hiện tại của nhóm).
/// </summary>
public sealed record GroupChangeResultDto(ConversationDto Conversation, IReadOnlyList<MessageDto> Messages, IReadOnlyList<Guid> Recipients);

/// <param name="Title">Tên mới (null = giữ nguyên); trim, 1–100 ký tự.</param>
/// <param name="AvatarUploadId">Vé <c>POST /uploads</c> (JPEG / PNG / WebP ≤ 10 MB) của chính tôi cho nhóm này → ảnh nhóm mới.</param>
/// <param name="RemoveAvatar">Gỡ ảnh nhóm (không dùng cùng <paramref name="AvatarUploadId"/>).</param>
public sealed record UpdateGroupRequest(string? Title, Guid? AvatarUploadId, bool? RemoveAvatar);

/// <summary>Một loại emoji trên tin: ai đã thả (client tự xét "của tôi").</summary>
public sealed record ReactionDto(string Emoji, IReadOnlyList<Guid> UserIds);

/// <summary>Người được @nhắc trong tin (TEST-70): FE thay "@Code" bằng tên (tô nổi). Người đã nghỉ việc không còn trong danh sách → hiện chữ thường.</summary>
public sealed record MentionDto(Guid UserId, string Code, string Name);

/// <summary>Gợi ý khi gõ @ trong ô soạn tin: thành viên hội thoại đang làm việc (Office: mọi nhân viên).</summary>
public sealed record MentionCandidateDto(Guid UserId, string FullName, string Code, bool IsBot, string? AvatarUrl, string? DepartmentName = null, string? Title = null);

/// <param name="Title">Chức danh / chức vụ — dòng phụ phân biệt người trùng tên (TEST-71).</param>
public sealed record PersonDto(Guid UserId, string FullName, string Code, string? DepartmentName, string? Title = null, string? AvatarUrl = null, bool IsBot = false);

/// <summary>Url = link presigned (hạn <see cref="ChatRules.AttachmentUrlTtl"/>): ảnh xem trong trình duyệt, tệp khác tải về.</summary>
public sealed record AttachmentDto(Guid Id, string FileName, string ContentType, long Size, bool IsImage, string Url);

/// <summary>Tin đã thu hồi: Deleted = true, Text = null, Attachments rỗng (nội dung vẫn nằm trong DB nhưng không ai xem được).</summary>
public sealed record MessageDto(Guid Id, long Seq, Guid ConversationId, Guid SenderId, string SenderName, string? Text,
    DateTimeOffset CreatedAt, bool Deleted, IReadOnlyList<AttachmentDto> Attachments, string? ClientId, bool ByBot = false,
    DateTimeOffset? EditedAt = null, IReadOnlyList<ReactionDto>? Reactions = null, IReadOnlyList<MentionDto>? Mentions = null);

public sealed record MessagePageDto(IReadOnlyList<MessageDto> Items, bool HasMore);

/// <summary>
/// Một mục kho hội thoại (TEST-285): <c>media</c> / <c>files</c> → <paramref name="Attachment"/>; <c>links</c> → <paramref name="Url"/> + <paramref name="Host"/>.
/// Một tin nhiều tệp / link → nhiều mục cùng <paramref name="MessageId"/>.
/// </summary>
public sealed record LibraryItemDto(Guid MessageId, long Seq, Guid SenderId, string SenderName, DateTimeOffset CreatedAt,
    AttachmentDto? Attachment = null, string? Url = null, string? Host = null);

/// <param name="NextBefore">Truyền vào <c>before</c> để lấy trang cũ hơn (null khi hết).</param>
public sealed record LibraryPageDto(IReadOnlyList<LibraryItemDto> Items, bool HasMore, long? NextBefore);

/// <summary>
/// Kết quả gửi / sửa / thả cảm xúc (Realtime phát cho người nhận: gửi → <c>Message</c>, sửa / cảm xúc → <c>MessageUpdated</c>).
/// Recipients = null → mọi người (kênh Office); ngược lại danh sách tài khoản nhận (Direct: hai người; Room: thành viên). Realtime dùng để phát.</summary>
public sealed record SendResultDto(MessageDto Message, ConversationType ConversationType, string? RoomId, string? RoomName, IReadOnlyList<Guid>? Recipients);

public sealed record DeleteResultDto(Guid ConversationId, Guid MessageId, ConversationType ConversationType, string? RoomId, IReadOnlyList<Guid>? Recipients);

/// <param name="ForwardAttachmentIds">
/// Chuyển tiếp tệp ĐÃ CÓ (TEST-156) — id tệp đính kèm chat tôi xem được hoặc tệp bình luận việc trong dự án tôi xem được; server chép sang
/// khoá chat mới. Cho bot ở phiên chat / họp (không Bash để tải file lên). Tính chung giới hạn tệp mỗi tin với <paramref name="UploadIds"/>.
/// </param>
public sealed record SendRequest(string? Text, List<Guid>? UploadIds, string? ClientId, List<Guid>? ForwardAttachmentIds = null);

public sealed record EditRequest(string? Text);

public sealed record ReactRequest(string? Emoji);

public sealed record GroupRequest(string? Title, List<Guid>? UserIds);

public sealed record MembersRequest(List<Guid>? UserIds);

public sealed record DirectRequest(Guid UserId);

/// <summary>ConversationId = Guid, "office" hoặc "room:&lt;id phòng&gt;".</summary>
public sealed record UploadRequest(string? ConversationId, string? FileName, string? ContentType, long Size);

public sealed record UploadTicketDto(Guid Id, string Url, string ContentType, DateTimeOffset ExpiresAt);

public sealed record UnreadDto(int Count);

public sealed record UrlDto(string Url);

public sealed record JoinRoomRequest(Guid UserId);

/// <summary>
/// Xoá lịch sử (<c>DELETE conversations/{id}/messages</c>, TEST-287): mốc mới <paramref name="ClearedSeq"/> (tin <c>Seq ≤ mốc</c> không còn hiện với ai)
/// + tin hệ thống "X đã xoá lịch sử trò chuyện". Realtime phát <c>ConversationCleared</c> + tin hệ thống tới <paramref name="Recipients"/>
/// (null = mọi người — Toàn văn phòng).
/// </summary>
public sealed record ClearHistoryResultDto(Guid ConversationId, ConversationType ConversationType, string? RoomId, string? RoomName, long ClearedSeq,
    MessageDto Message, IReadOnlyList<Guid>? Recipients);
