namespace OfficeHub.Api;

public sealed record WebhookParamDto(string Name, string In, string Type, bool Required, string Description);

public sealed record WebhookDto(
    string Id, string Group, string Host, string Method, string Path, string Title, string Description, string Caller, string Exposure,
    string Auth, string? AuthHeader, IReadOnlyList<string> AuthSettings, IReadOnlyList<WebhookParamDto> Params, string Response, string? Limits,
    IReadOnlyList<string> Sources);

public sealed record WebhookExcludedDto(string Path, string Reason, IReadOnlyList<string> Sources);

public sealed record WebhookCatalogDto(IReadOnlyList<WebhookDto> Items, IReadOnlyList<WebhookExcludedDto> Excluded);

public static class WebhookCatalog
{
    private const string PublicGroup = "Công khai — trình duyệt / người có link";
    private const string RunnerGroup = "agent-runner → Mcp (token AI của bot)";
    private const string McpGroup = "Mcp → Api / Realtime (khoá nội bộ)";
    private const string RealtimeGroup = "Realtime → Api (khoá nội bộ)";
    private const string ApiGroup = "Api → Realtime (khoá nội bộ)";
    private const string ThirdPartyGroup = "Hệ thống ngoài — webhook nhân viên tự cài";

    private const string BrowserCaller = "Trình duyệt (tự gửi)";
    private const string LinkCaller = "Người ngoài có link /u/{token}";
    private const string RunnerCaller = "agent-runner (máy chạy bot)";
    private const string McpCaller = "Host Mcp";
    private const string RealtimeCaller = "Host Realtime";

    private const string ApiCaller = "Host Api";

    private const string Public = "Công khai qua nginx";
    private const string Internal = "Chỉ mạng nội bộ Docker — nginx trả 404 từ ngoài";

