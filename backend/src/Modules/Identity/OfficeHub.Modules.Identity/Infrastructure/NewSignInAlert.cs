using System.Globalization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Notification.Contracts;

namespace OfficeHub.Modules.Identity.Infrastructure;

internal sealed class NewSignInAlert(INotifier notifier, IOptions<OfficeSettings> office, ILogger<NewSignInAlert> log)
{
    public async Task SendAsync(Guid userId, SessionStart session)
    {
        try
        {
            var at = TimeZoneInfo.ConvertTime(session.SignedInAt, TimeZoneInfo.FindSystemTimeZoneById(office.Value.TimeZone));
            var device = string.Join(" · ", new[] { session.Browser, session.Os }.Where(x => x is not null));
            if (device.Length == 0) device = "Thiết bị không xác định";
            var ip = session.Ip is null ? "" : $" (IP {session.Ip})";
            await notifier.NotifyAsync(new NotificationRequest([userId], NotificationCategories.NewDeviceSignIn, "Đăng nhập trên thiết bị mới",
                string.Create(CultureInfo.InvariantCulture,
                    $"{device}{ip} vừa đăng nhập vào tài khoản của bạn lúc {at:HH:mm} ngày {at:dd/MM/yyyy} (giờ Việt Nam). ") +
                "Không phải bạn? Đăng xuất thiết bị đó và đổi mật khẩu.",
                NotificationTarget.Page("profile", ("section", "sessions"))), CancellationToken.None);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Không gửi được thông báo đăng nhập thiết bị mới cho {UserId}", userId);
        }
    }
}
