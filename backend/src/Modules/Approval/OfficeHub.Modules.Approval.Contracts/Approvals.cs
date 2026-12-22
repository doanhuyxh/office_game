namespace OfficeHub.Modules.Approval.Contracts;

public static class ApprovalTypes
{
    public const string Leave = "leave";
    public const string AttendanceCorrection = "attendance_correction";
    public const string Overtime = "overtime";
    public const string DocumentPublish = "document_publish";
    public const string ExpenseRequest = "expense_request";
    public const string QuoteDiscount = "quote_discount";
}

public enum ApprovalStepKind { Manager = 0, Hr = 1, Finance = 2 }

public sealed record ApprovalSubmission(
    string Type,
    Guid SubjectId,
    Guid RequesterEmployeeId,
    string Title,
    string Summary,
    IReadOnlyList<ApprovalStepKind> Steps);

public interface IApprovalService
{
    Task<Guid> SubmitAsync(ApprovalSubmission submission, CancellationToken ct = default);
}

public interface IApprovalHandler
{
    string Type { get; }
    Task OnApprovedAsync(Guid subjectId, CancellationToken ct);
    Task OnRejectedAsync(Guid subjectId, string? comment, CancellationToken ct);
    Task OnCancelledAsync(Guid subjectId, CancellationToken ct);
}