    public static readonly IReadOnlyList<WebhookDto> Items =
    [
        new(
            Id: "csp-report", Group: PublicGroup, Host: "Api", Method: "POST", Path: "/api/csp-report",
            Title: "Nhận báo cáo vi phạm CSP",
            Description: "Trình duyệt tự gửi báo cáo khi trang vi phạm Content-Security-Policy-Report-Only (report-uri khai ở frontend/nginx-security-headers.conf). Server chỉ ghi log cảnh báo (che query / #, chuỗi dài giống token như link /s/{token}; cắt còn 2000 ký tự), không lưu DB.",
            Caller: BrowserCaller, Exposure: Public,
            Auth: "Không xác thực (AllowAnonymous), tắt CORS", AuthHeader: null, AuthSettings: [],
            Params: [
                new("(raw)", "body", "string (application/csp-report JSON)", false, "Báo cáo CSP nguyên văn của trình duyệt; đọc dạng chuỗi, không parse")
            ],
            Response: "204 No Content (kể cả body rỗng); 413 nếu body > 16 KB; 429 khi vượt giới hạn",
            Limits: "Body ≤ 16 KB; 30 request / phút / (IP + đường dẫn)",
            Sources: ["OfficeHub.Api/SystemEndpoints.cs"]),
        new(
            Id: "chat-internal-room-member", Group: RealtimeGroup, Host: "Api", Method: "POST", Path: "/api/chat/internal/rooms/{roomId}/members",
            Title: "Cấp quyền kênh chat phòng",
            Description: "Realtime báo một người vừa vào phòng X trong văn phòng 3D. Api thêm họ vào thành viên kênh chat của phòng, mốc đã đọc đặt ở tin mới nhất.",
            Caller: RealtimeCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Realtime → Api (so sánh thời gian cố định); không dùng cookie", AuthHeader: "X-Chat-Key", AuthSettings: ["Chat__RealtimeToApiKey", "Chat__InternalKey"],
            Params: [
                new("roomId", "path", "string", true, "Id phòng trên bản đồ (shared/office-map.json)"),
                new("userId", "body", "Guid", true, "Tài khoản vừa vào phòng")
            ],
            Response: "204 (đã là thành viên cũng 204); 401 'Khoá nội bộ không đúng'; 400 ValidationProblem userId; 404 phòng / kênh phòng không tồn tại",
            Limits: "Body ≤ 16 KB",
            Sources: ["Modules/Chat/OfficeHub.Modules.Chat/Features/InternalEndpoints.cs", "Modules/Chat/OfficeHub.Modules.Chat/ChatModule.cs"]),
        new(
            Id: "projects-internal-bot-waiting", Group: RealtimeGroup, Host: "Api", Method: "POST", Path: "/api/projects/internal/bot-waiting",
            Title: "Việc bot đang chờ người",
            Description: "Realtime hỏi định kỳ (30 giây) các việc của bot đang online đang chờ người duyệt hoặc trả lời, để văn phòng 3D hiện 'bot cần chú ý'.",
            Caller: RealtimeCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Realtime → Api", AuthHeader: "X-Chat-Key", AuthSettings: ["Chat__RealtimeToApiKey", "Chat__InternalKey"],
            Params: [
                new("userIds", "body", "Guid[]", true, "Tài khoản bot cần hỏi, tối đa 200; null coi như rỗng")
            ],
            Response: "200 mảng {userId, tasks[≤10]: {taskId, projectId, code, title, column, kind approval|reply, since}}; 401 khoá sai; 400 quá 200 tài khoản",
            Limits: "Body ≤ 16 KB; ≤ 200 userIds",
            Sources: ["Modules/Projects/OfficeHub.Modules.Projects/Features/BotWaitingEndpoints.cs", "Modules/Projects/OfficeHub.Modules.Projects/ProjectsModule.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotAttention.cs"]),
        new(
            Id: "meetings-internal-live", Group: RealtimeGroup, Host: "Api", Method: "GET", Path: "/api/meetings/internal/live",
            Title: "Phiên họp agent đang diễn ra",
            Description: "Realtime hỏi định kỳ (3 giây) các phiên họp agent đang họp và bot dự họp, để bot đi vào phòng họp và hiện bong bóng người đang nói.",
            Caller: RealtimeCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Realtime → Api", AuthHeader: "X-Chat-Key", AuthSettings: ["Chat__RealtimeToApiKey", "Chat__InternalKey"],
            Params: [],
            Response: "200 mảng {sessionId, roomId, roomName, topic, turnsUsed, maxTurns, expiresAt, speakerUserId?, bots[{userId, name}]}; 401 khoá sai",
            Limits: "Body ≤ 16 KB",
            Sources: ["Modules/Meetings/OfficeHub.Modules.Meetings/Features/AgentMeetingLiveEndpoints.cs", "Modules/Meetings/OfficeHub.Modules.Meetings/MeetingsModule.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/AgentMeetingLive.cs"]),
        new(
            Id: "upload-link-info", Group: PublicGroup, Host: "Api", Method: "GET", Path: "/api/projects/public/upload-links/{token}",
            Title: "Xem thông tin link tải tệp",
            Description: "Trang công khai /u/{token} đọc mã việc, hạn link và giới hạn số tệp trước khi gửi tệp. Không lộ tên việc, mô tả hay id.",
            Caller: LinkCaller, Exposure: Public,
            Auth: "Không cookie (AllowAnonymous); chỉ cần token ngẫu nhiên 43 ký tự trong URL, DB lưu hash", AuthHeader: null, AuthSettings: [],
            Params: [
                new("token", "path", "string", true, "Token link (43 ký tự A-Z a-z 0-9 - _)")
            ],
            Response: "200 {taskCode, expiresAt, fileCount, maxFiles 50, maxFilesPerComment 5}; 404 token sai dạng / không có; 410 hết hạn, bị thu hồi, dự án đóng hoặc người tạo rời dự án",
            Limits: "60 request / phút / (IP + đường dẫn)",
            Sources: ["Modules/Projects/OfficeHub.Modules.Projects/Features/UploadLinkEndpoints.cs", "Modules/Projects/OfficeHub.Modules.Projects/ProjectsModule.cs"]),
        new(
            Id: "upload-link-ticket", Group: PublicGroup, Host: "Api", Method: "POST", Path: "/api/projects/public/upload-links/{token}/uploads",
            Title: "Xin vé tải tệp qua link",
            Description: "Người có link xin vé presigned PUT để tải thẳng một tệp lên S3, đứng tên người tạo link.",
            Caller: LinkCaller, Exposure: Public,
            Auth: "Không cookie; token link trong đường dẫn", AuthHeader: null, AuthSettings: [],
            Params: [
                new("token", "path", "string", true, "Token link"),
                new("fileName", "body", "string", true, "Tên tệp; đuôi phải nằm trong danh sách cho phép, chặn đuôi chạy chương trình"),
                new("size", "body", "long", true, "Kích thước byte; ảnh ≤ 10 MB, tệp ≤ 25 MB")
            ],
            Response: "200 {id, url (presigned PUT), contentType, expiresAt +30 phút}; 400 ValidationProblem (fileName / size / đuôi); 404; 410; 429 khi link đã đủ 50 tệp",
            Limits: "60 request / phút / (IP + đường dẫn); tối đa 50 tệp / link; ảnh 10 MB, tệp 25 MB; vé hết hạn sau 30 phút",
            Sources: ["Modules/Projects/OfficeHub.Modules.Projects/Features/UploadLinkEndpoints.cs", "Modules/Projects/OfficeHub.Modules.Projects/ProjectsModule.cs"]),
        new(
            Id: "upload-link-comment", Group: PublicGroup, Host: "Api", Method: "POST", Path: "/api/projects/public/upload-links/{token}/comments",
            Title: "Gửi bình luận kèm tệp qua link",
            Description: "Đăng một bình luận vào việc, đứng tên người tạo link, nhãn 'Qua link tải lên', gắn các tệp đã tải. Server lưu id link, IP và User-Agent để tra soát.",
            Caller: LinkCaller, Exposure: Public,
            Auth: "Không cookie; token link trong đường dẫn", AuthHeader: null, AuthSettings: [],
            Params: [
                new("token", "path", "string", true, "Token link"),
                new("content", "body", "string?", false, "Ghi chú, tối đa 3000 ký tự"),
                new("uploadIds", "body", "Guid[]", true, "Id vé đã tải lên, ít nhất 1, tối đa 5")
            ],
            Response: "200 {fileCount} (tổng tệp đã gửi qua link); 400 ValidationProblem; 404; 410",
            Limits: "60 request / phút / (IP + đường dẫn); 5 tệp / bình luận; 50 tệp / link",
            Sources: ["Modules/Projects/OfficeHub.Modules.Projects/Features/UploadLinkEndpoints.cs", "Modules/Projects/OfficeHub.Modules.Projects/ProjectsModule.cs"]),
        new(
            Id: "sales-inbound-webhook", Group: ThirdPartyGroup, Host: "Api", Method: "POST", Path: "/api/sales/public/webhooks/{id}",
            Title: "Nhận khách hàng từ hệ thống ngoài",
            Description: "Zapier, Make, máy chủ website hay CRM khác đẩy một khách vào danh sách Khách hàng. Nhân viên tự tạo kết nối ở trang Webhook (/sales/webhooks): mỗi kết nối có URL + khoá riêng, kênh / nền tảng / nguồn / chiến dịch mặc định và người phụ trách khách mới. Dữ liệu đi đúng luồng tạo khách: trùng SĐT / email → ghi lượt quay lại cho khách có sẵn; khách mới → báo người phụ trách (customer_inbound). Mọi lần gọi ghi nhật ký 30 ngày.",
            Caller: "Hệ thống ngoài do nhân viên cài (gọi từ máy chủ, không từ trình duyệt)", Exposure: Public,
            Auth: "Không cookie (AllowAnonymous); khoá bí mật riêng từng kết nối (whk_…, 47 ký tự) trong header, DB lưu hash, so thời gian cố định", AuthHeader: "X-Webhook-Key", AuthSettings: [],
            Params: [
                new("id", "path", "Guid", true, "Id kết nối webhook"),
                new("name", "body", "string", true, "Tên khách (≤ 200); trống thì lấy email / SĐT"),
                new("phone | email", "body", "string", true, "Ít nhất một trong hai; SĐT chuẩn hoá E.164, email chữ thường — dùng chống trùng"),
                new("externalId", "body", "string", false, "Mã bản ghi ở hệ thống gửi (≤ 200) — gửi lại cùng mã thì bỏ qua (replayed)"),
                new("kind", "body", "Company | Individual", false, "Mặc định Individual"),
                new("taxCode · address · note", "body", "string", false, "Như form tạo khách"),
                new("attribution", "body", "object", false, "Nguồn khách: channel, platform, source, medium, campaign, campaignId, adGroup, ad, term, content, landingUrl (tự tách utm_* / gclid / fbclid), referrerUrl, gclid, fbclid, ttclid, extra; ô trống lấy mặc định của kết nối"),
                new("(trường khác)", "body", "string | number | bool", false, "Trường lạ ở cấp gốc ghi vào ghi chú khách dạng \"khoá: giá trị\" (≤ 30 trường)")
            ],
            Response: "201 {status: created, reference}; 200 {status: duplicate | replayed, reference}; 400 ValidationProblem / JSON sai; 401 thiếu / sai khoá; 404 không có kết nối; 409 kết nối tạm dừng hoặc người phụ trách đã nghỉ; 413 body quá lớn; 429 vượt giới hạn",
            Limits: "Body ≤ 32 KB; 60 request / phút / (IP + đường dẫn); không CORS",
            Sources: ["Modules/Sales/OfficeHub.Modules.Sales/Features/InboundWebhookEndpoints.cs", "Modules/Sales/OfficeHub.Modules.Sales/SalesModule.cs"]),
        new(
            Id: "audit-internal-ai-usage", Group: McpGroup, Host: "Api", Method: "POST", Path: "/api/audit/internal/ai-usage",
            Title: "Ghi mức dùng AI theo phiên",
            Description: "Mcp chuyển chi phí và token của các phiên agent (sau khi đã xác thực bot) vào audit.ai_usage_sessions / ai_usage_models. Gửi lại cùng sourceId thì cập nhật.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Api", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToApiKey", "Chat__InternalKey"],
            Params: [
                new("userId", "body", "Guid", true, "Tài khoản bot (Mcp lấy từ token)"),
                new("sessions", "body", "AiUsageSession[]", true, "1–50 phiên: sourceId (bắt buộc, ≤100, không trùng trong lô), kind task|chat|meeting|other, taskId?, projectId?, taskCode? ≤50, executor? ≤30, status done|failed|skipped, startedAt / finishedAt (có múi giờ, finishedAt ≥ startedAt), turns?, costUsd? 0–999999, models[≤20]{model?, inputTokens?, outputTokens?, cacheReadTokens?, cacheWriteTokens?, costUsd?}")
            ],
            Response: "200 {accepted, created, updated}; 401 khoá sai; 400 thiếu userId hoặc lỗi validate",
            Limits: "Body ≤ 256 KB + 16 KB; ≤ 50 phiên, ≤ 20 model / phiên",
            Sources: ["Modules/Audit/OfficeHub.Modules.Audit/Features/AiSessionUsageEndpoints.cs", "Modules/Audit/OfficeHub.Modules.Audit/AuditModule.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AiUsage.cs"]),
        new(
            Id: "audit-internal-transcript-save", Group: McpGroup, Host: "Api", Method: "POST", Path: "/api/audit/internal/agent-transcripts",
            Title: "Lưu transcript phiên agent",
            Description: "Mcp chuyển transcript (gzip base64) của bot sang Api. Api mã hoá, lưu lên S3, giữ 90 ngày; mỗi (bot, key) một bản, gửi lại thì thay bản cũ.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Api", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToApiKey", "Chat__InternalKey"],
            Params: [
                new("userId", "body", "Guid", true, "Tài khoản bot"),
                new("upload", "body", "AgentTranscriptUpload", true, "key (≤200), kind task|chat|meeting, sessionId (≤100), cwd? ≤500, branch? ≤200, summary? ≤4000, contentBase64 (gzip, ≤ 6 MB sau nén)")
            ],
            Response: "200 {key, kind, sessionId, cwd, branch, summary, sha256, sizeBytes, updatedAt, expiresAt}; 401; 400 thiếu userId hoặc lỗi validate",
            Limits: "Body ≤ 9 MB + 64 KB; gzip ≤ 6 MB",
            Sources: ["Modules/Audit/OfficeHub.Modules.Audit/Features/AgentTranscriptEndpoints.cs", "Modules/Audit/OfficeHub.Modules.Audit/AuditModule.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AgentTranscript.cs"]),
        new(
            Id: "audit-internal-transcript-read", Group: McpGroup, Host: "Api", Method: "GET", Path: "/api/audit/internal/agent-transcripts",
            Title: "Đọc lại transcript của bot",
            Description: "Mcp đọc lại transcript của chính bot theo key, để khôi phục phiên khi máy chạy agent bị mất dữ liệu.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Api", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToApiKey", "Chat__InternalKey"],
            Params: [
                new("userId", "query", "Guid", true, "Tài khoản bot"),
                new("key", "query", "string", true, "Khoá phiên, ≤ 200 ký tự")
            ],
            Response: "200 transcript kèm contentBase64 (gzip đã giải mã); 404 không có hoặc hết hạn; 400 thiếu userId / key; 401",
            Limits: null,
            Sources: ["Modules/Audit/OfficeHub.Modules.Audit/Features/AgentTranscriptEndpoints.cs", "Modules/Audit/OfficeHub.Modules.Audit/AuditModule.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AgentTranscript.cs"]),
        new(
            Id: "rt-bot-activity", Group: McpGroup, Host: "Realtime", Method: "POST", Path: "/rt/internal/bot-activity",
            Title: "Báo bot hoạt động (hiện diện 3D)",
            Description: "Mcp báo tài khoản bot vừa gọi tool hoặc runner báo trạng thái. Realtime hiện hoặc cập nhật avatar bot, bong bóng trạng thái và cảnh báo lỗi.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime (middleware InternalRouteGuard + handler)", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("userId", "body", "Guid", true, "Tài khoản bot"),
                new("name", "body", "string", true, "Tên hiển thị"),
                new("look", "body", "string?", false, "Ngoại hình nhân vật (JSON)"),
                new("zone", "body", "string?", false, "Khu phòng ban trên bản đồ"),
                new("activity", "body", "string", true, "Đang làm gì (bong bóng)"),
                new("busy", "body", "bool?", false, "true = ngồi bàn, false = ra Khu nghỉ, null = giữ nguyên"),
                new("task", "body", "string?", false, "'MÃ · tên việc'"),
                new("fromRunner", "body", "bool", false, "true = agent-runner báo (mặc định false)"),
                new("error", "body", "BotError?", false, "{text, task?, taskId?, projectId?}: lỗi job gần nhất")
            ],
            Response: "204; 401 khoá sai; 400 thiếu userId / name / activity; 413 body quá lớn",
            Limits: "Body ≤ 64 KB",
            Sources: ["OfficeHub.Realtime/Hubs/BotEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "rt-chat-relay", Group: McpGroup, Host: "Realtime", Method: "POST", Path: "/rt/internal/chat-message",
            Title: "Chuyển tiếp tin chat của bot",
            Description: "Bot gửi tin chat qua Api (tool send_chat_message), Mcp chuyển kết quả sang Realtime để phát tới client chat và HUD 3D. Chỉ nhận tin của bot.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("message", "body", "ApiMessageDto", true, "Tin nhắn Api trả về (id, seq, conversationId, senderId, senderName, text, createdAt…); bắt buộc id, senderId và byBot = true"),
                new("conversationType", "body", "string", true, "Loại hội thoại"),
                new("roomId", "body", "string?", false, "Phòng (kênh phòng)"),
                new("roomName", "body", "string?", false, "Tên phòng"),
                new("recipients", "body", "Guid[]?", false, "Người nhận")
            ],
            Response: "204; 401; 400 'Chỉ chuyển tiếp tin của bot'; 413",
            Limits: "Body ≤ 64 KB",
            Sources: ["OfficeHub.Realtime/Hubs/BotEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "rt-bot-move", Group: McpGroup, Host: "Realtime", Method: "POST", Path: "/rt/internal/bot-move",
            Title: "Bot đi tới một chỗ",
            Description: "Tool MCP go_to: Realtime cho bot online nếu chưa có, tìm chỗ và tìm đường, rồi cho bot đi bộ từng bước. Nếu bot rời phòng thì tắt màn hình bot đang chiếu.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("activity", "body", "BotActivity", true, "Như bot-activity (userId, name, activity bắt buộc)"),
                new("place", "body", "string", true, "Tên / id phòng, khu phòng ban, 'bàn của tôi' hoặc tên người đang online")
            ],
            Response: "200 {place{id, kind, name}, spot, distance, seconds, sit}; 401; 400 thiếu bot / chỗ; 404 {places[≤40]} khi không hiểu tên hoặc khớp nhiều chỗ; 409 người thật đang dùng tài khoản, hết chỗ hoặc không có đường",
            Limits: "Body ≤ 64 KB",
            Sources: ["OfficeHub.Realtime/Hubs/BotEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "rt-office-places", Group: McpGroup, Host: "Realtime", Method: "GET", Path: "/rt/internal/office-places",
            Title: "Danh sách chỗ bot đi tới được",
            Description: "Mcp lấy các chỗ bot có thể go_to: phòng, khu, bàn của tôi, người đang online.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("userId", "query", "string?", false, "Bot đang hỏi, để tính 'bàn của tôi' và loại chính mình")
            ],
            Response: "200 mảng {id, kind, name}; 401 khoá sai",
            Limits: null,
            Sources: ["OfficeHub.Realtime/Hubs/BotEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "rt-bot-screen", Group: McpGroup, Host: "Realtime", Method: "POST", Path: "/rt/internal/bot-screen",
            Title: "Bot chiếu lên TV phòng họp",
            Description: "Bot đang ở trong phòng có tường chiếu ảnh màn hình (frame), trang Markdown hoặc tài liệu trong kho lên TV phòng, hoặc tắt chiếu. Chỉ người trong phòng nhận ScreenChanged.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("activity", "body", "BotActivity", true, "Bot đang chiếu (userId, name bắt buộc)"),
                new("mode", "body", "string", true, "frame | markdown | document | stop"),
                new("image", "body", "string?", false, "Ảnh base64 (png / jpeg / webp, ≤ 2 MB), khi mode = frame"),
                new("caption", "body", "string?", false, "Tiêu đề, cắt còn 120 ký tự"),
                new("markdown", "body", "string?", false, "Nội dung, khi mode = markdown"),
                new("detailJson", "body", "string?", false, "JSON chi tiết tài liệu (có id), khi mode = document"),
                new("fileJson", "body", "string?", false, "JSON link tệp, khi mode = document")
            ],
            Response: "200 {room, viewers, live} hoặc {stopped}; 401; 400 yêu cầu không hợp lệ; 409 người thật đang dùng tài khoản, bot không ở phòng có tường, hoặc người trong phòng vừa tắt màn hình (đợi 1 phút); 429; 413",
            Limits: "Body ≤ 4 MB; 1 frame / 3 giây, 1 markdown / giây",
            Sources: ["OfficeHub.Realtime/Hubs/BotScreenEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "rt-bot-activity-feed", Group: McpGroup, Host: "Realtime", Method: "POST", Path: "/rt/internal/bot-activity-feed",
            Title: "Nhận luồng hoạt động agent",
            Description: "Mcp đẩy lô sự kiện 'agent đang làm gì' (lệnh, diff, suy nghĩ…) của một bot vào bộ đệm RAM của Realtime để người xem trong 3D theo dõi.",
            Caller: McpCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Mcp → Realtime", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__McpToRealtimeKey", "Chat__InternalKey"],
            Params: [
                new("userId", "body", "Guid", true, "Tài khoản bot"),
                new("events", "body", "BotActivityEvent[]", true, "1–50 sự kiện: id (≤64), kind (session_start|session_end|command|file_edit|file_write|file_read|search|thinking|say|tool), title? ≤200, text? ≤4000, path? ≤400, diff? ≤16000 ký tự / 200 dòng, output? ≤4000, ok?, task? ≤200, model? ≤100, turns?, costUsd?; seq / at do server gán")
            ],
            Response: "200 {accepted, lastSeq}; 401; 400 thiếu userId / events, quá 50 sự kiện, kind lạ (cả lô bị bỏ); 413",
            Limits: "Body ≤ 2 MB; ≤ 50 sự kiện / lô",
            Sources: ["OfficeHub.Realtime/Hubs/BotActivityFeedEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivityFeed.cs"]),
        new(
            Id: "rt-office-presence", Group: ApiGroup, Host: "Realtime", Method: "GET", Path: "/rt/internal/office-presence",
            Title: "Ai đang ở văn phòng ảo",
            Description: "Api hỏi người và bot đang có mặt để trang Nhân viên hiện trạng thái. Chỉ đọc; không trả toạ độ hay nội dung luồng hoạt động. Api lọc theo quyền người xem trước khi trả cho trình duyệt.",
            Caller: ApiCaller, Exposure: Internal,
            Auth: "Khoá nội bộ chiều Api → Realtime (middleware InternalRouteGuard + handler); khoá này không mở được đường nội bộ khác khi đặt riêng", AuthHeader: "X-Internal-Key", AuthSettings: ["Chat__ApiToRealtimeKey", "Chat__InternalKey"],
            Params: [],
            Response: "200 mảng {userId, bot, status attention|meeting|working|idle|present|person, detail?}; 401 khoá sai",
            Limits: "Api chờ tối đa 1,5 giây",
            Sources: ["OfficeHub.Realtime/Hubs/BotEndpoints.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/OfficePresence.cs"]),
        new(
            Id: "mcp-presence", Group: RunnerGroup, Host: "Mcp", Method: "POST", Path: "/mcp/presence",
            Title: "Runner báo trạng thái bot",
            Description: "agent-runner báo bot đang làm, rảnh hoặc lỗi. Mcp xác định bot từ token rồi chuyển sang Realtime (/rt/internal/bot-activity) để bot ngồi bàn hoặc ra Khu nghỉ.",
            Caller: RunnerCaller, Exposure: Public,
            Auth: "Bearer token AI (token cá nhân ohk_… hoặc OAuth), kiểm qua Api /api/auth/me; chỉ tài khoản bot", AuthHeader: "Authorization", AuthSettings: [],
            Params: [
                new("state", "body", "string", true, "working | idle | error"),
                new("task", "body", "string?", false, "'MÃ · tên việc', ≤ 80 ký tự"),
                new("activity", "body", "string?", false, "Nhãn thao tác thô, ≤ 60 ký tự"),
                new("error", "body", "string?", false, "Loại lỗi ngắn khi state = error, ≤ 40 ký tự"),
                new("taskId", "body", "Guid?", false, "Id việc"),
                new("projectId", "body", "Guid?", false, "Id dự án")
            ],
            Response: "204; 400 state sai; 401 thiếu / sai token; 403 không phải tài khoản bot; 503 + Retry-After khi Api / Realtime tạm không phản hồi",
            Limits: "nginx: body ≤ 16 KB",
            Sources: ["OfficeHub.Mcp/Program.cs", "OfficeHub.Mcp/Infrastructure/RunnerResults.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivity.cs"]),
        new(
            Id: "mcp-activity", Group: RunnerGroup, Host: "Mcp", Method: "POST", Path: "/mcp/activity",
            Title: "Runner gửi luồng hoạt động agent",
            Description: "agent-runner gửi lô sự kiện lệnh, diff, suy nghĩ của chính bot. Mcp gắn userId từ token rồi chuyển sang Realtime, không lưu và không ghi nội dung vào log.",
            Caller: RunnerCaller, Exposure: Public,
            Auth: "Bearer token AI; chỉ tài khoản bot", AuthHeader: "Authorization", AuthSettings: [],
            Params: [
                new("events", "body", "BotActivityEvent[]", true, "1–50 sự kiện, cấu trúc như /rt/internal/bot-activity-feed (không có userId)")
            ],
            Response: "204; 400 JSON sai, body quá 256 KB hoặc sự kiện không hợp lệ; 401; 403 không phải bot; 429 quá 5 lần / giây / token; 503 + Retry-After",
            Limits: "Body ≤ 256 KB; 5 lần gọi / giây / token; ≤ 50 sự kiện / lô",
            Sources: ["OfficeHub.Mcp/Program.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Office/BotActivityFeed.cs"]),
        new(
            Id: "mcp-usage", Group: RunnerGroup, Host: "Mcp", Method: "POST", Path: "/mcp/usage",
            Title: "Runner gửi mức dùng AI",
            Description: "agent-runner gửi chi phí và token của các phiên agent. Mcp gắn userId của bot rồi chuyển sang /api/audit/internal/ai-usage.",
            Caller: RunnerCaller, Exposure: Public,
            Auth: "Bearer token AI; chỉ tài khoản bot", AuthHeader: "Authorization", AuthSettings: [],
            Params: [
                new("sessions", "body", "AiUsageSession[]", true, "1–50 phiên, cấu trúc và ràng buộc như /api/audit/internal/ai-usage")
            ],
            Response: "200 {accepted, created, updated}; 400 JSON sai, quá 256 KB hoặc lỗi validate; 401; 403 không phải bot; 503 + Retry-After",
            Limits: "Body ≤ 256 KB; ≤ 50 phiên",
            Sources: ["OfficeHub.Mcp/Program.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AiUsage.cs"]),
        new(
            Id: "mcp-transcripts-save", Group: RunnerGroup, Host: "Mcp", Method: "POST", Path: "/mcp/transcripts",
            Title: "Runner lưu transcript phiên",
            Description: "agent-runner gửi transcript phiên agent (đã che bí mật, gzip base64). Mcp chuyển sang Api để mã hoá và lưu S3 trong 90 ngày.",
            Caller: RunnerCaller, Exposure: Public,
            Auth: "Bearer token AI; chỉ tài khoản bot", AuthHeader: "Authorization", AuthSettings: [],
            Params: [
                new("key", "body", "string", true, "Khoá phiên, ≤ 200 ký tự"),
                new("kind", "body", "string", true, "task | chat | meeting"),
                new("sessionId", "body", "string", true, "Id phiên CLI, ≤ 100 ký tự"),
                new("cwd", "body", "string?", false, "Thư mục làm việc, ≤ 500 ký tự"),
                new("branch", "body", "string?", false, "Nhánh git, ≤ 200 ký tự"),
                new("summary", "body", "string?", false, "Bàn giao ngắn, ≤ 4000 ký tự"),
                new("contentBase64", "body", "string", true, "Transcript .jsonl gzip base64, ≤ 6 MB sau nén")
            ],
            Response: "200 thông tin transcript (không kèm nội dung); 400; 401; 403 không phải bot; 503 + Retry-After",
            Limits: "Body ≤ 9 MB (nginx 10 MB)",
            Sources: ["OfficeHub.Mcp/Program.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AgentTranscript.cs"]),
        new(
            Id: "mcp-transcripts-read", Group: RunnerGroup, Host: "Mcp", Method: "GET", Path: "/mcp/transcripts",
            Title: "Runner đọc lại transcript",
            Description: "agent-runner đọc lại transcript của chính bot theo key để khôi phục phiên.",
            Caller: RunnerCaller, Exposure: Public,
            Auth: "Bearer token AI; chỉ tài khoản bot, chỉ bản của chính mình", AuthHeader: "Authorization", AuthSettings: [],
            Params: [
                new("key", "query", "string", true, "Khoá phiên, ≤ 200 ký tự")
            ],
            Response: "200 transcript kèm contentBase64; 400 thiếu / quá dài key; 401; 403; 404 không có; 503 + Retry-After",
            Limits: null,
            Sources: ["OfficeHub.Mcp/Program.cs", "BuildingBlocks/OfficeHub.BuildingBlocks/Ai/AgentTranscript.cs"]),    ];

    private const string Identity = "Modules/Identity/OfficeHub.Modules.Identity/Features/";
    private const string Projects = "Modules/Projects/OfficeHub.Modules.Projects/";

    public static readonly IReadOnlyList<WebhookExcludedDto> Excluded =
    [
        new("/api/auth/* (đăng nhập, 2FA, quên / đặt lại mật khẩu)", "Đăng nhập / mật khẩu / 2FA",
            [Identity + "Auth/AuthEndpoints.cs", Identity + "Auth/PasswordEndpoints.cs", Identity + "Auth/TwoFactorEndpoints.cs"]),
        new("/api/oauth/register, /api/oauth/token, /api/oauth/revoke", "OAuth (ẩn danh theo chuẩn, có rate limit)", [Identity + "OAuth/OAuthEndpoints.cs"]),
        new("/api/branding", "Logo / tên công ty công khai, chỉ đọc", ["Modules/Settings/OfficeHub.Modules.Settings/Features/CompanyEndpoints.cs"]),
        new("/api/projects/public/wiki-shares/{token} (+ /pages/{pageId}, /unlock)", "Trang sổ tay chia sẻ công khai: chỉ đọc + mở khoá bằng mật khẩu người xem",
            [Projects + "Features/WikiShareEndpoints.cs", Projects + "ProjectsModule.cs"]),
        new("/mcp, /.well-known/oauth-*", "Giao thức MCP (Bearer token AI, xem màn hình Công cụ AI) + metadata OAuth chỉ đọc", ["OfficeHub.Mcp/Program.cs"]),
        new("/rt/hub/office, /rt/hub/chat, /rt/voice/token, /rt/screens/*", "Cần cookie đăng nhập (SignalR, voice, màn hình phòng)",
            ["OfficeHub.Realtime/Program.cs", "OfficeHub.Realtime/Voice/VoiceEndpoints.cs", "OfficeHub.Realtime/Screens/RoomScreens.cs"]),
        new("/health, /health/ready", "Kiểm tra sống, chỉ đọc", ["BuildingBlocks/OfficeHub.BuildingBlocks/Health/DependencyChecks.cs"]),
        new("/api/notifications/webhook", "Cấu hình webhook GỬI RA tới agent (cần cookie), không phải nhận vào",
            ["Modules/Notification/OfficeHub.Modules.Notification/NotificationModule.cs"]),
    ];

    public static readonly WebhookCatalogDto Dto = new(Items, Excluded);
}
