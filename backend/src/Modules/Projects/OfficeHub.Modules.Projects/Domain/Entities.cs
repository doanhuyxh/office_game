using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.Modules.Projects.Contracts;

namespace OfficeHub.Modules.Projects.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<ProjectStatus>))]
public enum ProjectStatus { Active = 0, Closed = 1 }

/// <summary>Nội bộ (không có khách) / làm cho khách (gắn hợp đồng bán).</summary>
[JsonConverter(typeof(JsonStringEnumConverter<ProjectKind>))]
public enum ProjectKind { Internal = 0, Client = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<MilestoneStatus>))]
public enum MilestoneStatus { Open = 0, Accepted = 1 }

/// <summary>Nháp → Đã gửi khách → Khách đồng ý / Từ chối; huỷ khi chưa quyết. Xem <see cref="ChangeRequestRules.CanMove"/>.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<ChangeRequestStatus>))]
public enum ChangeRequestStatus { Draft = 0, Sent = 1, Approved = 2, Rejected = 3, Cancelled = 4 }

/// <summary>
/// Dự án (module Projects sở hữu từ 2026-11-08; trước đó nằm ở module Documents — Id giữ nguyên nên kho tài liệu dự án không đổi).
/// Không xoá — chỉ đóng. Không lưu số tiền (quản lý dự án chỉ xem ngày công).
/// </summary>
[Audited]
public sealed class Project
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public ProjectKind Kind { get; set; }
    public ProjectStatus Status { get; set; }
    /// <summary>Mảng kinh doanh (module Finance) — để báo cáo lãi / lỗ theo mảng.</summary>
    public Guid? BusinessLineId { get; set; }
    public DateOnly? StartOn { get; set; }
    public DateOnly? EndOn { get; set; }
    public DateOnly? ClosedOn { get; set; }
    /// <summary>Ngân sách ngày công (người × ngày).</summary>
    public decimal? BudgetManDays { get; set; }
    /// <summary>"Đi lần lượt": việc chỉ tiến từng cột một, lùi phải ghi lý do (<see cref="TaskWorkflow"/>). Dự án mới: bật; dự án có trước 2026-11-10: tắt.</summary>
    public bool Sequential { get; set; }
    /// <summary>Hướng dẫn làm việc (Markdown) — quản lý dự án soạn; người và BOT đọc (MCP get_project) trước khi làm.</summary>
    public string? WorkGuide { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public List<ProjectMember> Members { get; set; } = [];
    /// <summary>Phòng ban tham gia (TEST-40) — tối đa một phòng chủ trì. Nhân viên các phòng này xem được dự án (chỉ đọc).</summary>
    public List<ProjectDepartment> Departments { get; set; } = [];
}

