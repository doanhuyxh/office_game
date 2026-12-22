namespace OfficeHub.Realtime.Chat;

public sealed record ApiAttachmentDto(Guid Id, string FileName, string ContentType, long Size, bool IsImage, string Url);
public sealed record ApiReactionDto(string Emoji, Guid[]? UserIds);
public sealed record ApiMentionDto(Guid UserId, string Code, string Name);
public sealed record ApiMessageDto(Guid Id, long Seq, Guid ConversationId, Guid SenderId, string SenderName, string? Text, string CreatedAt,
    bool Deleted, ApiAttachmentDto[]? Attachments, string? ClientId, bool ByBot = false, string? EditedAt = null, ApiReactionDto[]? Reactions = null,
    ApiMentionDto[]? Mentions = null);
public sealed record SendResultDto(ApiMessageDto Message, string ConversationType, string? RoomId, string? RoomName, Guid[]? Recipients);
public sealed record DeleteResultDto(Guid ConversationId, Guid MessageId, string ConversationType, string? RoomId, Guid[]? Recipients);

public sealed record ChatAttachmentDto(string Id, string FileName, string ContentType, long Size, bool IsImage, string Url);

public sealed record ChatReactionDto(string Emoji, string[] UserIds);

public sealed record ChatMentionDto(string UserId, string Code, string Name);

public sealed record ChatMessageDto(string Id, long Seq, string ConversationId, string ConversationType, string? RoomId, string? RoomName,
    string SenderId, string SenderName, string? Text, string CreatedAt, bool Deleted, ChatAttachmentDto[] Attachments, string? ClientId,
    bool ByBot = false, string? EditedAt = null, ChatReactionDto[]? Reactions = null, ChatMentionDto[]? Mentions = null);

public interface IChatClient
{
    Task Message(ChatMessageDto message);
    Task MessageDeleted(string conversationId, string messageId);
    Task MessageUpdated(ChatMessageDto message);
    Task ConversationUpdated(ChatConversationDto conversation);
    Task ConversationCleared(string conversationId, long clearedSeq);
    Task Kicked(string reason);
}

public sealed record ApiConversationDto(Guid Id, string Type, string Title, string? AvatarUrl = null, Guid? OwnerId = null);
public sealed record GroupChangeResultDto(ApiConversationDto Conversation, ApiMessageDto[]? Messages, Guid[]? Recipients);

public sealed record ChatConversationDto(string Id, string Type, string Title, string? AvatarUrl, string? OwnerId);

public sealed record ClearHistoryResultDto(Guid ConversationId, string ConversationType, string? RoomId, string? RoomName, long ClearedSeq,
    ApiMessageDto Message, Guid[]? Recipients);
