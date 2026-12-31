using System.Text.Json.Nodes;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Settings.Domain;

namespace OfficeHub.Modules.Settings.Tests;

public class SettingsRulesTests
{
    private static SettingsGroupDef Def(string g) => SettingsRules.Find(g)!;

    private static (NormalizedSettings N, Validation V) Run(string group, string valuesJson, Dictionary<string, string?>? secrets = null,
        string[]? clear = null, Func<string, string?>? current = null)
    {
        var v = new Validation();
        var n = SettingsRules.Normalize(Def(group), JsonNode.Parse(valuesJson) as JsonObject, secrets, clear, current ?? (_ => null), v);
        return (n, v);
    }

    [Fact]
    public void S3_requires_secret_when_none_stored()
    {
        var (_, v) = Run(SettingsGroups.S3, """{"region":"ap-southeast-1","bucketFiles":"b","accessKey":"AK"}""");
        Assert.True(v.Has("secretKey"));
    }

    [Fact]
    public void Blank_secret_keeps_current_value()
    {
        var (n, v) = Run(SettingsGroups.S3, """{"region":"ap-southeast-1","bucketFiles":"b","accessKey":"AK"}""",
            new() { ["secretKey"] = "  " }, current: k => k == "secretKey" ? "old-secret" : null);
        Assert.False(v.Failed);
        Assert.Equal("old-secret", n.Secrets["secretKey"]);
        Assert.Equal(5, n.Values["presignMinutes"]!.GetValue<int>());
    }

    [Fact]
    public void New_secret_replaces_and_clear_removes()
    {
        var (n, _) = Run(SettingsGroups.Smtp, """{"host":"smtp.x","fromEmail":"a@x.vn"}""", new() { ["password"] = "new" }, current: _ => "old");
        Assert.Equal("new", n.Secrets["password"]);
        var (n2, v2) = Run(SettingsGroups.Smtp, """{"host":"smtp.x","fromEmail":"a@x.vn"}""", clear: ["password"], current: _ => "old");
        Assert.False(v2.Failed);
        Assert.False(n2.Secrets.ContainsKey("password"));
    }

    [Theory]
    [InlineData("""{"host":"","fromEmail":"a@x.vn"}""", "host")]
    [InlineData("""{"host":"h","fromEmail":"not-mail"}""", "fromEmail")]
    [InlineData("""{"host":"h","fromEmail":"a@x.vn","port":70000}""", "port")]
    public void Smtp_validation(string json, string field) => Assert.True(Run(SettingsGroups.Smtp, json).V.Has(field));

    [Fact]
    public void S3_rejects_bad_endpoint()
    {
        var (_, v) = Run(SettingsGroups.S3, """{"region":"r","bucketFiles":"b","accessKey":"AK","serviceUrl":"ftp://x"}""", new() { ["secretKey"] = "s" });
        Assert.True(v.Has("serviceUrl"));
    }