/// <summary>
/// Phòng ban tham gia dự án (TEST-40, chủ dự án chốt 2026-11-12). Phòng ban thuộc module Organization — không FK chéo schema, tên tra qua IEmployeeDirectory.
/// Nhân viên có <c>DepartmentId</c> đúng phòng này (không tính phòng con) xem được dự án, chỉ đọc.
/// </summary>
[Audited]
public sealed class ProjectDepartment
{
    public Guid ProjectId { get; set; }
    public Guid DepartmentId { get; set; }
    /// <summary>Phòng chủ trì — tối đa một phòng / dự án.</summary>
    public bool IsLead { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class ProjectMember
{
    public Guid ProjectId { get; set; }
    public Guid EmployeeId { get; set; }
    public ProjectMemberRole Role { get; set; }
    public DateTimeOffset AddedAt { get; set; }
}

/// <summary>
/// Hợp đồng bán (module Sales) của dự án. Chủ dự án chốt 2026-11-08: một dự án có nhiều hợp đồng, một hợp đồng chỉ thuộc một dự án (unique ContractId).
/// Mốc nghiệm thu chỉ gắn được đợt thu của các hợp đồng này.
/// </summary>
public sealed class ProjectContract
{
    public Guid ProjectId { get; set; }
    public Guid ContractId { get; set; }
    public DateTimeOffset LinkedAt { get; set; }
}

/// <summary>
/// % thời gian một thành viên dành cho dự án trong một tháng (quản lý dự án đặt). Không có → mặc định (<see cref="EffortRules.DefaultPercent"/>).
/// Tháng đã chốt (<see cref="AllocationFreeze"/>) → chỉ dòng ở đây được tính (job ghi % mặc định thành dòng thật khi chốt).
/// </summary>
public sealed class Allocation
{
    public Guid ProjectId { get; set; }
    public Guid EmployeeId { get; set; }
    /// <summary>Ngày 1 của tháng.</summary>
    public DateOnly Month { get; set; }
    /// <summary>0–100, 2 chữ số thập phân (mặc định chia đều có thể lẻ, vd 33,33).</summary>
    public decimal Percent { get; set; }
}

/// <summary>
/// Tháng đã chốt phân bổ (<c>AllocationFreezeJob</c>, đầu tháng sau): % mặc định đã ghi thành dòng <see cref="Allocation"/> → thêm / bỏ thành viên về sau
/// không làm đổi ngày công / chi phí của tháng này. Sửa % tháng đã chốt: chỉ HR hoặc quyền Quản trị tài chính.
/// </summary>
/// <summary>
/// Giới hạn đội agent do quản trị viên đặt ở trang Hệ thống (TEST-36). Bảng một dòng (<see cref="SingletonId"/>); chưa có dòng → <see cref="AgentLimits.Default"/>.
/// </summary>
[Audited]
public sealed class AgentSettings
{
    public const int SingletonId = 1;
    public int Id { get; set; } = SingletonId;
    /// <summary>Số việc một tài khoản được tạo / ngày qua token AI.</summary>
    public int MaxBotTasksPerDay { get; set; }
    /// <summary>Số lần một việc qua tay bot liên tiếp (chưa có người thật xem) trước khi bot bị chặn trên việc đó.</summary>
    public int MaxBotStreak { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}

public sealed class AllocationFreeze
{
    /// <summary>Ngày 1 của tháng.</summary>
    public DateOnly Month { get; set; }
    public DateTimeOffset FrozenAt { get; set; }
}

/// <summary>
/// Mốc nghiệm thu. Gắn đợt thu (module Sales) → nghiệm thu xong thì đợt thu đến hạn. [Audited]: nghiệm thu / huỷ nghiệm thu có trong nhật ký hệ thống (TEST-278).
/// </summary>
[Audited]
public sealed class Milestone
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public int Order { get; set; }
    public required string Title { get; set; }
    public DateOnly? DueOn { get; set; }
    public MilestoneStatus Status { get; set; }
    public Guid? InstallmentId { get; set; }
    public DateOnly? AcceptedOn { get; set; }
    public string? AcceptedByName { get; set; }
    public string? Note { get; set; }
    /// <summary>Hạn đợt thu trước khi lần nghiệm thu kéo về ngày nghiệm thu — huỷ nghiệm thu trả lại (TEST-278). null = nghiệm thu không đổi hạn.</summary>
    public DateOnly? InstallmentDueBefore { get; set; }
    // Lần huỷ nghiệm thu gần nhất (TEST-278).
    public DateTimeOffset? UnacceptedAt { get; set; }
    public string? UnacceptedByName { get; set; }
    public string? UnacceptReason { get; set; }
}

/// <summary>Biên bản / ảnh nghiệm thu của mốc (TEST-277): chỉ lưu khoá S3 (<see cref="MilestoneFileRules.FileKey"/>). Xoá mốc → xoá dòng (cascade) + file S3.</summary>
public sealed class MilestoneAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MilestoneId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool IsImage { get; set; }
    public string UploadedByName { get; set; } = "";
    public DateTimeOffset UploadedAt { get; set; }
}

/// <summary>Vé tải lên tệp của mốc: đã xin presigned PUT nhưng chưa gắn vào mốc (quá 24 giờ → dọn cả file mồ côi, như <see cref="CommentUploadTicket"/>).</summary>
public sealed class MilestoneUploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MilestoneId { get; set; }
    public Guid UserId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class TaskItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    /// <summary>Số thứ tự trong dự án → mã {Mã dự án}-{n}.</summary>
    public int Number { get; set; }
    public required string Title { get; set; }
    /// <summary>Nội dung Markdown (hiển thị ở FE bằng react-markdown, không render HTML thô).</summary>
    public string? Description { get; set; }
    /// <summary>Link ảnh / video minh hoạ (http/https, tối đa <see cref="TaskRules.MaxMediaLinks"/>) — FE tự nhận dạng ảnh, video, YouTube.</summary>
    public List<string> MediaLinks { get; set; } = [];
    /// <summary>Cột trạng thái (<see cref="TaskColumn"/>) — "xong" = cột hoàn thành, ghi ở <see cref="CompletedAt"/>.</summary>
    public Guid ColumnId { get; set; }
    /// <summary>Thứ tự trong cột (số thực để chèn giữa không phải đánh lại).</summary>
    public double Rank { get; set; }
    public Guid? AssigneeEmployeeId { get; set; }
    public Guid? MilestoneId { get; set; }
    public DateOnly? DueOn { get; set; }
    public decimal? EstimateDays { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
    /// <summary>Tạo qua token AI / MCP (nhãn BOT).</summary>
    public bool CreatedByBot { get; set; }
    /// <summary>Có giá trị ⇔ việc đang ở cột hoàn thành (<see cref="TaskColumn.IsDone"/>) — dùng cho đếm xong / quá hạn / nhắc hạn.</summary>
    public DateTimeOffset? CompletedAt { get; set; }
    public DateTimeOffset? DueRemindedAt { get; set; }
}

/// <summary>
/// Cột trạng thái công việc của một dự án (chủ dự án chốt 2026-11-11): tên / màu / thứ tự tự do. Dự án mới có 4 cột mặc định (<see cref="TaskColumnRules.Defaults"/>).
/// Người giữ chức vụ có cờ "Quản lý trạng thái công việc" sửa được ở mọi dự án họ xem được. Luật: <see cref="TaskColumnRules"/>, quy trình: <see cref="TaskWorkflow"/>.
/// </summary>
public sealed class TaskColumn
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public required string Name { get; set; }
    /// <summary>Thứ tự trái → phải, 0-based, liên tục.</summary>
    public int Position { get; set; }
    /// <summary>Màu dạng #rrggbb.</summary>
    public string Color { get; set; } = TaskColumnRules.DefaultColor;
    /// <summary>Cột hoàn thành: việc ở đây tính là xong (không quá hạn, không nhắc, vào % tiến độ). Dự án luôn có ≥ 1 cột hoàn thành.</summary>
    public bool IsDone { get; set; }
    /// <summary>Cần người duyệt: chỉ quản lý dự án / HR chuyển việc vào cột này, hoặc kéo lùi việc ra khỏi cột (mở lại).</summary>
    public bool ApproverOnly { get; set; }
    /// <summary>"Đánh thức bot theo dõi" (TEST-178): việc chuyển vào đây (từ cột khác) → mọi bot theo dõi việc được đánh thức (<see cref="FollowerWakeRules"/>).
    /// Không đổi quyền chuyển việc.</summary>
    public bool WakeFollowers { get; set; }
    /// <summary>Bot được đánh thức ở cột này (TEST-184): Id nhân viên (không FK sang <c>org</c>). Rỗng = mọi bot theo dõi việc; có phần tử = chỉ bot vừa theo dõi việc
    /// vừa nằm trong danh sách (<see cref="FollowerWakeRules.BotTargets"/>). Tắt <see cref="WakeFollowers"/> thì xoá danh sách.</summary>
    public List<Guid> WakeBotIds { get; set; } = [];
    /// <summary>Hướng dẫn cho bot được đánh thức ở cột này (TEST-186, Markdown ≤ <see cref="TaskColumnRules.MaxGuide"/>): bot đọc qua <c>columnGuide</c> của get_task
    /// thay vì cả workGuide. Chỉ có hiệu lực khi <see cref="WakeFollowers"/> bật (<see cref="TaskColumnRules.ActiveGuide"/>); tắt thì giữ nguyên nội dung để bật lại không mất.</summary>
    public string? Guide { get; set; }
    /// <summary>"Việc sau được bắt đầu từ cột này" (TEST-199): việc trước tới cột này (dự án đi lần lượt: hoặc cột đứng sau) là "đủ" — việc đang chờ nó hết chờ,
    /// không cần tới cột hoàn thành (<see cref="DependencyRules.ReadyColumnIds"/>). Cột hoàn thành luôn tính là đủ.</summary>
    public bool UnblocksDependents { get; set; }
}

