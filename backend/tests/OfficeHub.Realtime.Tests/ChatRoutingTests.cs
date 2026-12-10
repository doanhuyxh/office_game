using OfficeHub.Realtime.Chat;

namespace OfficeHub.Realtime.Tests;

/// <summary>Chọn người nhận tin chat và đổi tin sang dòng chat của văn phòng 3D.</summary>
public class ChatRoutingTests
{
    private static readonly Guid Alice = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid Bob = Guid.Parse("22222222-2222-2222-2222-222222222222");

    [Fact]
    public void Office_message_goes_to_everyone()
    {
        Assert.Null(ChatRouting.Groups(null, Alice.ToString()));
    }

    [Fact]
    public void Direct_message_goes_to_both_people_and_sender_is_always_included()
    {
        var groups = ChatRouting.Groups([Bob], Alice.ToString())!;
        Assert.Equal(2, groups.Count);
        Assert.Contains($"u:{Alice}", groups);
        Assert.Contains($"u:{Bob}", groups);
    }

    [Fact]
    public void Sender_is_added_even_when_missing_from_recipients_and_duplicates_are_dropped()
    {
        var groups = ChatRouting.Groups([Bob, Bob, Alice], Alice.ToString().ToUpperInvariant())!;
        Assert.Equal(2, groups.Count);
    }

    private static ChatMessageDto Msg(string type = "Office", string? text = "xin chào", bool deleted = false, params ChatAttachmentDto[] files) =>
        new("m1", 1, "c1", type, type == "Room" ? "meeting-large" : null, type == "Room" ? "Phòng họp lớn" : null,
            Alice.ToString(), "An", text, "2026-11-07T03:00:00Z", deleted, files, null);

    [Fact]
    public void Office_message_becomes_office_line()
    {
        var line = ChatRouting.ToOfficeChat(Msg())!;
        Assert.Equal("office", line.Channel);
        Assert.Equal(Alice.ToString(), line.Id);
        Assert.Equal("An", line.Name);
        Assert.Equal("xin chào", line.Text);
        Assert.Null(line.RoomId);
    }

    [Fact]
    public void Room_message_keeps_room_info()
    {
        var line = ChatRouting.ToOfficeChat(Msg("Room"))!;
        Assert.Equal("room", line.Channel);
        Assert.Equal("meeting-large", line.RoomId);
        Assert.Equal("Phòng họp lớn", line.RoomName);
    }

    [Fact]
    public void Direct_and_recalled_messages_never_reach_the_3d_hud()
    {
        Assert.Null(ChatRouting.ToOfficeChat(Msg("Direct")));
        Assert.Null(ChatRouting.ToOfficeChat(Msg(deleted: true)));
    }

    [Fact]
    public void Attachment_only_message_gets_placeholder_text()
    {
        var image = new ChatAttachmentDto("a1", "anh.png", "image/png", 10, true, "u");
        var file = new ChatAttachmentDto("a2", "bao-cao.pdf", "application/pdf", 10, false, "u");
        Assert.Equal("[Ảnh] anh.png, [Tệp] bao-cao.pdf", ChatRouting.ToOfficeChat(Msg(text: "  ", files: [image, file]))!.Text);
        Assert.Equal("xin chào", ChatRouting.ToOfficeChat(Msg(files: [image]))!.Text); // có chữ thì giữ chữ
        Assert.Null(ChatRouting.ToOfficeChat(Msg(text: null))); // không chữ, không tệp
    }

    [Fact]
    public void Hub_message_maps_api_result_and_normalizes_time()
    {
        var api = new ApiMessageDto(Guid.Parse("33333333-3333-3333-3333-333333333333"), 7, Guid.Parse("44444444-4444-4444-4444-444444444444"),
            Alice, "An", "hi", "2026-11-07T10:00:00+07:00", false,
            [new ApiAttachmentDto(Bob, "a.png", "image/png", 5, true, "https://s3/x")], "cid");
        var dto = ChatRouting.ToHubMessage(new SendResultDto(api, "Room", "kt", "Phòng Kế toán", [Bob]));
        Assert.Equal("2026-11-07T03:00:00Z", dto.CreatedAt);
        Assert.Equal("Room", dto.ConversationType);
        Assert.Equal("kt", dto.RoomId);
        Assert.Equal("cid", dto.ClientId);
        Assert.Equal(7, dto.Seq);
        Assert.Equal(Bob.ToString(), Assert.Single(dto.Attachments).Id);
    }

