using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.BuildingBlocks.Email;

public interface IEmailSender
{
    Task SendAsync(string toEmail, string toName, string subject, string htmlBody, CancellationToken ct = default);
}

public sealed class SmtpEmailSender(RuntimeConfig config) : IEmailSender
{
    public static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(15);

    public async Task SendAsync(string toEmail, string toName, string subject, string htmlBody, CancellationToken ct = default)
    {
        var _cfg = config.Smtp;
        var msg = new MimeMessage();
        msg.From.Add(new MailboxAddress(_cfg.FromName, _cfg.FromEmail));
        msg.To.Add(new MailboxAddress(toName, toEmail));
        msg.Subject = subject;
        msg.Body = new BodyBuilder { HtmlBody = htmlBody }.ToMessageBody();

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(SendTimeout);
        using var client = new SmtpClient
        {
            Timeout = (int)SendTimeout.TotalMilliseconds,
            CheckCertificateRevocation = _cfg.CheckCertificateRevocation,
        };
        var security = _cfg.UseSsl ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTlsWhenAvailable;
        await client.ConnectAsync(_cfg.Host, _cfg.Port, security, timeout.Token);
        if (!string.IsNullOrEmpty(_cfg.Username))
            await client.AuthenticateAsync(_cfg.Username, _cfg.Password ?? "", timeout.Token);
        await client.SendAsync(msg, timeout.Token);
        await client.DisconnectAsync(true, timeout.Token);
    }
}
