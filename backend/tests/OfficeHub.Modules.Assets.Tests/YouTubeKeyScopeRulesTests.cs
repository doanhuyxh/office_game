using OfficeHub.Modules.Assets.Contracts;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Tests;

/// <summary>Dò quyền hạn của khoá YouTube (TEST-299): phân loại phản hồi Google theo ErrorInfo.reason + nhận xét bảo mật.</summary>
public class YouTubeKeyScopeRulesTests
{
    private static string GoogleError(int code, string reason, string status = "PERMISSION_DENIED") => $$$"""
        {"error":{"code":{{{code}}},"message":"x","status":"{{{status}}}","details":[
          {"@type":"type.googleapis.com/google.rpc.LocalizedMessage","locale":"en-US","message":"x"},
          {"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"{{{reason}}}","domain":"googleapis.com","metadata":{"service":"s"}}]}}
        """;

    [Theory]
    [InlineData(200)]
    [InlineData(204)]
    public void Success_is_allowed(int status) =>
        Assert.Equal(YouTubeKeyProbeStatus.Allowed, YouTubeKeyScopeRules.Classify(status, """{"models":[]}"""));

    [Theory]
    [InlineData("API_KEY_SERVICE_BLOCKED", YouTubeKeyProbeStatus.KeyBlocked)]
    [InlineData("SERVICE_DISABLED", YouTubeKeyProbeStatus.ServiceDisabled)]
    [InlineData("API_KEY_IP_ADDRESS_BLOCKED", YouTubeKeyProbeStatus.IpBlocked)]
    [InlineData("API_KEY_HTTP_REFERRER_BLOCKED", YouTubeKeyProbeStatus.RefererBlocked)]
    [InlineData("API_KEY_ANDROID_APP_BLOCKED", YouTubeKeyProbeStatus.AppBlocked)]
    [InlineData("API_KEY_IOS_APP_BLOCKED", YouTubeKeyProbeStatus.AppBlocked)]
    [InlineData("RATE_LIMIT_EXCEEDED", YouTubeKeyProbeStatus.Unknown)]
    [InlineData("RESOURCE_QUOTA_EXCEEDED", YouTubeKeyProbeStatus.Unknown)]
    [InlineData("API_KEY_INVALID", YouTubeKeyProbeStatus.Unknown)]
    [InlineData("SOMETHING_NEW", YouTubeKeyProbeStatus.Unknown)]
    public void Classifies_by_error_info_reason(string reason, YouTubeKeyProbeStatus expected) =>
        Assert.Equal(expected, YouTubeKeyScopeRules.Classify(403, GoogleError(403, reason)));

    [Fact]
    public void Reason_wins_over_http_status()
    {
        // Cùng 403 nhưng reason khác → kết quả khác; không phân loại theo mã HTTP.
        Assert.Equal(YouTubeKeyProbeStatus.KeyBlocked, YouTubeKeyScopeRules.Classify(400, GoogleError(400, "API_KEY_SERVICE_BLOCKED")));
        Assert.Equal(YouTubeKeyProbeStatus.Unknown, YouTubeKeyScopeRules.Classify(403, """{"error":{"code":403,"errors":[{"reason":"forbidden"}]}}"""));
    }

    [Theory]
    [InlineData(null, null)]          // mạng / quá giờ
    [InlineData(503, "<html>Service Unavailable</html>")] // body không phải JSON
    [InlineData(500, "")]
    [InlineData(403, "[1,2]")]
    [InlineData(403, """{"error":"denied"}""")]
    [InlineData(403, """{"error":{"details":[{"reason":"API_KEY_SERVICE_BLOCKED"}]}}""")] // thiếu @type ErrorInfo
    public void Network_errors_and_bad_bodies_are_unknown(int? status, string? body) =>
        Assert.Equal(YouTubeKeyProbeStatus.Unknown, YouTubeKeyScopeRules.Classify(status, body));