    [Fact]
    public void Hub_message_carries_edit_time_and_reactions()
    {
        var api = new ApiMessageDto(Guid.Parse("33333333-3333-3333-3333-333333333333"), 8, Guid.Parse("44444444-4444-4444-4444-444444444444"),
            Alice, "An", "đã sửa", "2026-11-07T10:00:00+07:00", false, [], null, false, "2026-11-07T11:00:00+07:00",
            [new ApiReactionDto("👍", [Alice, Bob])]);
        var dto = ChatRouting.ToHubMessage(new SendResultDto(api, "Group", null, null, [Alice, Bob]));
        Assert.Equal("2026-11-07T04:00:00Z", dto.EditedAt);
        var r = Assert.Single(dto.Reactions!);
        Assert.Equal("👍", r.Emoji);
        Assert.Equal([Alice.ToString(), Bob.ToString()], r.UserIds);
        Assert.Null(ChatRouting.ToOfficeChat(dto)); // nhóm không vào HUD 3D
    }

    [Fact]
    public void Mentions_flow_to_hub_message_and_office_line()
    {
        var api = new SendResultDto(new ApiMessageDto(Guid.NewGuid(), 5, Guid.NewGuid(), Alice, "An", "@NV018 đâu?", "2026-11-13T03:00:00Z", false, [], null,
            Mentions: [new ApiMentionDto(Bob, "NV018", "Dev Full-Stack")]), "Office", null, null, null);
        var dto = ChatRouting.ToHubMessage(api);
        var mention = Assert.Single(dto.Mentions!);
        Assert.Equal((Bob.ToString(), "NV018", "Dev Full-Stack"), (mention.UserId, mention.Code, mention.Name));
        Assert.Single(ChatRouting.ToOfficeChat(dto)!.Mentions!);
        Assert.Null(ChatRouting.ToOfficeChat(Msg())!.Mentions);
    }

    [Fact]
    public void Group_change_maps_conversation_and_system_messages_for_hub()
    {
        var conv = new ApiConversationDto(Guid.Parse("55555555-5555-5555-5555-555555555555"), "Group", "Dự án B", "https://s3/a.jpg", Bob);
        var sys = new ApiMessageDto(Guid.NewGuid(), 9, conv.Id, Guid.Empty, "OfficeHub", "An đã đổi tên nhóm thành \"Dự án B\"", "2026-12-10T03:00:00Z", false, [], null);
        var result = new GroupChangeResultDto(conv, [sys], [Alice, Bob]);

        var hubConv = ChatRouting.ToHubConversation(result.Conversation);
        Assert.Equal(("55555555-5555-5555-5555-555555555555", "Group", "Dự án B", "https://s3/a.jpg", Bob.ToString()),
            (hubConv.Id, hubConv.Type, hubConv.Title, hubConv.AvatarUrl, hubConv.OwnerId));

        var m = Assert.Single(ChatRouting.GroupMessages(result));
        Assert.Equal("Group", m.ConversationType);
        Assert.Equal(Guid.Empty.ToString(), m.SenderId);
        Assert.Equal(sys.Text, m.Text);
        Assert.Null(ChatRouting.ToOfficeChat(m)); // tin hệ thống của nhóm không vào HUD 3D
    }

    [Fact]
    public void Group_without_owner_or_messages_maps_to_nulls()
    {
        var result = new GroupChangeResultDto(new ApiConversationDto(Guid.NewGuid(), "Group", "Nhóm"), null, null);
        var hubConv = ChatRouting.ToHubConversation(result.Conversation);
        Assert.Null(hubConv.OwnerId);
        Assert.Null(hubConv.AvatarUrl);
        Assert.Empty(ChatRouting.GroupMessages(result));
    }

    [Fact]
    public void Clear_history_maps_system_message_for_hub_recipients()
    {
        var convId = Guid.Parse("66666666-6666-6666-6666-666666666666");
        var sys = new ApiMessageDto(Guid.NewGuid(), 42, convId, Guid.Empty, "OfficeHub", "An đã xoá lịch sử trò chuyện", "2026-12-10T03:00:00Z", false, [], null);
        var result = new ClearHistoryResultDto(convId, "Room", "meeting-1", "Phòng họp 1", 41, sys, [Alice, Bob]);

        var m = ChatRouting.ClearedMessage(result);
        Assert.Equal((convId.ToString(), "Room", "meeting-1", "Phòng họp 1", 42L), (m.ConversationId, m.ConversationType, m.RoomId, m.RoomName, m.Seq));
        Assert.True(m.Seq > result.ClearedSeq); // tin hệ thống nằm sau mốc → client không bỏ nó khi cắt cache
        Assert.Equal(Guid.Empty.ToString(), m.SenderId);
        // Office: người nhận null → mọi kết nối chat; người thao tác luôn có trong danh sách (các tab khác của họ)
        Assert.Null(ChatRouting.Groups(null, Alice.ToString()));
        Assert.Contains(ChatRouting.UserGroup(convId.ToString()), ChatRouting.Groups([Alice, Bob], convId.ToString())!);
    }
}