[JsonConverter(typeof(JsonStringEnumConverter<TaskActivityKind>))]
/// <summary>CommentDeleted (TEST-39): người viết tự xoá bình luận — không lưu nội dung đã xoá. Reviewer (TEST-161, đã bỏ ở TEST-178): lịch sử cũ đổi người review (from → to = họ tên) — chỉ còn để đọc / hiển thị.</summary>
public enum TaskActivityKind { Created = 0, Moved = 1, Assigned = 2, DueChanged = 3, Edited = 4, Depends = 5, CommentDeleted = 6, Follow = 7, Unfollow = 8, Reviewer = 9,
    /// <summary>Bot bị chặn vì chuỗi thao tác liên tiếp, đã báo quản lý dự án (TEST-182) — dấu chống báo lặp, không tính vào chuỗi.</summary>
    StreakBlocked = 10 }

/// <summary>Lịch sử một việc: tạo, chuyển trạng thái (kèm lý do khi lùi), đổi người, đổi hạn, sửa nội dung. Chỉ thêm. <see cref="ByBot"/> = làm qua token AI / MCP.</summary>
public sealed class TaskActivity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public TaskActivityKind Kind { get; set; }
    /// <summary>Giá trị trước / sau (trạng thái: tên enum; người: họ tên; hạn: yyyy-MM-dd).</summary>
    public string? From { get; set; }
    public string? To { get; set; }
    public string? Note { get; set; }
    public Guid? ActorEmployeeId { get; set; }
    public string ActorName { get; set; } = "";
    public bool ByBot { get; set; }
    public DateTimeOffset At { get; set; }
}