    [Fact]
    public void Probe_list_is_fixed_google_hosts_without_key_in_url()
    {
        Assert.NotEmpty(YouTubeKeyScopeRules.Probes);
        Assert.All(YouTubeKeyScopeRules.Probes, p =>
        {
            var u = new Uri(p.Url);
            Assert.Equal("https", u.Scheme);
            Assert.EndsWith(".googleapis.com", u.Host);
            Assert.DoesNotContain("key=", u.Query, StringComparison.OrdinalIgnoreCase);
        });
        Assert.Equal(YouTubeKeyScopeRules.Probes.Count, YouTubeKeyScopeRules.Probes.Select(p => p.Id).Distinct().Count());
        Assert.DoesNotContain(YouTubeKeyScopeRules.Probes, p => p.Id == YouTubeKeyScopeRules.YouTubeId);
    }

    private static YouTubeKeyScope Assess(params YouTubeKeyProbeStatus[] others) =>
        YouTubeKeyScopeRules.Assess([YouTubeKeyScopeRules.YouTubeRow(),
            .. others.Select((s, i) => YouTubeKeyScopeRules.Row(new($"api{i}", $"API {i}", $"https://x{i}.googleapis.com/v1/a", "a.list",
                new Dictionary<string, string>()), s))]);

    [Fact]
    public void Extra_allowed_api_warns_with_names()
    {
        var r = Assess(YouTubeKeyProbeStatus.Allowed, YouTubeKeyProbeStatus.KeyBlocked, YouTubeKeyProbeStatus.Allowed);
        Assert.Equal("warning", r.Verdict);
        Assert.Contains("API 0", r.Summary);
        Assert.Contains("API 2", r.Summary);
        Assert.DoesNotContain("API 1", r.Summary);
        Assert.Contains("chỉ còn YouTube Data API v3", r.Summary);
    }

    [Fact]
    public void Warning_even_when_some_unknown_or_disabled() =>
        Assert.Equal("warning", Assess(YouTubeKeyProbeStatus.Unknown, YouTubeKeyProbeStatus.ServiceDisabled, YouTubeKeyProbeStatus.Allowed).Verdict);

    [Fact]
    public void All_blocked_by_key_is_ok()
    {
        var r = Assess(YouTubeKeyProbeStatus.KeyBlocked, YouTubeKeyProbeStatus.KeyBlocked);
        Assert.Equal("ok", r.Verdict);
        Assert.Equal("Không phát hiện quyền thừa trong các API đã thử", r.Summary);
    }

    [Fact]
    public void Service_disabled_is_not_reported_as_restricted()
    {
        var r = Assess(YouTubeKeyProbeStatus.KeyBlocked, YouTubeKeyProbeStatus.ServiceDisabled);
        Assert.Equal("info", r.Verdict);
        Assert.Contains("chưa kết luận", r.Summary);
        Assert.Contains(r.Notes, n => n.Contains("API 1") && n.Contains("chưa bật"));
        Assert.Contains(r.Apis, a => a.Status == YouTubeKeyProbeStatus.ServiceDisabled && a.Note!.Contains("Không phải khoá bị giới hạn"));
    }

    [Fact]
    public void Unknown_is_not_guessed()
    {
        var r = Assess(YouTubeKeyProbeStatus.KeyBlocked, YouTubeKeyProbeStatus.Unknown);
        Assert.Equal("info", r.Verdict);
        Assert.Contains(r.Notes, n => n.Contains("API 1") && n.Contains("không xác định"));
    }

    [Theory]
    [InlineData(YouTubeKeyProbeStatus.Allowed)]
    [InlineData(YouTubeKeyProbeStatus.KeyBlocked)]
    [InlineData(YouTubeKeyProbeStatus.ServiceDisabled)]
    public void Ip_restriction_is_always_undetermined_with_console_link(YouTubeKeyProbeStatus s)
    {
        var r = Assess(s);
        Assert.Contains(r.Notes, n => n.Contains("không xác định được từ đây"));
        Assert.Equal("https://console.cloud.google.com/apis/credentials", r.ConsoleUrl);
        Assert.Equal(YouTubeKeyScopeRules.YouTubeId, r.Apis[0].Api);
        Assert.Equal(YouTubeKeyProbeStatus.Allowed, r.Apis[0].Status);
    }

    [Fact]
    public void Every_status_has_a_text_label()
    {
        foreach (var s in Enum.GetValues<YouTubeKeyProbeStatus>()) Assert.False(string.IsNullOrWhiteSpace(YouTubeKeyScopeRules.Label(s)));
    }
}
