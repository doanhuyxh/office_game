using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Chat.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<ConversationType>))]
public enum ConversationType { Office, Room, Direct, Group }

public enum LibraryKind { Media, Files, Links }

public sealed class Conversation
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public ConversationType Type { get; set; }
    public string? RoomId { get; set; }
    public Guid? UserLowId { get; set; }
    public Guid? UserHighId { get; set; }
    public string? Title { get; set; }
    public Guid? CreatedBy { get; set; }
    public Guid? OwnerId { get; set; }
    public string? AvatarFileKey { get; set; }
    public DateTimeOffset? AvatarUpdatedAt { get; set; }
    public long? ClearedSeq { get; set; }
    public DateTimeOffset? ClearedAt { get; set; }
    public Guid? ClearedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long LastSeq { get; set; }
    public DateTimeOffset? LastMessageAt { get; set; }
    public string? LastPreview { get; set; }
}

public sealed class RoomMember
{
    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset JoinedAt { get; set; }
}

public sealed class Message
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Seq { get; set; }
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public required string SenderName { get; set; }
    public string? Text { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public string? ClientId { get; set; }
    public bool ByBot { get; set; }
    public List<Guid> MentionedUserIds { get; set; } = [];
    public List<MessageAttachment> Attachments { get; set; } = [];
    public List<MessageReaction> Reactions { get; set; } = [];
}

public sealed class MessageReaction
{
    public Guid MessageId { get; set; }
    public Guid UserId { get; set; }
    public required string Emoji { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class MessageAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MessageId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool IsImage { get; set; }
}

public sealed class ReadState
{
    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    public long LastReadSeq { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class UploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
