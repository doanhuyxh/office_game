using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Tests;

public sealed class NewSignInRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 31, 3, 0, 0, TimeSpan.Zero);

    private static SessionStart Start(bool others, bool known) => new(Guid.CreateVersion7(), "Chrome 131", "Windows", "10.0.0.1", Now, others, known);

    [Theory]
    [InlineData(true, false, true)]
    [InlineData(false, false, true)]
    [InlineData(true, true, true)]
    [InlineData(false, true, false)]
    public void Alerts_when_another_session_is_active_or_device_is_new(bool others, bool known, bool expected) =>
        Assert.Equal(expected, SessionRules.ShouldAlertNewSignIn(false, Now.AddDays(-1), Start(others, known)));

    [Fact]
    public void Skips_first_login_and_bots()
    {
        Assert.False(SessionRules.ShouldAlertNewSignIn(false, null, Start(true, false)));
        Assert.False(SessionRules.ShouldAlertNewSignIn(true, Now.AddDays(-1), Start(true, false)));
    }

    [Theory]
    [InlineData("Chrome 131", "Chrome 132", true)]
    [InlineData("Claude Code 2.1", "Claude Code 2.4", true)]
    [InlineData("Chrome 131", "Edge 131", false)]
    public void Device_key_ignores_browser_version(string a, string b, bool same) =>
        Assert.Equal(same, SessionRules.DeviceKey(a, "Windows") == SessionRules.DeviceKey(b, "Windows"));

    [Fact]
    public void Device_key_includes_os() => Assert.NotEqual(SessionRules.DeviceKey("Safari 18.1", "iOS"), SessionRules.DeviceKey("Safari 18.1", "macOS"));
}