/// <summary>
/// Yêu cầu thay đổi (CR, giai đoạn 2b-2): phát sinh ngoài phạm vi. Quản lý dự án ghi ngày công ước tính (không nhập tiền).
/// Khách đồng ý → cộng ngày công vào ngân sách (nếu dự án có ngân sách); có tính tiền → báo người phụ trách hợp đồng + kế toán lập phụ lục (module Sales).
/// </summary>
[Audited]
public sealed class ChangeRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    /// <summary>Số thứ tự trong dự án → mã {Mã dự án}-CR{n}.</summary>
    public int Number { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public decimal? EstimateManDays { get; set; }
    public bool Billable { get; set; }
    public ChangeRequestStatus Status { get; set; }
    public DateOnly? SentOn { get; set; }
    public DateOnly? DecidedOn { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    /// <summary>Số ngày công đã cộng vào ngân sách khi khách đồng ý (null = không cộng — dự án không có ngân sách / CR không ước tính).</summary>
    public decimal? BudgetAddedManDays { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
    public DateTimeOffset? UpdatedAt { get; set; }
}

public sealed class TaskComment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public required string Content { get; set; }
    public Guid? AuthorEmployeeId { get; set; }
    public string AuthorName { get; set; } = "";
    /// <summary>Viết qua token AI / MCP (nhãn BOT).</summary>
    public bool ByBot { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Ảnh / tệp đính kèm (TEST-153) — xoá bình luận / việc thì xoá cả file trên S3.</summary>
    public List<CommentAttachment> Attachments { get; set; } = [];
    /// <summary>Gửi qua link tải lên từ thiết bị khác (TEST-175, <see cref="CommentUploadLink"/>) — nhãn "Qua link tải lên"; null = web / AI.</summary>
    public Guid? UploadLinkId { get; set; }
    /// <summary>IP của lần tải qua link (tra soát, không hiện công khai).</summary>
    public string? ClientIp { get; set; }
    /// <summary>User-Agent của lần tải qua link (tra soát, không hiện công khai).</summary>
    public string? UserAgent { get; set; }
}

/// <summary>Tệp đính kèm bình luận việc (TEST-153): chỉ lưu khoá S3 (<see cref="CommentFileRules.FileKey"/>), không lưu nội dung.</summary>
public sealed class CommentAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CommentId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool IsImage { get; set; }
}

/// <summary>Vé tải lên tệp bình luận: đã xin presigned PUT nhưng chưa gắn vào bình luận nào (quá 24 giờ → dọn cả file mồ côi).</summary>
public sealed class CommentUploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public bool ByBot { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Vé xin qua link tải lên (TEST-175) — chỉ dùng được khi gửi qua đúng link đó.</summary>
    public Guid? UploadLinkId { get; set; }
}

/// <summary>
/// Link tải tệp từ thiết bị khác cho bình luận việc (TEST-175): trang công khai <c>/u/{token}</c>, không cần đăng nhập. Gắn cố định với người tạo
/// (<see cref="UserId"/>, bình luận đứng tên họ) và việc. DB chỉ giữ SHA-256 của token (<see cref="UploadLinkRules"/>).
/// </summary>
public sealed class CommentUploadLink
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Số tệp đã gửi qua link (giới hạn <see cref="UploadLinkRules.MaxFilesPerLink"/>).</summary>
    public int FileCount { get; set; }
}

