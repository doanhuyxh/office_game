using OfficeHub.Modules.Sales.Domain;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>Webhook nhận khách hàng từ hệ thống ngoài — khoá, đọc JSON, giá trị nguồn mặc định, ghi chú từ trường lạ, mã HTTP.</summary>
public class InboundWebhookRulesTests
{
    private static InboundWebhook Hook() => new()
    {
        Name = "Form website", Channel = AcquisitionChannel.PaidAds, Platform = "facebook", Source = "fb_lead", Campaign = "t12",
        SecretHash = "", SecretHint = "",
    };

    [Fact]
    public void Secret_has_expected_shape_and_only_matches_its_hash()
    {
        var s = InboundWebhookRules.NewSecret();
        Assert.True(InboundWebhookRules.LooksLikeSecret(s));
        Assert.StartsWith("whk_", s);
        Assert.Equal(47, s.Length);
        Assert.Equal(s[^4..], InboundWebhookRules.Hint(s));
        var hash = InboundWebhookRules.Hash(s);
        Assert.Equal(64, hash.Length);
        Assert.True(InboundWebhookRules.Matches(s, hash));
        Assert.False(InboundWebhookRules.Matches(InboundWebhookRules.NewSecret(), hash));
        Assert.False(InboundWebhookRules.Matches(null, hash));
        Assert.False(InboundWebhookRules.Matches("", hash));
        Assert.False(InboundWebhookRules.Matches("whk_short", hash));
        Assert.NotEqual(s, InboundWebhookRules.NewSecret());
    }

    [Fact]
    public void Parse_reads_camel_case_and_collects_unknown_fields()
    {
        var (l, err) = InboundWebhookRules.Parse("""
            {"externalId":"L-1","Name":"Nguyễn A","phone":"0912345678","kind":"Company",
             "attribution":{"channel":"Social","landingUrl":"https://abc.vn/?utm_campaign=X"},
             "budget":"50tr","employees":12,"agree":true,"tags":["a"]}
            """);
        Assert.Null(err);
        Assert.NotNull(l);
        Assert.Equal("L-1", l.ExternalId);
        Assert.Equal("Nguyễn A", l.Name);
        Assert.Equal(CustomerKind.Company, l.Kind);
        Assert.Equal(AcquisitionChannel.Social, l.Attribution!.Channel);
        Assert.Equal("budget: 50tr\nemployees: 12\nagree: true", InboundWebhookRules.BuildNote(l));
    }

    [Theory]
    [InlineData("")]
    [InlineData("{bad")]
    [InlineData("[1,2]")]
    [InlineData("null")]
    [InlineData("{\"kind\":\"Robot\"}")]
    public void Parse_rejects_bad_json_with_vietnamese_message(string body)
    {
        var (l, err) = InboundWebhookRules.Parse(body);
        Assert.Null(l);
        Assert.False(string.IsNullOrEmpty(err));
    }

    [Fact]
    public void Defaults_fill_only_empty_attribution_fields()
    {
        var a = InboundWebhookRules.WithDefaults(null, Hook());
        Assert.Equal(AcquisitionChannel.PaidAds, a.Channel);
        Assert.Equal(("facebook", "fb_lead", "t12"), (a.Platform, a.Source, a.Campaign));

        var b = InboundWebhookRules.WithDefaults(new AttributionInput(AcquisitionChannel.Referral, Platform: " ", Campaign: "own"), Hook());
        Assert.Equal(AcquisitionChannel.Referral, b.Channel);
        Assert.Equal(("facebook", "fb_lead", "own"), (b.Platform, b.Source, b.Campaign));
    }

    [Fact]
    public void Name_falls_back_to_email_then_phone()
    {
        Assert.Equal("A", InboundWebhookRules.NameOf(new InboundLead { Name = " A ", Email = "a@x.vn" }));
        Assert.Equal("a@x.vn", InboundWebhookRules.NameOf(new InboundLead { Name = " ", Email = "a@x.vn", Phone = "0912" }));
        Assert.Equal("0912", InboundWebhookRules.NameOf(new InboundLead { Phone = "0912" }));
        Assert.Null(InboundWebhookRules.NameOf(new InboundLead()));
    }

    [Fact]
    public void Note_keeps_note_first_and_is_capped()
    {
        var (l, _) = InboundWebhookRules.Parse("{\"note\":\" hi \",\"msg\":\"" + new string('x', 3000) + "\"}");
        var note = InboundWebhookRules.BuildNote(l!)!;
        Assert.StartsWith("hi\nmsg: x", note);
        Assert.Equal(InboundWebhookRules.NoteMax, note.Length);
        Assert.Null(InboundWebhookRules.BuildNote(new InboundLead()));
    }

    [Theory]
    [InlineData(InboundCallStatus.Created, 201)]
    [InlineData(InboundCallStatus.Duplicate, 200)]
    [InlineData(InboundCallStatus.Replayed, 200)]
    [InlineData(InboundCallStatus.Invalid, 400)]
    [InlineData(InboundCallStatus.Unauthorized, 401)]
    [InlineData(InboundCallStatus.Paused, 409)]
    [InlineData(InboundCallStatus.Failed, 409)]
    public void Http_status_per_outcome(InboundCallStatus s, int code) => Assert.Equal(code, InboundWebhookRules.HttpStatusOf(s));
}
