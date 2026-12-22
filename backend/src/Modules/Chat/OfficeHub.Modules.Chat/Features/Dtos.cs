using OfficeHub.Modules.Chat.Domain;

namespace OfficeHub.Modules.Chat.Features;

public sealed record ConversationDto(Guid Id, ConversationType Type, string Title, string? RoomId, Guid? PeerUserId,
    DateTimeOffset? LastMessageAt, string? LastPreview, int Unread, bool PeerIsBot = false, int MentionedUnread = 0,
    string? AvatarUrl = null, Guid? OwnerId = null, bool CanClear = false);

public sealed record GroupMemberDto(Guid UserId, string FullName, string? Code, bool IsCreator, bool IsOwner = false);

public sealed record GroupChangeResultDto(ConversationDto Conversation, IReadOnlyList<MessageDto> Messages, IReadOnlyList<Guid> Recipients);

public sealed record UpdateGroupRequest(string? Title, Guid? AvatarUploadId, bool? RemoveAvatar);

public sealed record ReactionDto(string Emoji, IReadOnlyList<Guid> UserIds);

public sealed record MentionDto(Guid UserId, string Code, string Name);

public sealed record MentionCandidateDto(Guid UserId, string FullName, string Code, bool IsBot, string? AvatarUrl, string? DepartmentName = null, string? Title = null);

public sealed record PersonDto(Guid UserId, string FullName, string Code, string? DepartmentName, string? Title = null, string? AvatarUrl = null, bool IsBot = false);

public sealed record AttachmentDto(Guid Id, string FileName, string ContentType, long Size, bool IsImage, string Url);

public sealed record MessageDto(Guid Id, long Seq, Guid ConversationId, Guid SenderId, string SenderName, string? Text,
    DateTimeOffset CreatedAt, bool Deleted, IReadOnlyList<AttachmentDto> Attachments, string? ClientId, bool ByBot = false,
    DateTimeOffset? EditedAt = null, IReadOnlyList<ReactionDto>? Reactions = null, IReadOnlyList<MentionDto>? Mentions = null);

public sealed record MessagePageDto(IReadOnlyList<MessageDto> Items, bool HasMore);

public sealed record LibraryItemDto(Guid MessageId, long Seq, Guid SenderId, string SenderName, DateTimeOffset CreatedAt,
    AttachmentDto? Attachment = null, string? Url = null, string? Host = null);

public sealed record LibraryPageDto(IReadOnlyList<LibraryItemDto> Items, bool HasMore, long? NextBefore);

public sealed record SendResultDto(MessageDto Message, ConversationType ConversationType, string? RoomId, string? RoomName, IReadOnlyList<Guid>? Recipients);

public sealed record DeleteResultDto(Guid ConversationId, Guid MessageId, ConversationType ConversationType, string? RoomId, IReadOnlyList<Guid>? Recipients);

public sealed record SendRequest(string? Text, List<Guid>? UploadIds, string? ClientId, List<Guid>? ForwardAttachmentIds = null);

public sealed record EditRequest(string? Text);

public sealed record ReactRequest(string? Emoji);

public sealed record GroupRequest(string? Title, List<Guid>? UserIds);

public sealed record MembersRequest(List<Guid>? UserIds);

public sealed record DirectRequest(Guid UserId);

public sealed record UploadRequest(string? ConversationId, string? FileName, string? ContentType, long Size);

public sealed record UploadTicketDto(Guid Id, string Url, string ContentType, DateTimeOffset ExpiresAt);

public sealed record UnreadDto(int Count);

public sealed record UrlDto(string Url);

public sealed record JoinRoomRequest(Guid UserId);

public sealed record ClearHistoryResultDto(Guid ConversationId, ConversationType ConversationType, string? RoomId, string? RoomName, long ClearedSeq,
    MessageDto Message, IReadOnlyList<Guid>? Recipients);
