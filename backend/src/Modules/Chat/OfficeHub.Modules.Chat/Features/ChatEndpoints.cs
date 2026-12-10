using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Imaging;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.BuildingBlocks.Text;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Infrastructure;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Meetings.Contracts;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Projects.Contracts;

namespace OfficeHub.Modules.Chat.Features;

/// <summary>
/// Chat: danh sách hội thoại, lịch sử (con trỏ Seq), gửi / thu hồi tin, đã đọc, chọn người nhắn 1-1, tải tệp đính kèm.
/// Mọi endpoint đòi đăng nhập; người ngoài hội thoại (Direct / Room) nhận 404 — không ai (kể cả admin, HR) có đường đọc tin 1-1 của người khác.
/// Tin được gửi qua hub Realtime (<c>ChatHub</c>) gọi lại các endpoint này bằng cookie của người dùng rồi phát đi.
/// </summary>
public static class ChatEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/conversations", ListConversationsAsync);
        g.MapGet("/unread-count", UnreadCountAsync);
        g.MapGet("/people", PeopleAsync);
        g.MapPost("/conversations/direct", CreateDirectAsync);
        g.MapGet("/conversations/{id}/messages", ListMessagesAsync);
        g.MapPost("/conversations/{id}/messages", SendAsync);
        g.MapPost("/conversations/{id}/read", ReadAsync);
        g.MapDelete("/messages/{id:guid}", DeleteAsync);
        g.MapPatch("/messages/{id:guid}", EditAsync);
        g.MapPost("/messages/{id:guid}/reactions", ReactAsync);
        g.MapGet("/conversations/{id}/search", SearchAsync);
        g.MapPost("/conversations/group", CreateGroupAsync);
        g.MapGet("/conversations/{id}/members", MembersAsync);
        g.MapGet("/conversations/{id}/mention-candidates", MentionCandidatesAsync);
        g.MapPost("/conversations/{id}/members", AddMembersAsync);
        g.MapDelete("/conversations/{id}/members/me", LeaveGroupAsync);
        g.MapPost("/uploads", CreateUploadAsync);
        g.MapGet("/uploads/{id:guid}/screen", UploadScreenAsync);
        g.MapDelete("/uploads/{id:guid}", DeleteUploadAsync);
        g.MapGet("/attachments/{id:guid}/url", AttachmentUrlAsync);
        g.MapGet("/attachments/{id:guid}", AttachmentInfoAsync);
        g.MapGet("/attachments/{id:guid}/preview", AttachmentPreviewAsync);
    }

    private static Guid Me(ClaimsPrincipal user) => user.GetUserId() ?? throw new InvalidOperationException("Thiếu tài khoản");

    private static ProblemHttpResult Unknown() => Problems.NotFound("hội thoại");

    // ---------------- Hội thoại ----------------

    private static async Task<Results<Ok<List<ConversationDto>>, ProblemHttpResult>> ListConversationsAsync(ClaimsPrincipal user, ChatDbContext db, ChatStore store,
        IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        await store.EnsureOfficeReadAsync(me, ct);
        var convs = (await store.VisibleAsync(me, ct)).Where(c => !user.IsAccessToken() || ChatRules.BotCanUse(c.Type)).ToList();
        var unread = await store.UnreadAsync(me, convs.Select(c => c.Id).ToList(), ct);
        var mentioned = await store.UnreadMentionsAsync(me, unread.Keys.ToList(), ct);
        var peerIds = convs.Where(c => c.Type == ConversationType.Direct).Select(c => PeerOf(c, me)).Distinct().ToList();
        var peers = peerIds.Count > 0 ? await accounts.GetManyAsync(peerIds, ct) : new Dictionary<Guid, AccountInfo>();

        var ordered = convs
            .OrderBy(c => c.Type == ConversationType.Office ? 0 : 1)
            .ThenByDescending(c => c.LastMessageAt ?? DateTimeOffset.MinValue)
            .ThenBy(c => c.CreatedAt)
            .ToList();
        var list = new List<ConversationDto>(ordered.Count);
        foreach (var c in ordered)
            list.Add(await ToDtoAsync(c, me, store, peers, unread.GetValueOrDefault(c.Id), user) with { MentionedUnread = mentioned.GetValueOrDefault(c.Id) });
        return TypedResults.Ok(list);
    }

    private static Guid PeerOf(Conversation c, Guid me) => c.UserLowId == me ? c.UserHighId!.Value : c.UserLowId!.Value;

    /// <summary>
    /// DTO hội thoại theo góc nhìn của <paramref name="me"/> (1-1: tên người kia); nhóm có ảnh → link presigned + chủ nhóm (TEST-286);
    /// <c>CanClear</c> (TEST-287) theo <see cref="ChatHistoryRules.CanClear"/> — chỉ khi biết <paramref name="user"/> và không phải token AI.
    /// </summary>
    internal static async Task<ConversationDto> ToDtoAsync(Conversation c, Guid me, ChatStore store, IReadOnlyDictionary<Guid, AccountInfo> peers, int unread,
        ClaimsPrincipal? user = null)
    {
        Guid? peer = c.Type == ConversationType.Direct ? PeerOf(c, me) : null;
        var title = c.Type switch
        {
            ConversationType.Office => "Toàn văn phòng",
            ConversationType.Room => store.RoomNameOf(c) ?? c.RoomId ?? "Phòng",
            ConversationType.Group => c.Title ?? "Nhóm",
            _ => peers.TryGetValue(peer!.Value, out var p) ? (string.IsNullOrWhiteSpace(p.FullName) ? p.UserName : p.FullName) : "Người dùng",
        };
        var peerIsBot = peer is { } pid && peers.TryGetValue(pid, out var pa) && pa.IsBot;
        return new ConversationDto(c.Id, c.Type, title, c.RoomId, peer, c.LastMessageAt, c.LastPreview, unread, peerIsBot,
            AvatarUrl: await store.GroupAvatarUrlAsync(c), OwnerId: c.Type == ConversationType.Group ? c.OwnerId : null,
            CanClear: user is not null && !user.IsAccessToken() && ChatHistoryRules.CanClear(c.Type, me, c.OwnerId, user.IsHr()));
    }

    /// <summary>
    /// Token AI: chỉ tài khoản bot (cờ HR đặt) được chat — tin 1-1 của người thật không đi ra nhà cung cấp AI. Null = cho phép.
    /// Danh sách route token được gọi nằm ở AccessTokenAuth (không có tạo 1-1, thu hồi, tìm người; tải tệp lên có từ TEST-152).
    /// </summary>
    private static async Task<ProblemHttpResult?> AiGuardAsync(ClaimsPrincipal user, IAccountService accounts, CancellationToken ct)
    {
        if (!user.IsAccessToken()) return null;
        var acc = await accounts.GetAsync(Me(user), ct);
        return acc?.IsBot == true ? null : TypedResults.Problem(ChatRules.AiNotBotMessage, statusCode: StatusCodes.Status403Forbidden);
    }

    /// <summary>Người gửi là bot: token AI hoặc tài khoản gắn cờ bot đăng nhập web.</summary>
    private static async Task<bool> SenderIsBotAsync(ClaimsPrincipal user, Guid me, IAccountService accounts, CancellationToken ct) =>
        user.IsAccessToken() || (await accounts.GetAsync(me, ct))?.IsBot == true;

    /// <summary>Bot không thấy kênh phòng (như không tồn tại).</summary>
    private static bool HiddenForAi(ClaimsPrincipal user, Conversation conv) => user.IsAccessToken() && !ChatRules.BotCanUse(conv.Type);

    private static async Task<Results<Ok<UnreadDto>, ProblemHttpResult>> UnreadCountAsync(ClaimsPrincipal user, ChatStore store,
        IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        await store.EnsureOfficeReadAsync(me, ct);
        var ids = (await store.VisibleAsync(me, ct)).Where(c => !HiddenForAi(user, c)).Select(c => c.Id).ToList();
        return TypedResults.Ok(new UnreadDto((await store.UnreadAsync(me, ids, ct)).Values.Sum()));
    }

    /// <summary>Tìm đồng nghiệp (gợi ý @nhắc, chọn người): tìm chung ở Organization (TEST-71) — bỏ dấu, tách từ, xếp hạng, tối đa <see cref="ChatRules.MaxPeople"/>; trừ chính mình.
    /// Chỉ trả tên, mã, phòng ban, chức danh, ảnh, cờ bot.</summary>
    private static async Task<Ok<List<PersonDto>>> PeopleAsync(string? search, ClaimsPrincipal user, IEmployeeDirectory dir, IAccountService accounts, CancellationToken ct)
    {
        var me = Me(user);
        var found = (await dir.SearchActiveAsync(search, ChatRules.MaxPeople + 1, ct)).Where(m => m.Employee.UserId != me).Take(ChatRules.MaxPeople).ToList();
        var accs = found.Count > 0 ? await accounts.GetManyAsync(found.Select(m => m.Employee.UserId!.Value).ToList(), ct) : new Dictionary<Guid, AccountInfo>();
        var people = found.Select(m => new PersonDto(m.Employee.UserId!.Value, m.Employee.FullName, m.Employee.Code, m.Employee.DepartmentName, m.Title,
            m.Employee.AvatarUrl, accs.TryGetValue(m.Employee.UserId!.Value, out var a) && a.IsBot)).ToList();
        return TypedResults.Ok(people);
    }

    private static async Task<Results<Ok<ConversationDto>, ProblemHttpResult, ValidationProblem>> CreateDirectAsync(DirectRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IAccountService accounts, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        if (req.UserId == Guid.Empty || req.UserId == me)
            return new Validation().Add("userId", "Chọn một đồng nghiệp khác để nhắn tin").Problem();
        var peer = await accounts.GetAsync(req.UserId, ct);
        if (peer is null || !peer.IsActive) return Problems.NotFound("người dùng");

        var (low, high) = ChatRules.DirectPair(me, req.UserId);
        var conv = await db.Conversations.FirstOrDefaultAsync(c => c.UserLowId == low && c.UserHighId == high, ct);
        if (conv is null)
        {
            conv = new Conversation { Type = ConversationType.Direct, UserLowId = low, UserHighId = high, CreatedAt = clock.GetUtcNow() };
            db.Conversations.Add(conv);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException) // hai bên cùng mở lần đầu: bản của bên kia thắng
            {
                db.ChangeTracker.Clear();
                conv = await db.Conversations.FirstAsync(c => c.UserLowId == low && c.UserHighId == high, ct);
            }
        }
        var unread = await store.UnreadAsync(me, [conv.Id], ct);
        return TypedResults.Ok(await ToDtoAsync(conv, me, store, new Dictionary<Guid, AccountInfo> { [req.UserId] = peer }, unread.GetValueOrDefault(conv.Id), user));
    }

    // ---------------- Tin nhắn ----------------

    private static async Task<Results<Ok<MessagePageDto>, ProblemHttpResult>> ListMessagesAsync(string id, long? before, int? take,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();

        var n = Math.Clamp(take ?? 50, 1, 100);
        var q = store.MessagesWithDetails().AsNoTracking().Where(m => m.ConversationId == conv.Id);
        if (before is > 0) q = q.Where(m => m.Seq < before);
        var rows = await q.OrderByDescending(m => m.Seq).Take(n + 1).ToListAsync(ct);
        var hasMore = rows.Count > n;
        var items = new List<MessageDto>();
        foreach (var m in rows.Take(n).Reverse()) items.Add(await store.ToDtoAsync(m));
        return TypedResults.Ok(new MessagePageDto(items, hasMore));
    }

    private static async Task<Results<Ok<SendResultDto>, ProblemHttpResult, ValidationProblem>> SendAsync(string id, SendRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, ChatThrottle throttle, IFileStorage files, IPushSender push, IAccountService accounts,
        IWebhookPublisher webhooks, ITelegramWakeup telegram, IAgentMeetingTurns meetings, ICommentFileLookup commentFiles, TimeProvider clock, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();
        var byBot = user.IsAccessToken();

        var clientId = string.IsNullOrWhiteSpace(req.ClientId) ? null : req.ClientId.Trim();
        if (clientId is { Length: > 64 }) clientId = clientId[..64];

        // Gửi lại cùng ClientId (mạng chập chờn) → trả tin cũ, không tạo bản sao
        if (clientId is not null)
        {
            // Không lọc mốc xoá lịch sử: ClientId là khoá duy nhất — gửi lại tin đã bị xoá không được tạo bản sao (lỗi unique)
            var dup = await db.Messages.Include(m => m.Attachments).Include(m => m.Reactions).AsSplitQuery().AsNoTracking()
                .FirstOrDefaultAsync(m => m.ConversationId == conv.Id && m.SenderId == me && m.ClientId == clientId, ct);
            if (dup is not null) return TypedResults.Ok(await ResultAsync(conv, dup, store, ct));
        }

        var text = ChatRules.NormalizeText(req.Text);
        var uploadIds = (req.UploadIds ?? []).Where(u => u != Guid.Empty).Distinct().ToList();
        var forwardIds = (req.ForwardAttachmentIds ?? []).Where(u => u != Guid.Empty).Distinct().ToList();
        var val = new Validation();
        foreach (var (field, message) in ChatRules.ValidateMessage(text, uploadIds.Count + forwardIds.Count)) val.Add(field, message);
        if (val.Failed) return val.Problem();
        if (byBot)
        {
            var since = clock.GetUtcNow() - ChatRules.BotQuotaWindow;
            var sent = await db.Messages.CountAsync(m => m.SenderId == me && m.ByBot && m.CreatedAt > since, ct);
            if (!ChatRules.BotQuotaLeft(sent))
                return TypedResults.Problem($"Bot đã gửi {ChatRules.BotMessagesPerHour} tin trong 1 giờ qua — đợi rồi gửi tiếp",
                    statusCode: StatusCodes.Status429TooManyRequests);
            // Chuyển tiếp = thêm tệp mới vào chat → tính chung hạn mức tệp / giờ của bot như tải lên (TEST-156)
            if (forwardIds.Count > 0)
            {
                var used = await db.UploadTickets.CountAsync(t => t.UserId == me && t.CreatedAt > since, ct)
                    + await db.Attachments.CountAsync(a => db.Messages.Any(m => m.Id == a.MessageId && m.SenderId == me && m.ByBot && m.CreatedAt > since), ct);
                if (!ChatRules.BotUploadQuotaLeft(used + forwardIds.Count - 1))
                    return TypedResults.Problem($"Bot đã tải {ChatRules.BotUploadsPerHour} tệp trong 1 giờ qua — đợi rồi gửi tiếp",
                        statusCode: StatusCodes.Status429TooManyRequests);
            }
        }
        // Họp agent (TEST-75): kênh phòng đang họp → bot dự họp chỉ nói khi giữ lượt, bot khác không nhắn vào; người thật nhắn tự do
        var gate = conv.Type == ConversationType.Room && conv.RoomId is { } meetingRoom ? await meetings.GateAsync(meetingRoom, me, ct) : null;
        if (gate is { IsAttendee: true, Denied: { } notYourTurn }) return Problems.Conflict(notYourTurn);
        if (gate is { IsAttendee: false } && await SenderIsBotAsync(user, me, accounts, ct)) return Problems.Conflict(AgentMeetingTurnsText.NotAttendee);
        if (!throttle.TryAcquire(me)) return TypedResults.Problem("Gửi chậm lại một chút", statusCode: StatusCodes.Status429TooManyRequests);

        var tickets = uploadIds.Count == 0 ? [] : await db.UploadTickets.Where(t => uploadIds.Contains(t.Id) && t.UserId == me && t.ConversationId == conv.Id).ToListAsync(ct);
        if (tickets.Count != uploadIds.Count)
            return new Validation().Add("uploadIds", "Tệp đính kèm không hợp lệ hoặc đã hết hạn — tải lại tệp").Problem();
        var forwards = new List<ForwardFile>();
        foreach (var fid in forwardIds)
        {
            var src = await VisibleAttachmentAsync(fid, user, db, store, ct) is { } ca ? new ForwardFile(ca.FileKey, ca.FileName, ca.ContentType)
                : await commentFiles.FindVisibleAsync(fid, user, ct) is { } cf ? new ForwardFile(cf.FileKey, cf.FileName, cf.ContentType)
                : null;
            if (src is null)
                return new Validation().Add("forwardAttachmentIds", $"Tệp {fid} không tồn tại hoặc bạn không xem được — lấy id từ attachments của tin nhắn / bình luận việc").Problem();
            forwards.Add(src);
        }

        var now = clock.GetUtcNow();
        var msg = new Message
        {
            ConversationId = conv.Id, SenderId = me, CreatedAt = now, Text = text, ClientId = clientId, ByBot = byBot,
            SenderName = user.FindFirstValue(ClaimNames.FullName) ?? user.Identity?.Name ?? "?",
            MentionedUserIds = await MentionsOfAsync(text, conv, me, store, ct),
        };
        foreach (var t in tickets)
        {
            // TEST-13: chép key tạm → key chính + kiểm chữ ký đầu file trên bản đã chép
            var check = await files.PromoteUploadAsync(t.FileKey, t.FileName, ct);
            if (check.Error is { } bad) return new Validation().Add("uploadIds", $"Tệp \"{t.FileName}\": {bad}").Problem();
            var size = check.Size;
            if (size is null) return Problems.Conflict($"Tệp \"{t.FileName}\" chưa tải lên xong — thử lại");
            if (size.Value <= 0 || size.Value > ChatRules.MaxSizeOf(t.ContentType))
            {
                await files.DeleteAsync(t.FileKey, ct);
                return new Validation().Add("uploadIds", $"Tệp \"{t.FileName}\" vượt giới hạn dung lượng").Problem();
            }
            msg.Attachments.Add(new MessageAttachment
            {
                MessageId = msg.Id, FileKey = t.FileKey, FileName = t.FileName, ContentType = t.ContentType, Size = size.Value,
                IsImage = ChatRules.IsImage(t.ContentType),
            });
        }
        // Chuyển tiếp (TEST-156): chép sang khoá chat mới — bản trong tin không phụ thuộc vòng đời bản gốc (xoá bình luận / việc xoá file gốc)
        var copied = new List<string>();
        foreach (var f in forwards)
        {
            var att = new MessageAttachment
            {
                MessageId = msg.Id, FileKey = "", FileName = f.FileName, ContentType = f.ContentType, IsImage = ChatRules.IsImage(f.ContentType),
            };
            att.FileKey = ChatRules.FileKey(now, att.Id, f.FileName);
            var size = await files.CopyAsync(f.FileKey, att.FileKey, f.FileName, ct);
            if (size is not > 0)
            {
                foreach (var key in copied) await files.DeleteAsync(key, ct);
                return Problems.Conflict($"Tệp \"{f.FileName}\" không còn trên kho — không chuyển tiếp được");
            }
            att.Size = size.Value;
            msg.Attachments.Add(att);
            copied.Add(att.FileKey);
        }
        db.Messages.Add(msg);
        db.UploadTickets.RemoveRange(tickets);
        await db.SaveChangesAsync(ct);

        var preview = ChatRules.Preview(text, msg.Attachments.Select(a => (a.FileName, a.IsImage)).ToList());
        await db.Conversations.Where(c => c.Id == conv.Id && c.LastSeq < msg.Seq).ExecuteUpdateAsync(s => s
            .SetProperty(c => c.LastSeq, msg.Seq).SetProperty(c => c.LastMessageAt, now).SetProperty(c => c.LastPreview, preview), ct);
        await store.MarkReadAsync(conv.Id, me, msg.Seq, ct);

        var recipients = await store.RecipientsAsync(conv, ct);
        // recipients == null ↔ kênh Office (toàn công ty) — không push, quá ồn; Direct/Room/Group thì push cho người nhận (trừ người gửi).
        // Người được @nhắc nhận push riêng "… nhắc bạn" (kể cả ở Office) ở MentionNotifyAsync — không push hai lần.
        if (recipients is not null)
            await push.PushAsync(recipients.Where(r => r != me && !msg.MentionedUserIds.Contains(r)), msg.SenderName, preview, NotificationTarget.ChatConversation(conv.Id, msg.Id), ct);
        // Đổi lượt sau khi lưu; bot vừa nhận lượt đã được đánh thức bằng meeting_turn → bỏ chat_mention trùng
        var woken = gate is null ? [] : await meetings.OnMessageAsync(conv.RoomId!, conv.Id, me, msg.MentionedUserIds, ct);
        await MentionNotifyAsync(user, conv, msg, msg.MentionedUserIds, preview, store, push, accounts, webhooks, telegram, ct, woken);
        // Tin 1-1 → webhook cá nhân của người nhận (đánh thức agent; người không đặt webhook bỏ qua). Office / kênh phòng: không (quá ồn).
        var chatTarget = NotificationTarget.ChatConversation(conv.Id, msg.Id);
        if (conv.Type == ConversationType.Direct && recipients is not null)
            await webhooks.PublishAsync(recipients.Where(r => r != me).ToList(), WebhookEvents.ChatMessage, new
            {
                conversationId = conv.Id, messageId = msg.Id, seq = msg.Seq, senderId = me, senderName = msg.SenderName, byBot = msg.ByBot,
                text = msg.Text, files = msg.Attachments.Select(a => a.FileName).ToList(), createdAt = msg.CreatedAt,
                target = new { type = chatTarget.Type, id = chatTarget.Id, @params = chatTarget.Params },
            }, ct);

        return TypedResults.Ok(new SendResultDto(await store.ToDtoAsync(msg), conv.Type, conv.RoomId, store.RoomNameOf(conv), recipients));
    }

    /// <summary>Tệp nguồn để chuyển tiếp (chat hoặc bình luận việc) — chỉ khoá S3 + tên + loại.</summary>
    private sealed record ForwardFile(string FileKey, string FileName, string ContentType);

    private static async Task<SendResultDto> ResultAsync(Conversation conv, Message msg, ChatStore store, CancellationToken ct) =>
        new(await store.ToDtoAsync(msg), conv.Type, conv.RoomId, store.RoomNameOf(conv), await store.RecipientsAsync(conv, ct));

    /// <summary>Thu hồi = xoá mềm: ẩn nội dung với mọi người, vẫn giữ trong DB / S3. Chỉ người gửi; thu hồi lại tin đã thu hồi là no-op.</summary>
    private static async Task<Results<Ok<DeleteResultDto>, ProblemHttpResult>> DeleteAsync(Guid id, ClaimsPrincipal user, ChatDbContext db,
        ChatStore store, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        var msg = await store.Visible().FirstOrDefaultAsync(m => m.Id == id && m.SenderId == me, ct);
        if (msg is null) return Problems.NotFound("tin nhắn");
        var conv = await db.Conversations.FirstAsync(c => c.Id == msg.ConversationId, ct);
        if (!await store.CanAccessAsync(conv, me, ct)) return Problems.NotFound("tin nhắn");

        if (msg.DeletedAt is null)
        {
            msg.DeletedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
            if (conv.LastSeq == msg.Seq)
                await db.Conversations.Where(c => c.Id == conv.Id && c.LastSeq == msg.Seq).ExecuteUpdateAsync(s => s.SetProperty(c => c.LastPreview, ChatRules.DeletedPreview), ct);
        }
        return TypedResults.Ok(new DeleteResultDto(conv.Id, msg.Id, conv.Type, conv.RoomId, await store.RecipientsAsync(conv, ct)));
    }

    /// <summary>Sửa nội dung tin của chính mình trong 24 giờ (tệp đính kèm giữ nguyên). Tin không có tệp thì phải còn chữ.</summary>
    private static async Task<Results<Ok<SendResultDto>, ProblemHttpResult, ValidationProblem>> EditAsync(Guid id, EditRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IPushSender push, IAccountService accounts, IWebhookPublisher webhooks,
        ITelegramWakeup telegram, IAgentMeetingTurns meetings, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        var msg = await store.MessagesWithDetails().FirstOrDefaultAsync(m => m.Id == id && m.SenderId == me, ct);
        if (msg is null || msg.DeletedAt is not null) return Problems.NotFound("tin nhắn");
        var conv = await db.Conversations.FirstAsync(c => c.Id == msg.ConversationId, ct);
        if (!await store.CanAccessAsync(conv, me, ct)) return Problems.NotFound("tin nhắn");
        // Họp agent (TEST-75): sửa tin không qua lượt nói (đổi @nhắc) → bot không sửa tin trong kênh phòng đang họp
        if (conv.Type == ConversationType.Room && conv.RoomId is { } meetingRoom && await meetings.GateAsync(meetingRoom, me, ct) is not null
            && await SenderIsBotAsync(user, me, accounts, ct))
            return Problems.Conflict(AgentMeetingTurnsText.EditBlocked);

        var now = clock.GetUtcNow();
        if (!ChatRules.CanEdit(msg.CreatedAt, now)) return Problems.Conflict(ChatRules.EditExpiredMessage);
        var text = ChatRules.NormalizeText(req.Text);
        var val = new Validation();
        foreach (var (field, message) in ChatRules.ValidateMessage(text, msg.Attachments.Count)) val.Add(field, message);
        if (val.Failed) return val.Problem();

        if (text != msg.Text)
        {
            // Sửa tin → tính lại @nhắc; chỉ người MỚI được nhắc mới nhận push / đánh thức (người cũ đã nhận lúc gửi)
            var oldMentions = msg.MentionedUserIds;
            msg.Text = text;
            msg.EditedAt = now;
            msg.MentionedUserIds = await MentionsOfAsync(text, conv, me, store, ct);
            await db.SaveChangesAsync(ct);
            var preview = ChatRules.Preview(text, msg.Attachments.Select(a => (a.FileName, a.IsImage)).ToList());
            if (conv.LastSeq == msg.Seq)
                await db.Conversations.Where(c => c.Id == conv.Id && c.LastSeq == msg.Seq).ExecuteUpdateAsync(s => s.SetProperty(c => c.LastPreview, preview), ct);
            var fresh = msg.MentionedUserIds.Where(u => !oldMentions.Contains(u)).ToList();
            await MentionNotifyAsync(user, conv, msg, fresh, preview, store, push, accounts, webhooks, telegram, ct);
        }
        return TypedResults.Ok(await ResultAsync(conv, msg, store, ct));
    }

    /// <summary>Thả / gỡ cảm xúc (emoji tự do): người đã thả emoji này rồi → gỡ, chưa → thêm. Mọi thành viên hội thoại, kể cả với tin của mình.</summary>
    private static async Task<Results<Ok<SendResultDto>, ProblemHttpResult, ValidationProblem>> ReactAsync(Guid id, ReactRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        var msg = await store.Visible().AsNoTracking().FirstOrDefaultAsync(m => m.Id == id, ct);
        var conv = msg is null ? null : await db.Conversations.AsNoTracking().FirstOrDefaultAsync(c => c.Id == msg.ConversationId, ct);
        if (msg is null || msg.DeletedAt is not null || conv is null || !await store.CanAccessAsync(conv, me, ct)) return Problems.NotFound("tin nhắn");
        if (ChatRules.NormalizeEmoji(req.Emoji) is not { } emoji) return new Validation().Add("emoji", "Chọn một emoji").Problem();

        var existing = await db.Reactions.FirstOrDefaultAsync(r => r.MessageId == id && r.UserId == me && r.Emoji == emoji, ct);
        if (existing is not null) db.Reactions.Remove(existing);
        else
        {
            var kinds = await db.Reactions.Where(r => r.MessageId == id).Select(r => r.Emoji).Distinct().ToListAsync(ct);
            if (!kinds.Contains(emoji) && kinds.Count >= ChatRules.MaxReactionKinds)
                return new Validation().Add("emoji", $"Mỗi tin tối đa {ChatRules.MaxReactionKinds} loại cảm xúc").Problem();
            db.Reactions.Add(new MessageReaction { MessageId = id, UserId = me, Emoji = emoji, CreatedAt = clock.GetUtcNow() });
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); } // bấm đúp: lần kia đã thêm / gỡ — trả trạng thái hiện tại

        var fresh = await store.MessagesWithDetails().AsNoTracking().FirstAsync(m => m.Id == id, ct);
        return TypedResults.Ok(await ResultAsync(conv, fresh, store, ct));
    }

    /// <summary>Tìm tin (chứa chuỗi, không phân biệt hoa thường) trong một hội thoại mình xem được — mới nhất trước, bỏ tin thu hồi.</summary>
    private static async Task<Results<Ok<List<MessageDto>>, ProblemHttpResult, ValidationProblem>> SearchAsync(string id, string? q,
        ClaimsPrincipal user, ChatStore store, CancellationToken ct)
    {
        var me = Me(user);
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();
        var term = q?.Trim() ?? "";
        if (term.Length < ChatRules.MinSearchLength) return new Validation().Add("q", $"Nhập ít nhất {ChatRules.MinSearchLength} ký tự").Problem();
        if (term.Length > 100) term = term[..100];

        var pattern = ChatRules.LikeContains(term);
        var rows = await store.MessagesWithDetails().AsNoTracking()
            .Where(m => m.ConversationId == conv.Id && m.DeletedAt == null && m.Text != null && EF.Functions.ILike(m.Text, pattern, "\\"))
            .OrderByDescending(m => m.Seq).Take(ChatRules.MaxSearchResults).ToListAsync(ct);
        var items = new List<MessageDto>();
        foreach (var m in rows) items.Add(await store.ToDtoAsync(m));
        return TypedResults.Ok(items);
    }

    // ---------------- @nhắc (TEST-70) ----------------

    /// <summary>Người được @mã trong tin: chỉ thành viên hội thoại (Office: mọi nhân viên đang làm), bỏ người gửi; 1-1 luôn rỗng.</summary>
    private static async Task<List<Guid>> MentionsOfAsync(string? text, Conversation conv, Guid me, ChatStore store, CancellationToken ct)
    {
        if (!ChatRules.CanMention(conv.Type) || string.IsNullOrEmpty(text) || !text.Contains('@')) return [];
        var people = await store.MentionableAsync(conv, ct);
        return ChatRules.MentionTargets(text, people.Select(e => (e.UserId!.Value, e.Code)), me);
    }

    /// <summary>
    /// Báo người được @nhắc: push "… nhắc bạn · nơi" (không chuông / email — chat.md). Người gửi không phải bot → thêm webhook <c>chat.mention</c>
    /// và Telegram đánh thức tài khoản bot được nhắc; người gửi là bot (token AI hoặc tài khoản bot trên web) → không đánh thức (chống vòng lặp bot ↔ bot).
    /// </summary>
    /// <param name="woken">Bot vừa được đánh thức bằng <c>meeting_turn</c> (họp agent) — vẫn nhận push, bỏ webhook / Telegram <c>chat_mention</c> trùng.</param>
    private static async Task MentionNotifyAsync(ClaimsPrincipal user, Conversation conv, Message msg, IReadOnlyList<Guid> targets, string preview, ChatStore store,
        IPushSender push, IAccountService accounts, IWebhookPublisher webhooks, ITelegramWakeup telegram, CancellationToken ct, IReadOnlyList<Guid>? woken = null)
    {
        if (targets.Count == 0) return;
        var where = conv.Type switch
        {
            ConversationType.Office => "Toàn văn phòng",
            ConversationType.Room => store.RoomNameOf(conv) ?? "Phòng",
            _ => conv.Title ?? "Nhóm",
        };
        var target = NotificationTarget.ChatConversation(conv.Id, msg.Id);
        await push.PushAsync(targets, ChatRules.MentionPushTitle(msg.SenderName, where), preview, target, ct);

        var senderIsBot = msg.ByBot || (await accounts.GetAsync(msg.SenderId, ct))?.IsBot == true;
        if (senderIsBot) return;
        if (woken is { Count: > 0 }) targets = targets.Where(t => !woken.Contains(t)).ToList();
        if (targets.Count == 0) return;
        await webhooks.PublishAsync(targets.ToList(), WebhookEvents.ChatMention, new
        {
            conversationId = conv.Id, conversationType = conv.Type.ToString(), title = where, messageId = msg.Id, seq = msg.Seq, senderId = msg.SenderId,
            senderName = msg.SenderName, text = msg.Text, createdAt = msg.CreatedAt,
            target = new { type = target.Type, id = target.Id, @params = target.Params },
        }, ct);
        var people = await store.PeopleAsync(ct);
        foreach (var u in targets)
            if (people.TryGetValue(u, out var e))
                await telegram.ChatMentionedAsync(u, e.Code, conv.Id, msg.Id, ct);
    }

    /// <summary>
    /// Gợi ý khi gõ @ (tối đa <see cref="ChatRules.MaxMentionCandidates"/>, trừ mình; 1-1 → rỗng). Tìm + xếp hạng chung với Bảng tin (TEST-71):
    /// Office → tìm trong DB qua <see cref="IEmployeeDirectory.SearchActiveAsync"/>; Room / Group → lọc cùng quy tắc trên thành viên hội thoại.
    /// </summary>
    private static async Task<Results<Ok<List<MentionCandidateDto>>, ProblemHttpResult>> MentionCandidatesAsync(string id, string? search, ClaimsPrincipal user,
        ChatStore store, IEmployeeDirectory dir, IAccountService accounts, CancellationToken ct)
    {
        var me = Me(user);
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();
        const int max = ChatRules.MaxMentionCandidates;
        List<EmployeeMatch> found;
        if (!ChatRules.CanMention(conv.Type)) found = [];
        else if (conv.Type == ConversationType.Office)
            found = (await dir.SearchActiveAsync(search, max + 1, ct)).Where(m => m.Employee.UserId != me).Take(max).ToList();
        else
            found = PersonSearch.Search((await store.MentionableAsync(conv, ct)).Where(e => e.UserId != me), search, max,
                    e => e.FullName, e => e.Code, e => e.DepartmentName)
                .Select(e => new EmployeeMatch(e, null)).ToList();
        var accs = found.Count > 0 ? await accounts.GetManyAsync(found.Select(m => m.Employee.UserId!.Value).ToList(), ct) : new Dictionary<Guid, AccountInfo>();
        return TypedResults.Ok(found.Select(m => new MentionCandidateDto(m.Employee.UserId!.Value, m.Employee.FullName, m.Employee.Code,
            accs.TryGetValue(m.Employee.UserId!.Value, out var a) && a.IsBot, m.Employee.AvatarUrl, m.Employee.DepartmentName, m.Title)).ToList());
    }

    // ---------------- Nhóm tuỳ chọn (Group) ----------------

    /// <summary>Ai cũng tạo được nhóm (chủ dự án chốt 2026-11-12) với các đồng nghiệp đang làm việc. Không qua token AI.</summary>
    private static async Task<Results<Ok<ConversationDto>, ProblemHttpResult, ValidationProblem>> CreateGroupAsync(GroupRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IAccountService accounts, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        var ids = (req.UserIds ?? []).Where(u => u != Guid.Empty && u != me).Distinct().ToList();
        var val = new Validation();
        foreach (var (field, message) in ChatRules.ValidateGroup(req.Title, ids.Count)) val.Add(field, message);
        if (val.Failed) return val.Problem();
        if (await InactiveAsync(ids, accounts, ct)) return new Validation().Add("userIds", "Có người được chọn không còn hoạt động").Problem();

        var now = clock.GetUtcNow();
        var conv = new Conversation { Type = ConversationType.Group, Title = req.Title!.Trim(), CreatedBy = me, OwnerId = me, CreatedAt = now };
        db.Conversations.Add(conv);
        foreach (var u in ids.Append(me)) db.RoomMembers.Add(new RoomMember { ConversationId = conv.Id, UserId = u, JoinedAt = now });
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await ToDtoAsync(conv, me, store, new Dictionary<Guid, AccountInfo>(), 0, user));
    }

    private static async Task<bool> InactiveAsync(List<Guid> ids, IAccountService accounts, CancellationToken ct)
    {
        var found = await accounts.GetManyAsync(ids, ct);
        return ids.Any(u => !found.TryGetValue(u, out var a) || !a.IsActive);
    }

    /// <summary>Nhóm mình là thành viên (khác → 404, như hội thoại không tồn tại).</summary>
    private static async Task<Conversation?> MyGroupAsync(string id, Guid me, ChatStore store, CancellationToken ct)
    {
        var conv = await store.ResolveAsync(id, ct);
        return conv is { Type: ConversationType.Group } && await store.CanAccessAsync(conv, me, ct) ? conv : null;
    }

    private static async Task<Results<Ok<List<GroupMemberDto>>, ProblemHttpResult>> MembersAsync(string id, ClaimsPrincipal user, ChatDbContext db,
        ChatStore store, IEmployeeDirectory dir, IAccountService accounts, CancellationToken ct)
    {
        var me = Me(user);
        if (await MyGroupAsync(id, me, store, ct) is not { } conv) return Unknown();
        var userIds = await db.RoomMembers.AsNoTracking().Where(m => m.ConversationId == conv.Id).OrderBy(m => m.JoinedAt).Select(m => m.UserId).ToListAsync(ct);
        var people = (await dir.ListActiveAsync(ct)).Where(e => e.UserId is not null).ToDictionary(e => e.UserId!.Value);
        var accs = await accounts.GetManyAsync(userIds, ct);
        var list = userIds.Select(u => people.TryGetValue(u, out var e)
                ? new GroupMemberDto(u, e.FullName, e.Code, u == conv.CreatedBy, u == conv.OwnerId)
                : new GroupMemberDto(u, accs.TryGetValue(u, out var a) ? (string.IsNullOrWhiteSpace(a.FullName) ? a.UserName : a.FullName) : "Người dùng", null,
                    u == conv.CreatedBy, u == conv.OwnerId))
            .ToList();
        return TypedResults.Ok(list);
    }

    /// <summary>Thành viên nào cũng thêm được người vào nhóm; người mới bắt đầu "đã đọc" từ tin mới nhất (không bị tính lịch sử cũ là chưa đọc).</summary>
    private static async Task<Results<NoContent, ProblemHttpResult, ValidationProblem>> AddMembersAsync(string id, MembersRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IAccountService accounts, TimeProvider clock, CancellationToken ct)
    {
        var me = Me(user);
        if (await MyGroupAsync(id, me, store, ct) is not { } conv) return Unknown();
        var current = await db.RoomMembers.Where(m => m.ConversationId == conv.Id).Select(m => m.UserId).ToListAsync(ct);
        var ids = (req.UserIds ?? []).Where(u => u != Guid.Empty && !current.Contains(u)).Distinct().ToList();
        if (ids.Count == 0) return TypedResults.NoContent();
        if (current.Count + ids.Count > ChatRules.MaxGroupMembers)
            return new Validation().Add("userIds", $"Nhóm tối đa {ChatRules.MaxGroupMembers} người").Problem();
        if (await InactiveAsync(ids, accounts, ct)) return new Validation().Add("userIds", "Có người được chọn không còn hoạt động").Problem();

        var now = clock.GetUtcNow();
        foreach (var u in ids)
        {
            db.RoomMembers.Add(new RoomMember { ConversationId = conv.Id, UserId = u, JoinedAt = now });
            if (!await db.ReadStates.AnyAsync(r => r.ConversationId == conv.Id && r.UserId == u, ct))
                db.ReadStates.Add(new ReadState { ConversationId = conv.Id, UserId = u, LastReadSeq = conv.LastSeq, UpdatedAt = now });
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); } // hai người cùng thêm một người — đã là thành viên
        return TypedResults.NoContent();
    }

    /// <summary>
    /// Rời nhóm: mất quyền xem nhóm (tin cũ của mình vẫn còn). Chủ nhóm rời → chuyển quyền cho <paramref name="newOwnerId"/> hoặc thành viên vào
    /// sớm nhất (TEST-286, <see cref="ChatGroups.LeaveAsync"/>); người cuối cùng rời → nhóm không còn ai thấy, không còn chủ.
    /// Trả hội thoại sau khi đổi + tin hệ thống + thành viên còn lại để Realtime phát <c>ConversationUpdated</c>.
    /// </summary>
    private static async Task<Results<Ok<GroupChangeResultDto>, ProblemHttpResult, ValidationProblem>> LeaveGroupAsync(string id, Guid? newOwnerId,
        ClaimsPrincipal user, ChatStore store, ChatGroups groups, IAccountService accounts, CancellationToken ct)
    {
        var me = Me(user);
        if (await MyGroupAsync(id, me, store, ct) is not { } conv) return Unknown();
        var (change, error) = await groups.LeaveAsync(conv, me, ActorName(user), newOwnerId, (u, c) => NameOfAsync(u, store, accounts, c), ct);
        if (error is not null) return error.Field is { } f ? new Validation().Add(f, error.Message).Problem() : GroupProblem(error);
        if (change is null) return Unknown();
        return TypedResults.Ok(await GroupResultAsync(change, me, store, ct, user));
    }

    internal static string ActorName(ClaimsPrincipal user) => user.FindFirstValue(ClaimNames.FullName) ?? user.Identity?.Name ?? "?";

    /// <summary>Tên hiện của một tài khoản: nhân viên đang làm → họ tên; không thì tên tài khoản.</summary>
    private static async Task<string> NameOfAsync(Guid userId, ChatStore store, IAccountService accounts, CancellationToken ct)
    {
        if ((await store.PeopleAsync(ct)).TryGetValue(userId, out var e)) return e.FullName;
        var a = await accounts.GetAsync(userId, ct);
        return a is null ? "Người dùng" : string.IsNullOrWhiteSpace(a.FullName) ? a.UserName : a.FullName;
    }

    /// <summary>Lỗi không gắn field (409 chưa tải xong, 422 ảnh hỏng).</summary>
    internal static ProblemHttpResult GroupProblem(GroupError e) => e.Status switch
    {
        StatusCodes.Status409Conflict => Problems.Conflict(e.Message),
        _ => TypedResults.Problem(e.Message, statusCode: e.Status),
    };

    /// <summary>Hội thoại (góc nhìn người thao tác, không kèm số chưa đọc) + tin hệ thống + thành viên hiện tại (người nhận realtime).</summary>
    internal static async Task<GroupChangeResultDto> GroupResultAsync(GroupChange change, Guid me, ChatStore store, CancellationToken ct,
        ClaimsPrincipal? user = null)
    {
        var dto = await ToDtoAsync(change.Conversation, me, store, new Dictionary<Guid, AccountInfo>(), 0, user);
        var msgs = new List<MessageDto>();
        foreach (var m in change.SystemMessages) msgs.Add(await store.ToDtoAsync(m));
        return new GroupChangeResultDto(dto, msgs, await store.RecipientsAsync(change.Conversation, ct) ?? []);
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> ReadAsync(string id, ClaimsPrincipal user, ChatStore store,
        IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();
        await store.MarkReadAsync(conv.Id, me, conv.LastSeq, ct);
        return TypedResults.NoContent();
    }

    // ---------------- Tệp đính kèm ----------------

    private static async Task<Results<Ok<UploadTicketDto>, ProblemHttpResult, ValidationProblem>> CreateUploadAsync(UploadRequest req,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IFileStorage files, IAccountService accounts, TimeProvider clock, CancellationToken ct)
    {
        // Token AI (TEST-152): chỉ tài khoản bot, kênh bot dùng được — như gửi tin; agent PUT file bằng curl rồi gửi tin kèm uploadIds
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var conv = await store.ResolveAsync(req.ConversationId, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, me, ct)) return Unknown();
        if (user.IsAccessToken())
        {
            var since = clock.GetUtcNow() - ChatRules.BotQuotaWindow;
            var used = await db.UploadTickets.CountAsync(t => t.UserId == me && t.CreatedAt > since, ct)
                + await db.Attachments.CountAsync(a => db.Messages.Any(m => m.Id == a.MessageId && m.SenderId == me && m.ByBot && m.CreatedAt > since), ct);
            if (!ChatRules.BotUploadQuotaLeft(used))
                return TypedResults.Problem($"Bot đã tải {ChatRules.BotUploadsPerHour} tệp trong 1 giờ qua — đợi rồi gửi tiếp",
                    statusCode: StatusCodes.Status429TooManyRequests);
        }

        var name = ChatRules.CleanFileName(req.FileName);
        var contentType = FileTypes.ContentTypeFor(name); // TEST-13: theo đuôi, không tin trình duyệt
        var val = new Validation();
        foreach (var (field, message) in ChatRules.ValidateUpload(name, contentType, req.Size)) val.Add(field, message);
        if (val.Failed) return val.Problem();

        var now = clock.GetUtcNow();
        // Dọn vé bỏ dở (đã xin link nhưng không bao giờ gửi tin): xoá cả file mồ côi trên S3 (key chính + key tạm) — TEST-54
        await UploadCleanup.PurgeAsync(db.UploadTickets, t => t.CreatedAt < now - ChatRules.TicketCleanupAfter, t => t.CreatedAt, t => t.FileKey, files, db, ct);

        var ticket = new UploadTicket
        {
            ConversationId = conv.Id, UserId = me, FileName = name, ContentType = contentType, Size = req.Size, CreatedAt = now, FileKey = "",
        };
        ticket.FileKey = ChatRules.FileKey(now, ticket.Id, name);
        db.UploadTickets.Add(ticket);
        await db.SaveChangesAsync(ct);
        var url = await files.GetUploadUrlAsync(ticket.FileKey, contentType, ChatRules.UploadUrlTtl);
        return TypedResults.Ok(new UploadTicketDto(ticket.Id, url, contentType, now + ChatRules.UploadUrlTtl));
    }

    /// <summary>
    /// Ảnh từ vé tải lên CỦA CHÍNH TÔI (đã PUT xong, chưa gửi kèm tin) → JPEG cạnh dài ≤ <see cref="ChatRules.ScreenMaxSide"/> — tool MCP
    /// present_screen lấy ảnh chụp màn hình từ S3 thay vì model gửi base64 (TEST-154). Vé người khác / không có → 404; chưa tải lên → 409;
    /// không phải PNG / JPEG / WebP → 400; hỏng / quá lớn → 422. Không xoá vé (chiếu lỗi thì gọi lại được) — xong thì DELETE /uploads/{id}.
    /// </summary>
    private static async Task<Results<FileContentHttpResult, ProblemHttpResult, ValidationProblem>> UploadScreenAsync(Guid id, ClaimsPrincipal user,
        HttpContext http, ChatDbContext db, IFileStorage files, IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var t = await db.UploadTickets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.UserId == me, ct);
        if (t is null) return Problems.NotFound("tệp tải lên");
        if (!ChatRules.IsScreenImage(t.ContentType))
            return TypedResults.Problem("Chỉ chiếu được ảnh PNG / JPEG / WebP", statusCode: StatusCodes.Status400BadRequest);
        // TEST-13: chép key tạm → key chính + kiểm chữ ký đầu file (gọi lại được — đã chép thì kiểm bản chính)
        var check = await files.PromoteUploadAsync(t.FileKey, t.FileName, ct);
        if (check.Error is { } bad) return new Validation().Add("uploadId", bad).Problem();
        if (check.Size is not { } size) return Problems.Conflict("Ảnh chưa tải lên xong — chạy lệnh curl của create_upload rồi thử lại");
        if (size <= 0 || size > ChatRules.MaxSizeOf(t.ContentType)) return new Validation().Add("uploadId", "Ảnh vượt giới hạn dung lượng").Problem();
        await using var src = await files.OpenReadAsync(t.FileKey, ct);
        var frame = ImageThumbnail.ToJpeg(src, ChatRules.ScreenMaxSide);
        if (frame is null)
            return TypedResults.Problem("Không đọc được ảnh (hỏng hoặc quá lớn)", statusCode: StatusCodes.Status422UnprocessableEntity);
        http.Response.Headers.CacheControl = "private, no-store";
        return TypedResults.File(frame.Data, frame.ContentType);
    }

    /// <summary>Huỷ vé tải lên của chính tôi (chưa gửi kèm tin): xoá file trên S3 (key chính + key tạm) rồi xoá vé. Không có → 404 (TEST-154).</summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteUploadAsync(Guid id, ClaimsPrincipal user, ChatDbContext db,
        IFileStorage files, IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var me = Me(user);
        var n = await UploadCleanup.PurgeAsync(db.UploadTickets, x => x.Id == id && x.UserId == me, x => x.CreatedAt, x => x.FileKey, files, db, ct, batch: 1);
        return n > 0 ? TypedResults.NoContent() : Problems.NotFound("tệp tải lên");
    }

    private static async Task<Results<Ok<UrlDto>, ProblemHttpResult>> AttachmentUrlAsync(Guid id, bool? download, ClaimsPrincipal user,
        ChatDbContext db, ChatStore store, IFileStorage files, CancellationToken ct)
    {
        var att = await VisibleAttachmentAsync(id, user, db, store, ct);
        if (att is null) return Problems.NotFound("tệp");
        var url = await files.GetDownloadUrlAsync(att.FileKey, att.FileName, inline: att.IsImage && download != true, ChatRules.AttachmentUrlTtl);
        return TypedResults.Ok(new UrlDto(url));
    }

    /// <summary>
    /// Thông tin một tệp + link presigned hạn ngắn (<see cref="ChatRules.AiAttachmentUrlTtl"/>) — cho tool MCP view_attachment (TEST-151).
    /// Cùng quyền như <c>/url</c>: thành viên hội thoại, tin chưa thu hồi; token AI phải là tài khoản bot.
    /// </summary>
    private static async Task<Results<Ok<AttachmentDto>, ProblemHttpResult>> AttachmentInfoAsync(Guid id, ClaimsPrincipal user,
        ChatDbContext db, ChatStore store, IFileStorage files, IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var att = await VisibleAttachmentAsync(id, user, db, store, ct);
        if (att is null) return Problems.NotFound("tệp");
        var url = await files.GetDownloadUrlAsync(att.FileKey, att.FileName, inline: att.IsImage, ChatRules.AiAttachmentUrlTtl);
        return TypedResults.Ok(new AttachmentDto(att.Id, att.FileName, att.ContentType, att.Size, att.IsImage, url));
    }

    /// <summary>
    /// Ảnh đính kèm thu nhỏ thành JPEG cạnh dài ≤ <paramref name="max"/> (mặc định / tối đa <see cref="ChatRules.PreviewMaxSide"/>) — trợ lý AI
    /// nhìn trực tiếp qua MCP (TEST-151). Quyền như <see cref="AttachmentInfoAsync"/>. Tệp không phải ảnh → 400; ảnh hỏng / quá lớn → 422.
    /// Không lưu ảnh thu nhỏ (thu nhỏ mỗi lần gọi; DB chỉ giữ khoá S3).
    /// </summary>
    private static async Task<Results<FileContentHttpResult, ProblemHttpResult>> AttachmentPreviewAsync(Guid id, int? max, ClaimsPrincipal user,
        HttpContext http, ChatDbContext db, ChatStore store, IFileStorage files, IAccountService accounts, CancellationToken ct)
    {
        if (await AiGuardAsync(user, accounts, ct) is { } denied) return denied;
        var att = await VisibleAttachmentAsync(id, user, db, store, ct);
        if (att is null) return Problems.NotFound("tệp");
        if (!att.IsImage)
            return TypedResults.Problem("Tệp không phải ảnh — dùng link tải về", statusCode: StatusCodes.Status400BadRequest);
        await using var src = await files.OpenReadAsync(att.FileKey, ct);
        var thumb = ImageThumbnail.ToJpeg(src, Math.Clamp(max ?? ChatRules.PreviewMaxSide, ChatRules.PreviewMinSide, ChatRules.PreviewMaxSide));
        if (thumb is null)
            return TypedResults.Problem("Không đọc được ảnh (hỏng hoặc quá lớn)", statusCode: StatusCodes.Status422UnprocessableEntity);
        http.Response.Headers.CacheControl = "private, no-store";
        return TypedResults.File(thumb.Data, thumb.ContentType);
    }

    /// <summary>Tệp của tin chưa thu hồi trong hội thoại tôi xem được (bot: chỉ loại hội thoại bot dùng được); không → null (trả 404).</summary>
    private static async Task<MessageAttachment?> VisibleAttachmentAsync(Guid id, ClaimsPrincipal user, ChatDbContext db, ChatStore store, CancellationToken ct)
    {
        var att = await db.Attachments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, ct);
        var msg = att is null ? null : await store.Visible().AsNoTracking().FirstOrDefaultAsync(m => m.Id == att.MessageId && m.DeletedAt == null, ct);
        var conv = msg is null ? null : await db.Conversations.AsNoTracking().FirstOrDefaultAsync(c => c.Id == msg.ConversationId, ct);
        if (conv is null || HiddenForAi(user, conv) || !await store.CanAccessAsync(conv, Me(user), ct)) return null;
        return att;
    }
}
