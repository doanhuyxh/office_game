using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Realtime.Hubs;

namespace OfficeHub.Realtime.Chat;

public static class ChatRouting
{
    public const string AllGroup = "all";

    public static string UserGroup(string userId) => "u:" + (Guid.TryParse(userId, out var g) ? g.ToString() : userId);

    public static IReadOnlyList<string>? Groups(IReadOnlyCollection<Guid>? recipients, string senderId)
    {
        if (recipients is null) return null;
        var set = new HashSet<string>(StringComparer.Ordinal) { UserGroup(senderId) };
        foreach (var r in recipients) set.Add(UserGroup(r.ToString()));
        return set.ToList();
    }

    public static ChatMessageDto ToHubMessage(SendResultDto r)
    {
        var m = r.Message;
        return new ChatMessageDto(m.Id.ToString(), m.Seq, m.ConversationId.ToString(), r.ConversationType, r.RoomId, r.RoomName,
            m.SenderId.ToString(), m.SenderName, m.Text, Iso(m.CreatedAt), m.Deleted,
            (m.Attachments ?? []).Select(a => new ChatAttachmentDto(a.Id.ToString(), a.FileName, a.ContentType, a.Size, a.IsImage, a.Url)).ToArray(),
            m.ClientId, m.ByBot, m.EditedAt is null ? null : Iso(m.EditedAt),
            (m.Reactions ?? []).Select(x => new ChatReactionDto(x.Emoji, (x.UserIds ?? []).Select(u => u.ToString()).ToArray())).ToArray(),
            (m.Mentions ?? []).Select(x => new ChatMentionDto(x.UserId.ToString(), x.Code, x.Name)).ToArray());
    }

    public static ChatConversationDto ToHubConversation(ApiConversationDto c) =>
        new(c.Id.ToString(), c.Type, c.Title, c.AvatarUrl, c.OwnerId?.ToString());

    public static IReadOnlyList<ChatMessageDto> GroupMessages(GroupChangeResultDto r) =>
        (r.Messages ?? []).Select(m => ToHubMessage(new SendResultDto(m, r.Conversation.Type, null, null, r.Recipients ?? []))).ToList();

    public static ChatMessageDto ClearedMessage(ClearHistoryResultDto r) =>
        ToHubMessage(new SendResultDto(r.Message, r.ConversationType, r.RoomId, r.RoomName, r.Recipients));

    public static ChatDto? ToOfficeChat(ChatMessageDto m)
    {
        if (m.Deleted) return null;
        var room = m.ConversationType == "Room";
        if (!room && m.ConversationType != "Office") return null;
        var text = OfficeText(m);
        if (text.Length == 0) return null;
        return new ChatDto(m.SenderId, m.SenderName, text, m.CreatedAt, room ? "room" : "office", room ? m.RoomId : null, room ? m.RoomName : null,
            m.Mentions is { Length: > 0 } ms ? ms : null);
    }

    public static string OfficeText(ChatMessageDto m) =>
        !string.IsNullOrWhiteSpace(m.Text) ? m.Text
        : string.Join(", ", m.Attachments.Select(a => (a.IsImage ? "[Ảnh] " : "[Tệp] ") + a.FileName));

    private static string Iso(string s) => Instants.TryParse(s, out var t) ? Instants.Format(t) : s;
}
