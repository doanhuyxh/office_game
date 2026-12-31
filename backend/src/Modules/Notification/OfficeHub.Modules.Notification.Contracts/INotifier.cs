namespace OfficeHub.Modules.Notification.Contracts;

public interface INotifier
{
    Task NotifyAsync(NotificationRequest request, CancellationToken ct = default);
}

public sealed record NotificationRequest(
    IReadOnlyCollection<Guid> RecipientUserIds,
    string Category,
    string Title,
    string Body,
    NotificationTarget Target,
    bool SendEmail = true);

public static class NotificationCategories
{
    public const string ApprovalRequested = "approval_requested";
    public const string ApprovalApproved = "approval_approved";
    public const string ApprovalRejected = "approval_rejected";
    public const string ApprovalCancelled = "approval_cancelled";
    public const string ApprovalDelegation = "approval_delegation";
    public const string ContractExpiring = "contract_expiring";
    public const string ProbationEnding = "probation_ending";
    public const string MeetingInvited = "meeting_invited";
    public const string MeetingCancelled = "meeting_cancelled";
    public const string AttendanceReminder = "attendance_reminder";
    public const string PayslipReady = "payslip_ready";
    public const string ContractSignRequested = "contract_sign_requested";
    public const string ContractSigned = "contract_signed";
    public const string ProfileChangeRequested = "profile_change_requested";
    public const string ProfileChangeApproved = "profile_change_approved";
    public const string ProfileChangeRejected = "profile_change_rejected";
    public const string DocumentRetention = "document_retention";
    public const string DocumentHandover = "document_handover";
    public const string ProjectMemberAdded = "project_member_added";
    public const string AccountSecurity = "account_security";
    public const string NewDeviceSignIn = "new_device_sign_in";
    public const string NewsPublished = "news_published";
    public const string NewsComment = "news_comment";
    public const string NewsMention = "news_mention";
    public const string NewsModerated = "news_moderated";
    public const string AssetAssigned = "asset_assigned";
    public const string AssetReturned = "asset_returned";
    public const string AssetExpiring = "asset_expiring";
    public const string AssetOffboarding = "asset_offboarding";
    public const string AssetReview = "asset_review";
    public const string SocialPost = "social_post";
    public const string ExpenseReady = "expense_ready";
    public const string ExpensePaid = "expense_paid";
    public const string ReceivableDue = "receivable_due";
    public const string CustomerFollowUp = "customer_follow_up";
    public const string CustomerReturned = "customer_returned";
    public const string CustomerInbound = "customer_inbound";
    public const string ProjectTask = "project_task";
    public const string WikiShareViewed = "wiki_share_viewed";
    public const string ChangeRequestApproved = "change_request_approved";
    public const string AiAlert = "ai_alert";
}
