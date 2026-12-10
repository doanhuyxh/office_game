using Microsoft.AspNetCore.SignalR;
using OfficeHub.Realtime.Hubs;
using OfficeHub.Realtime.Simulation;

namespace OfficeHub.Realtime.Chat;

/// <summary>
/// Sau khi Api lưu tin / thu hồi tin: phát cho client chat (theo danh sách người nhận Api trả về) và cho HUD chat của văn phòng 3D
/// (Office → mọi người trong 3D; Room → chỉ người đang đứng trong phòng đó; Direct → không).
/// </summary>
public sealed class ChatFanout(IHubContext<ChatHub, IChatClient> chat, IHubContext<OfficeRoomHub, IOfficeClient> office, Presence presence, OfficeMap map)
{
    public async Task<ChatMessageDto> PublishMessageAsync(SendResultDto result)
    {
        var dto = ChatRouting.ToHubMessage(result);
        var groups = ChatRouting.Groups(result.Recipients, dto.SenderId);
        await (groups is null ? chat.Clients.Group(ChatRouting.AllGroup) : chat.Clients.Groups(groups)).Message(dto);

        if (ChatRouting.ToOfficeChat(dto) is { } line)
        {
            if (dto.ConversationType == "Office")
                await office.Clients.Group(OfficeRoomHub.OfficeGroup).Chat(line);
            else if (dto.RoomId is { } roomId)
            {
                var targets = presence.All.Where(o => map.WallRoomOf(o)?.Id == roomId).Select(o => o.ConnectionId).ToList();
                if (targets.Count > 0) await office.Clients.Clients(targets).Chat(line);
            }
        }
        return dto;
    }

    /// <summary>Sửa tin / đổi cảm xúc: chỉ báo client chat (HUD 3D không sửa tin cũ). Người thao tác luôn nhận (các tab khác của họ).</summary>
    public async Task<ChatMessageDto> PublishUpdatedAsync(SendResultDto result, string actorUserId)
    {
        var dto = ChatRouting.ToHubMessage(result);
        var groups = ChatRouting.Groups(result.Recipients, actorUserId);
        await (groups is null ? chat.Clients.Group(ChatRouting.AllGroup) : chat.Clients.Groups(groups)).MessageUpdated(dto);
        return dto;
    }

    /// <summary>
    /// Đổi nhóm / rời nhóm (TEST-286): tin hệ thống (<c>Message</c>) rồi <c>ConversationUpdated</c> tới thành viên hiện tại.
    /// <paramref name="actorUserId"/> khác null → các tab khác của người thao tác cũng nhận (đổi ảnh / tên); rời nhóm truyền null (người rời không còn trong nhóm).
    /// </summary>
    public async Task<ChatConversationDto> PublishGroupChangeAsync(GroupChangeResultDto result, string? actorUserId)
    {
        var conv = ChatRouting.ToHubConversation(result.Conversation);
        var recipients = result.Recipients ?? [];
        var groups = actorUserId is null
            ? recipients.Select(r => ChatRouting.UserGroup(r.ToString())).Distinct().ToList()
            : ChatRouting.Groups(recipients, actorUserId)!;
        if (groups.Count == 0) return conv;
        var clients = chat.Clients.Groups(groups);
        foreach (var m in ChatRouting.GroupMessages(result)) await clients.Message(m);
        await clients.ConversationUpdated(conv);
        return conv;
    }

    /// <summary>
    /// Xoá lịch sử (TEST-287): <c>ConversationCleared</c> rồi tin hệ thống tới thành viên (Office: mọi kết nối chat; người thao tác luôn nhận —
    /// các tab khác của họ). HUD chat 3D không đổi (không có lịch sử để gỡ).
    /// </summary>
    public async Task<long> PublishClearedAsync(ClearHistoryResultDto result, string actorUserId)
    {
        var groups = ChatRouting.Groups(result.Recipients, actorUserId);
        var clients = groups is null ? chat.Clients.Group(ChatRouting.AllGroup) : chat.Clients.Groups(groups);
        await clients.ConversationCleared(result.ConversationId.ToString(), result.ClearedSeq);
        await clients.Message(ChatRouting.ClearedMessage(result));
        return result.ClearedSeq;
    }

    /// <summary>Thu hồi tin: chỉ báo client chat (HUD 3D không có tin cũ để gỡ).</summary>
    public Task PublishDeletedAsync(DeleteResultDto result, string actorUserId)
    {
        var groups = ChatRouting.Groups(result.Recipients, actorUserId);
        return (groups is null ? chat.Clients.Group(ChatRouting.AllGroup) : chat.Clients.Groups(groups))
            .MessageDeleted(result.ConversationId.ToString(), result.MessageId.ToString());
    }
}