    [Fact]
    public void Office_ips_accept_ip_and_cidr_and_normalize()
    {
        var (n, v) = Run(SettingsGroups.OfficeIps, """{"ranges":[{"cidr":"203.0.113.10","note":"Cáp quang"},{"cidr":" 10.0.0.0/8 "}]}""");
        Assert.False(v.Failed);
        var arr = n.Values["ranges"]!.AsArray();
        Assert.Equal("203.0.113.10/32", arr[0]!["cidr"]!.GetValue<string>());
        Assert.Equal("Cáp quang", arr[0]!["note"]!.GetValue<string>());
        Assert.Equal("10.0.0.0/8", arr[1]!["cidr"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("10.0.0.1/8")]
    [InlineData("300.1.1.1")]
    [InlineData("")]
    public void Office_ips_reject_invalid(string cidr)
    {
        var (_, v) = Run(SettingsGroups.OfficeIps, $$"""{"ranges":[{"cidr":"{{cidr}}"}]}""");
        Assert.True(v.Has("ranges[0].cidr"));
    }

    [Fact]
    public void Fcm_requires_service_account_and_reads_project()
    {
        Assert.True(Run(SettingsGroups.Fcm, "{}").V.Has("serviceAccountJson"));
        Assert.True(Run(SettingsGroups.Fcm, "{}", new() { ["serviceAccountJson"] = "{not json" }).V.Has("serviceAccountJson"));
        Assert.True(Run(SettingsGroups.Fcm, "{}", new() { ["serviceAccountJson"] = """{"type":"user"}""" }).V.Has("serviceAccountJson"));
        var sa = """{"type":"service_account","project_id":"officehub-x","private_key":"k","client_email":"a@b.iam.gserviceaccount.com"}""";
        var (n, v) = Run(SettingsGroups.Fcm, "{}", new() { ["serviceAccountJson"] = sa });
        Assert.False(v.Failed);
        Assert.Equal("officehub-x", n.Values["projectId"]!.GetValue<string>());
    }

    [Fact]
    public void Ip_parse_helper()
    {
        Assert.NotNull(OfficeIpSettings.TryParse("2001:db8::1"));
        Assert.Null(OfficeIpSettings.TryParse(null));
        var s = new OfficeIpSettings([new("192.168.1.0/24", null), new("bad", null)]);
        Assert.Single(s.Networks);
    }

    [Theory]
    [InlineData("""{"scope":"managers"}""", "managers", false)]
    [InlineData("""{}""", "admin_hr", false)]
    [InlineData("""{"scope":"nobody"}""", "nobody", true)]
    public void Two_factor_scope_must_be_known(string json, string expected, bool fails)
    {
        var (n, v) = Run(SettingsGroups.TwoFactor, json);
        Assert.Equal(fails, v.Has("scope"));
        Assert.Equal(expected, n.Values["scope"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("""{}""", null)]
    [InlineData("""{"idleHours":8,"maxDays":30}""", null)]
    [InlineData("""{"idleHours":0}""", "idleHours")]
    [InlineData("""{"idleHours":721}""", "idleHours")]
    [InlineData("""{"maxDays":366}""", "maxDays")]
    [InlineData("""{"maxDevices":20}""", null)]
    [InlineData("""{"maxDevices":0}""", "maxDevices")]
    [InlineData("""{"maxDevices":21}""", "maxDevices")]
    [InlineData("""{"idleHours":72,"maxDays":2}""", "maxDays")]
    public void Session_lifetime_limits(string json, string? failField)
    {
        var (n, v) = Run(SettingsGroups.Session, json);
        if (failField is null) Assert.False(v.Failed); else Assert.True(v.Has(failField));
        Assert.NotNull(n.Values["idleHours"]);
    }

    [Theory]
    [InlineData("""{}""", null)]
    [InlineData("""{"minLength":12,"requireUppercase":true,"maxFailures":10,"blockMinutes":60}""", null)]
    [InlineData("""{"minLength":6}""", "minLength")]
    [InlineData("""{"minLength":65}""", "minLength")]
    [InlineData("""{"maxFailures":2}""", "maxFailures")]
    [InlineData("""{"blockMinutes":0}""", "blockMinutes")]
    public void Password_policy_limits(string json, string? failField)
    {
        var (n, v) = Run(SettingsGroups.Password, json);
        if (failField is null) Assert.False(v.Failed); else Assert.True(v.Has(failField));
        if (json == "{}")
        {
            Assert.Equal(8, n.Values["minLength"]!.GetValue<int>());
            Assert.True(n.Values["requireDigit"]!.GetValue<bool>());
            Assert.False(n.Values["requireUppercase"]!.GetValue<bool>());
        }
    }

    [Fact]
    public void Company_logo_key_never_taken_from_body()
    {
        var v = new Validation();
        var stored = JsonNode.Parse("""{"name":"A","logoKey":"settings/company/logo-1.png"}""") as JsonObject;
        var n = SettingsRules.Normalize(Def(SettingsGroups.Company),
            JsonNode.Parse("""{"name":"Công ty B","logoKey":"contracts/secret.pdf"}""") as JsonObject, null, null, _ => null, v, stored);
        Assert.False(v.Failed);
        Assert.Equal("settings/company/logo-1.png", n.Values["logoKey"]!.GetValue<string>());

        var (n2, _) = Run(SettingsGroups.Company, """{"name":"B","logoKey":"settings/company/x.png"}""");
        Assert.Null(n2.Values["logoKey"]);
    }

    [Theory]
    [InlineData("""{"name":"Công ty A","taxCode":"0101234567","website":"https://a.vn","email":"lienhe@a.vn"}""", null)]
    [InlineData("""{"name":"Công ty A","taxCode":"0101234567-001"}""", null)]
    [InlineData("""{"name":"  "}""", "name")]
    [InlineData("""{"name":"A","taxCode":"12345"}""", "taxCode")]
    [InlineData("""{"name":"A","website":"ftp://a.vn"}""", "website")]
    [InlineData("""{"name":"A","email":"khong-phai-email"}""", "email")]
    public void Company_validation(string json, string? failField)
    {
        var (_, v) = Run(SettingsGroups.Company, json);
        if (failField is null) Assert.False(v.Failed); else Assert.True(v.Has(failField));
    }
}

public class TelegramSettingsRulesTests
{
    private static Validation Run(string json, Dictionary<string, string?>? secrets = null, Func<string, string?>? current = null)
    {
        var v = new Validation();
        SettingsRules.Normalize(SettingsRules.Find(SettingsGroups.Telegram)!, JsonNode.Parse(json) as JsonObject, secrets, null, current ?? (_ => null), v);
        return v;
    }

    [Fact]
    public void Disabled_can_be_empty() => Assert.False(Run("""{"enabled":false}""").Failed);

    [Fact]
    public void Enabled_requires_chat_and_token()
    {
        var v = Run("""{"enabled":true}""");
        Assert.True(v.Has("chatId"));
        Assert.True(v.Has("botToken"));
    }

    [Fact]
    public void Bad_formats_rejected()
    {
        var v = Run("""{"enabled":false,"chatId":"nhom abc"}""", new() { ["botToken"] = "khong-dung" });
        Assert.True(v.Has("chatId"));
        Assert.True(v.Has("botToken"));
    }

    [Fact]
    public void Enabled_with_stored_token_ok() =>
        Assert.False(Run("""{"enabled":true,"chatId":"-1001234567890"}""", current: _ => "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345").Failed);
}

public class YouTubeSettingsRulesTests
{
    private const string Key = "AIzaSyA-1234567890abcdefghijklmnopqrstu";

    private static (NormalizedSettings N, Validation V) Run(Dictionary<string, string?>? secrets, string? current = null, bool stored = false,
        string[]? clear = null)
    {
        var v = new Validation();
        var n = SettingsRules.Normalize(SettingsRules.Find(SettingsGroups.YouTube)!, [], secrets, clear, _ => current, v, stored ? [] : null);
        return (n, v);
    }

    [Fact]
    public void Group_has_secret_api_key() => Assert.Equal(["apiKey"], SettingsRules.Find(SettingsGroups.YouTube)!.SecretKeys);

    [Fact]
    public void Typed_key_saved_trimmed()
    {
        var (n, v) = Run(new() { ["apiKey"] = $"  {Key} " });
        Assert.False(v.Failed);
        Assert.Equal(Key, n.Secrets["apiKey"]);
        Assert.Empty(n.Values);
    }

    [Fact]
    public void First_save_blank_does_not_copy_env_key()
    {
        var (n, v) = Run(new() { ["apiKey"] = "" }, current: Key);
        Assert.True(v.Failed);
        Assert.False(n.Secrets.ContainsKey("apiKey"));
    }

    [Fact]
    public void Already_stored_blank_keeps_old_key()
    {
        var (n, v) = Run(null, current: Key, stored: true);
        Assert.False(v.Failed);
        Assert.Equal(Key, n.Secrets["apiKey"]);
    }

    [Fact]
    public void Clearing_key_is_rejected() => Assert.True(Run(null, current: Key, stored: true, clear: ["apiKey"]).V.Failed);

    [Theory]
    [InlineData("short")]
    [InlineData("AIza key with spaces 1234567890")]
    [InlineData("AIza<script>alert(1)</script>xxxxxxxx")]
    public void Bad_key_format_rejected(string key) => Assert.True(Run(new() { ["apiKey"] = key }).V.Failed);
}
