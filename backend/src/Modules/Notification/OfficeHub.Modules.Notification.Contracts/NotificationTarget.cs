namespace OfficeHub.Modules.Notification.Contracts;

public sealed record NotificationTarget(string Type, Guid? Id = null, IReadOnlyDictionary<string, string>? Params = null)
{
    public const string KeyParam = "key";

    public string? Param(string name) => Params is not null && Params.TryGetValue(name, out var v) ? v : null;

    private static Dictionary<string, string> P(params (string Key, object? Value)[] items)
    {
        var d = new Dictionary<string, string>();
        foreach (var (k, v) in items)
            if (v is not null && v.ToString() is { Length: > 0 } s) d[k] = s;
        return d;
    }

    private static NotificationTarget Of(string type, Guid id, params (string, object?)[] ps)
    {
        var d = P(ps);
        return new(type, id, d.Count == 0 ? null : d);
    }

    public static NotificationTarget ProjectTask(Guid projectId, Guid taskId, Guid? commentId = null) =>
        Of(NotificationTargetTypes.ProjectTask, taskId, ("projectId", projectId), ("commentId", commentId));

    public static NotificationTarget Project(Guid projectId, string? tab = null) => Of(NotificationTargetTypes.Project, projectId, ("tab", tab));

    public static NotificationTarget WikiShare(Guid projectId, Guid shareId, Guid? pageId = null) =>
        Of(NotificationTargetTypes.WikiShare, shareId, ("projectId", projectId), ("pageId", pageId));

    public static NotificationTarget ApprovalRequest(Guid requestId) => Of(NotificationTargetTypes.ApprovalRequest, requestId);
    public static NotificationTarget ApprovalDelegation(Guid delegationId) => Of(NotificationTargetTypes.ApprovalDelegation, delegationId);
    public static NotificationTarget ChatConversation(Guid conversationId, Guid? messageId = null) =>
        Of(NotificationTargetTypes.ChatConversation, conversationId, ("messageId", messageId));
    public static NotificationTarget NewsPost(Guid postId, Guid? commentId = null) => Of(NotificationTargetTypes.NewsPost, postId, ("commentId", commentId));
    public static NotificationTarget MeetingBooking(Guid bookingId) => Of(NotificationTargetTypes.MeetingBooking, bookingId);
    public static NotificationTarget LaborContract(Guid contractId) => Of(NotificationTargetTypes.LaborContract, contractId);
    public static NotificationTarget Payslip(Guid payslipId) => Of(NotificationTargetTypes.Payslip, payslipId);
    public static NotificationTarget AssetDevice(Guid deviceId) => Of(NotificationTargetTypes.AssetDevice, deviceId);
    public static NotificationTarget AssetService(Guid serviceId) => Of(NotificationTargetTypes.AssetService, serviceId);
    public static NotificationTarget AssetReview(Guid reviewId) => Of(NotificationTargetTypes.AssetReview, reviewId);
    public static NotificationTarget AssetHandover(Guid handoverId) => Of(NotificationTargetTypes.AssetHandover, handoverId);

    public static NotificationTarget Employee(Guid employeeId, string? view = null) => Of(NotificationTargetTypes.Employee, employeeId, ("view", view));

    public static NotificationTarget SocialAccount(Guid accountId, string? view = null) => Of(NotificationTargetTypes.SocialAccount, accountId, ("view", view));
    public static NotificationTarget SocialPost(Guid postId) => Of(NotificationTargetTypes.SocialPost, postId);
    public static NotificationTarget YoutubeChannel(Guid accountId) => Of(NotificationTargetTypes.YoutubeChannel, accountId);
    public static NotificationTarget DocumentAsset(Guid assetId) => Of(NotificationTargetTypes.DocumentAsset, assetId);
    public static NotificationTarget ExpenseRequest(Guid expenseId) => Of(NotificationTargetTypes.ExpenseRequest, expenseId);
    public static NotificationTarget SalesCustomer(Guid customerId) => Of(NotificationTargetTypes.SalesCustomer, customerId);
    public static NotificationTarget SalesContract(Guid contractId, Guid customerId) =>
        Of(NotificationTargetTypes.SalesContract, contractId, ("customerId", customerId));
    public static NotificationTarget SalesReceivable(Guid installmentId, Guid contractId) =>
        Of(NotificationTargetTypes.SalesReceivable, installmentId, ("contractId", contractId));

    public static NotificationTarget ProfileChangeRequest(Guid requestId, string? view = null) =>
        Of(NotificationTargetTypes.ProfileChangeRequest, requestId, ("view", view));

    public static NotificationTarget Page(string key, params (string Name, string Value)[] query)
    {
        var d = new Dictionary<string, string> { [KeyParam] = key };
        foreach (var (n, v) in query) d[n] = v;
        return new(NotificationTargetTypes.Page, null, d);
    }
}

public static class NotificationTargetTypes
{
    public const string ProjectTask = "project_task";
    public const string Project = "project";
    public const string WikiShare = "wiki_share";
    public const string ApprovalRequest = "approval_request";
    public const string ApprovalDelegation = "approval_delegation";
    public const string ChatConversation = "chat_conversation";
    public const string NewsPost = "news_post";
    public const string MeetingBooking = "meeting_booking";
    public const string LaborContract = "labor_contract";
    public const string Payslip = "payslip";
    public const string AssetDevice = "asset_device";
    public const string AssetService = "asset_service";
    public const string AssetReview = "asset_review";
    public const string AssetHandover = "asset_handover";
    public const string Employee = "employee";
    public const string SocialAccount = "social_account";
    public const string SocialPost = "social_post";
    public const string YoutubeChannel = "youtube_channel";
    public const string DocumentAsset = "document_asset";
    public const string ExpenseRequest = "expense_request";
    public const string SalesCustomer = "sales_customer";
    public const string SalesContract = "sales_contract";
    public const string SalesReceivable = "sales_receivable";
    public const string ProfileChangeRequest = "profile_change_request";
    public const string Page = "page";
}
