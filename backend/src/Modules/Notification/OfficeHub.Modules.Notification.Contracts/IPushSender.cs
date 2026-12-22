namespace OfficeHub.Modules.Notification.Contracts;

public interface IPushSender
{
    Task PushAsync(IEnumerable<Guid> recipientUserIds, string title, string body, NotificationTarget target, CancellationToken ct = default);

    Task<(bool Ok, string Message)> DryRunAsync(CancellationToken ct = default);
}
