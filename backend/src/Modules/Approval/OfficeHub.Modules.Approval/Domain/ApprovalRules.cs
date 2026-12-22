using OfficeHub.Modules.Approval.Contracts;

namespace OfficeHub.Modules.Approval.Domain;

public enum DecisionRight { None, Approver, Delegate, Admin, Hr, Finance }

public sealed record DeciderContext(Guid? EmployeeId, bool IsHr, bool IsAdmin, IReadOnlySet<Guid> DelegatedBy, bool IsFinanceApprover = false,
    Guid? UserId = null);

public static class ApprovalRules
{
    public const int CommentMaxLength = 1000;

    public static string? CommentError(string? comment) =>
        comment is not null && comment.Trim().Length > CommentMaxLength ? $"Ghi chú tối đa {CommentMaxLength} ký tự" : null;

    public static ApprovalStep? CurrentStep(ApprovalRequest r) =>
        r.Status == RequestStatus.Pending ? r.Steps.OrderBy(s => s.Order).FirstOrDefault(s => s.Status == StepStatus.Pending) : null;

    public static DecisionRight Right(ApprovalRequest r, DeciderContext a)
    {
        if (CurrentStep(r) is not { } step) return DecisionRight.None;
        if (a.EmployeeId is { } me && me == r.RequesterEmployeeId) return DecisionRight.None;
        if (!a.IsAdmin && a.UserId is { } uid && DecidedEarlierStep(r, uid)) return DecisionRight.None;
        if (step.Kind == ApprovalStepKind.Hr) return a.IsHr ? DecisionRight.Hr : DecisionRight.None;
        if (step.Kind == ApprovalStepKind.Finance) return a.IsFinanceApprover ? DecisionRight.Finance : DecisionRight.None;
        if (step.ApproverEmployeeId is { } approver)
        {
            if (a.EmployeeId == approver) return DecisionRight.Approver;
            if (a.DelegatedBy.Contains(approver)) return DecisionRight.Delegate;
        }
        return a.IsAdmin ? DecisionRight.Admin : DecisionRight.None;
    }

    public static bool CanDecide(ApprovalRequest r, DeciderContext a) => Right(r, a) != DecisionRight.None;

    public static bool DecidedEarlierStep(ApprovalRequest r, Guid userId) =>
        r.Steps.Any(s => s.Status == StepStatus.Approved && s.DecidedByUserId == userId);
}

public enum DelegationStatus { Upcoming, Active, Expired, Revoked }

public static class DelegationRules
{
    public const int MaxDays = 90;
    public const int NoteMaxLength = 500;

    public static DelegationStatus Status(ApprovalDelegation d, DateOnly today) =>
        d.RevokedAt is not null ? DelegationStatus.Revoked
        : today < d.FromDate ? DelegationStatus.Upcoming
        : today > d.ToDate ? DelegationStatus.Expired
        : DelegationStatus.Active;

    public static bool IsActiveOn(ApprovalDelegation d, DateOnly day) => d.RevokedAt is null && d.FromDate <= day && day <= d.ToDate;

    public static bool Blocks(ApprovalDelegation d, DateOnly today) => d.RevokedAt is null && d.ToDate >= today;

    public static List<(string Field, string Message)> Validate(Guid delegatorId, Guid delegateId, DateOnly from, DateOnly to, DateOnly today,
        bool delegateActive, bool delegateHasAccount, IEnumerable<ApprovalDelegation> existing, string? note = null)
    {
        var e = new List<(string, string)>();
        if (delegateId == Guid.Empty) e.Add(("delegateEmployeeId", "Chọn người được uỷ quyền"));
        else if (delegateId == delegatorId) e.Add(("delegateEmployeeId", "Không thể uỷ quyền cho chính mình"));
        else if (!delegateActive) e.Add(("delegateEmployeeId", "Người được uỷ quyền phải là nhân viên đang làm việc"));
        else if (!delegateHasAccount) e.Add(("delegateEmployeeId", "Người được uỷ quyền chưa có tài khoản đăng nhập"));

        if (to < from) e.Add(("toDate", "Ngày kết thúc phải từ ngày bắt đầu trở đi"));
        else if (to < today) e.Add(("toDate", "Không tạo uỷ quyền cho khoảng ngày đã qua"));
        else if (to.DayNumber - from.DayNumber + 1 > MaxDays) e.Add(("toDate", $"Uỷ quyền tối đa {MaxDays} ngày"));
        else if (existing.Where(d => Blocks(d, today)).FirstOrDefault(d => d.FromDate <= to && from <= d.ToDate) is { } clash)
            e.Add(("fromDate", $"Trùng thời gian với uỷ quyền {clash.FromDate:dd/MM/yyyy}–{clash.ToDate:dd/MM/yyyy} đang có"));

        if (note is { Length: > NoteMaxLength }) e.Add(("note", $"Ghi chú tối đa {NoteMaxLength} ký tự"));
        return e;
    }
}