/// <summary>
/// Việc <see cref="TaskId"/> chờ việc <see cref="DependsOnId"/> xong (cùng dự án, không vòng). Việc chờ xong hết → báo người làm
/// (chuông + webhook — đội agent tự chuyền việc). Bot không bắt đầu việc còn chờ (<see cref="DependencyRules"/>).
/// </summary>
public sealed class TaskDependency
{
    public Guid TaskId { get; set; }
    public Guid DependsOnId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Người theo dõi việc (TEST-160): thành viên dự án (người hoặc bot) muốn biết diễn biến của việc không giao cho mình — vd bot review, bot DevOps.
/// Người review cũng là người theo dõi (TEST-178 bỏ trường người review). Bot theo dõi được đánh thức khi việc vào cột "Đánh thức bot theo dõi" (<see cref="FollowerWakeRules"/>);
/// người theo dõi là người thật không có chuông riêng. Chỉ lưu Id nhân viên (không FK sang schema org). Xoá việc → xoá theo (cascade).
/// </summary>
public sealed class TaskFollower
{
    public Guid TaskId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Trang sổ tay dự án (wiki, TEST-215): Markdown lưu DB, theo cây (<see cref="ParentId"/> null = gốc, sâu ≤ <see cref="WikiRules.MaxDepth"/>).
/// Mỗi lần lưu có thay đổi → <see cref="Version"/> + 1 và thêm một dòng <see cref="WikiPageVersion"/> (giữ mọi phiên bản). Xoá mềm (<see cref="DeletedAt"/>).
/// Quyền: <see cref="WikiRules"/>.
/// </summary>
public sealed class WikiPage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public Guid? ParentId { get; set; }
    public required string Title { get; set; }
    /// <summary>Tóm tắt một dòng (mục lục cho agent) — có thể trống.</summary>
    public string? Summary { get; set; }
    public string Content { get; set; } = "";
    public int Version { get; set; }
    /// <summary>Thứ tự trong cùng cha (0, 1, 2…).</summary>
    public int Position { get; set; }
    /// <summary>Khoá: chỉ quản lý dự án / HR (trên web) sửa được.</summary>
    public bool Locked { get; set; }
    public string? LockedByName { get; set; }
    public DateTimeOffset? LockedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
    public bool CreatedByBot { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid? UpdatedByEmployeeId { get; set; }
    public string UpdatedByName { get; set; } = "";
    /// <summary>Lần lưu gần nhất qua token AI / MCP (nhãn BOT).</summary>
    public bool UpdatedByBot { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
}

/// <summary>Một phiên bản của trang sổ tay (chỉ thêm). Phiên bản 1 = lúc tạo; khôi phục bản cũ = thêm phiên bản mới có nội dung cũ.</summary>
public sealed class WikiPageVersion
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PageId { get; set; }
    public int Version { get; set; }
    public required string Title { get; set; }
    public string? Summary { get; set; }
    public string Content { get; set; } = "";
    public DateTimeOffset EditedAt { get; set; }
    public Guid? EditedByEmployeeId { get; set; }
    public string EditedByName { get; set; } = "";
    public bool EditedByBot { get; set; }
    /// <summary>Ghi chú lần sửa (tuỳ chọn, ≤ <see cref="WikiRules.MaxNote"/>).</summary>
    public string? Note { get; set; }
}

/// <summary>
/// Lần cuối MỘT nhân viên "làm việc" trong MỘT dự án (TEST-275): tạo / sửa / xoá / chuyển việc, sửa việc phải chờ, thêm / xoá bình luận — kể cả qua token AI
/// (đúng tài khoản thực hiện). Danh sách dự án xếp dự án làm gần nhất lên đầu, mỗi người một thứ tự. Ghi bằng upsert (<c>ProjectRecents.TouchAsync</c>).
/// </summary>
public sealed class ProjectRecent
{
    public Guid EmployeeId { get; set; }
    public Guid ProjectId { get; set; }
    public DateTimeOffset LastWorkedAt { get; set; }
}

/// <summary>
/// Tuỳ chọn giao diện sổ tay của MỘT người ở MỘT dự án (mục lục bên trái / phải, thu gọn). Khoá (ProjectId, UserId) — UserId là tài khoản đăng nhập
/// (admin không có hồ sơ nhân viên vẫn lưu được). Không phải dữ liệu nghiệp vụ, không có quyền riêng: ai xem được dự án thì lưu được của mình.
/// </summary>
public sealed class WikiViewPref
{
    public Guid ProjectId { get; set; }
    public Guid UserId { get; set; }
    /// <summary><see cref="WikiTocSides"/>: "left" | "right".</summary>
    public string TocSide { get; set; } = WikiTocSides.Right;
    public bool TocCollapsed { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class WikiTocSides
{
    public const string Left = "left";
    public const string Right = "right";
    public static bool IsValid(string? v) => v is Left or Right;
}

/// <summary>
/// Link chia sẻ công khai sổ tay cho người ngoài, có thời hạn (TEST-228). Phạm vi (TEST-230): toàn bộ sổ tay hoặc các trang được chọn
/// (<see cref="WikiSharePage"/>). Luôn hiện bản mới nhất.
/// DB chỉ giữ SHA-256 của token (<see cref="WikiShareRules"/>); mật khẩu tuỳ chọn lưu dạng băm (PasswordHasher). Thu hồi = <see cref="RevokedAt"/>.
/// </summary>
[Audited]
public sealed class WikiShareLink
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    /// <summary><see cref="WikiShareRules.ScopeAll"/> (toàn bộ sổ tay, kể cả trang tạo sau) | <see cref="WikiShareRules.ScopePages"/> (trang được chọn).</summary>
    public string Scope { get; set; } = WikiShareRules.ScopePages;
    /// <summary>Trang gốc của link kiểu cũ (TEST-228). Không dùng nữa — migration TEST-230 đã chép sang <see cref="WikiSharePage"/>; link mới để null.</summary>
    public Guid? RootPageId { get; set; }
    /// <summary>Nhãn nội bộ (vd "Gửi khách duyệt bản nháp").</summary>
    public string? Label { get; set; }
    /// <summary>Tên người nhận — hiện trên trang công khai ("Gửi tới …").</summary>
    public string? RecipientName { get; set; }
    public required string TokenHash { get; set; }
    public string? PasswordHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string? RevokedByName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Tài khoản tạo link (nhận thông báo khi link được mở).</summary>
    public Guid CreatedByUserId { get; set; }
    public string CreatedByName { get; set; } = "";
    public int ViewCount { get; set; }
    public DateTimeOffset? LastViewedAt { get; set; }
    /// <summary>Lần báo người tạo gần nhất — báo tối đa 1 lần / giờ / link.</summary>
    public DateTimeOffset? LastNotifiedAt { get; set; }
}

/// <summary>Trang được chọn của link phạm vi "pages" (TEST-230). <see cref="IncludeChildren"/> = kèm cả cây con, gồm trang con tạo sau.</summary>
public sealed class WikiSharePage
{
    public Guid LinkId { get; set; }
    public Guid PageId { get; set; }
    public bool IncludeChildren { get; set; }
}

/// <summary>Nhật ký mở link chia sẻ sổ tay (chỉ thêm): thời điểm, IP, trình duyệt. Xoá link → xoá theo (cascade).</summary>
public sealed class WikiShareView
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid LinkId { get; set; }
    public DateTimeOffset At { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
}
