using OfficeHub.Modules.Sales.Domain;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>TEST-321: nguồn khách hàng dạng bản ghi JSON — chuẩn hoá, tách UTM từ link landing, kiểm hợp lệ, JSON.</summary>
public class AttributionRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 18, 3, 0, 0, TimeSpan.Zero);

    private static List<(string Field, string Message)> Errors(AttributionInput i) => AttributionRules.Validate(i, AttributionRules.Build(i, null, Now));

    [Fact]
    public void Landing_url_fills_empty_utm_and_click_ids()
    {
        var a = AttributionRules.Build(new AttributionInput(AcquisitionChannel.PaidAds, Platform: "Facebook",
            LandingUrl: "https://abc.vn/lp?utm_source=Facebook&utm_medium=CPC&utm_campaign=Outsource_T12_2026&utm_term=web%20app&utm_content=video_a&utm_id=123&fbclid=XyZ"),
            null, Now);
        Assert.Equal(AcquisitionChannel.PaidAds, a.Channel);
        Assert.Equal("facebook", a.Platform);
        Assert.Equal("facebook", a.Source);
        Assert.Equal("cpc", a.Medium);
        Assert.Equal("outsource_t12_2026", a.Campaign);
        Assert.Equal("web app", a.Term);
        Assert.Equal("video_a", a.Content);
        Assert.Equal("123", a.CampaignId);
        Assert.Equal("XyZ", a.ClickIds?.Fbclid); // mã nhấp giữ nguyên hoa thường
        Assert.Null(a.ClickIds?.Gclid);
        Assert.Equal(Now, a.CapturedAt);
        Assert.Equal("manual", a.CapturedBy);
        Assert.Equal(1, a.V);
    }

    [Fact]
    public void Typed_fields_win_over_landing_url()
    {
        var a = AttributionRules.Build(new AttributionInput(AcquisitionChannel.PaidAds, Source: "  Google ", Campaign: "Brand  Search",
            LandingUrl: "https://abc.vn/?utm_source=facebook&utm_campaign=x&gclid=G1"), null, Now);
        Assert.Equal("google", a.Source);
        Assert.Equal("brand search", a.Campaign); // gộp khoảng trắng thừa
        Assert.Equal("G1", a.ClickIds?.Gclid);
    }

    [Fact]
    public void Url_without_query_and_empty_fields_give_nulls()
    {
        var a = AttributionRules.Build(new AttributionInput(AcquisitionChannel.Referral, LandingUrl: "https://abc.vn/", ReferredBy: "  Anh A – KH-00012 "), null, Now);
        Assert.Null(a.Source);
        Assert.Null(a.ClickIds);
        Assert.Null(a.Extra);
        Assert.Equal("Anh A – KH-00012", a.ReferredBy);
    }

    [Fact]
    public void Editing_keeps_first_capture_time()
    {
        var first = AttributionRules.Build(new AttributionInput(AcquisitionChannel.Organic), null, Now);
        var edited = AttributionRules.Build(new AttributionInput(AcquisitionChannel.PaidAds, Campaign: "x"), first, Now.AddDays(3));
        Assert.Equal(Now, edited.CapturedAt);
        Assert.Equal(AcquisitionChannel.PaidAds, edited.Channel);
    }

    [Fact]
    public void Json_round_trips_camel_case_without_nulls()
    {
        var a = AttributionRules.Build(new AttributionInput(AcquisitionChannel.PaidAds, Platform: "google", Campaign: "c1", Gclid: "G",
            Extra: new() { ["form"] = "lp-1" }), null, Now);
        var json = AttributionRules.Serialize(a);
        Assert.Contains("\"channel\":\"PaidAds\"", json);
        Assert.Contains("\"clickIds\":{\"gclid\":\"G\"}", json);
        Assert.DoesNotContain("null", json);
        var back = AttributionRules.Deserialize(json)!;
        Assert.Equal(a with { Extra = null }, back with { Extra = null });
        Assert.Equal("lp-1", back.Extra!["form"]);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("không phải json")]
    public void Deserialize_bad_or_empty_gives_null(string? json) => Assert.Null(AttributionRules.Deserialize(json));

    [Fact]
    public void Contains_json_for_filter() => Assert.Equal("{\"campaign\":\"c1\"}", AttributionRules.ContainsJson("campaign", "c1"));

    [Fact]
    public void Valid_input_has_no_errors() =>
        Assert.Empty(Errors(new AttributionInput(AcquisitionChannel.Social, Platform: "tiktok", LandingUrl: "http://abc.vn/x?utm_source=tiktok")));

    [Fact]
    public void Channel_required() => Assert.Contains(Errors(new AttributionInput(Platform: "google")), e => e.Field == "attribution.channel");

    [Fact]
    public void Unknown_channel_value_rejected() => Assert.Contains(Errors(new AttributionInput((AcquisitionChannel)99)), e => e.Field == "attribution.channel");

    [Fact]
    public void Unknown_platform_rejected() => Assert.Contains(Errors(new AttributionInput(AcquisitionChannel.Other, Platform: "myspace")), e => e.Field == "attribution.platform");

    [Theory]
    [InlineData("abc.vn/lp")]
    [InlineData("ftp://abc.vn/x")]
    [InlineData("javascript:alert(1)")]
    public void Landing_url_must_be_http(string url) =>
        Assert.Contains(Errors(new AttributionInput(AcquisitionChannel.Other, LandingUrl: url)), e => e.Field == "attribution.landingUrl");

    [Fact]
    public void Field_length_limits() =>
        Assert.Contains(Errors(new AttributionInput(AcquisitionChannel.Other, Campaign: new string('c', 201))), e => e.Field == "attribution.campaign");

    [Fact]
    public void Extra_max_20_keys()
    {
        var extra = Enumerable.Range(0, 21).ToDictionary(i => $"k{i}", i => "v");
        Assert.Contains(Errors(new AttributionInput(AcquisitionChannel.Other, Extra: extra)), e => e.Field == "attribution.extra");
    }

    [Fact]
    public void Whole_record_max_8KB()
    {
        var extra = Enumerable.Range(0, 20).ToDictionary(i => $"k{i}", i => new string('x', 480));
        var errs = Errors(new AttributionInput(AcquisitionChannel.Other, Extra: extra));
        Assert.Contains(errs, e => e.Field == "attribution");
    }

    // TEST-322: gộp lượt đến
    private static CustomerAttribution A(AcquisitionChannel ch = AcquisitionChannel.PaidAds, string? source = "facebook", string? campaign = "tet") =>
        AttributionRules.Build(new AttributionInput(ch, Source: source, Campaign: campaign), null, Now);

    [Fact]
    public void SameTouch_merges_same_channel_source_campaign_within_24h() =>
        Assert.True(AttributionRules.SameTouch(Now.AddHours(-23), A(), A(), Now));

    [Fact]
    public void SameTouch_not_after_24h() => Assert.False(AttributionRules.SameTouch(Now.AddHours(-24), A(), A(), Now));

    [Fact]
    public void SameTouch_not_when_campaign_source_or_channel_differs()
    {
        Assert.False(AttributionRules.SameTouch(Now.AddHours(-1), A(), A(campaign: "he"), Now));
        Assert.False(AttributionRules.SameTouch(Now.AddHours(-1), A(), A(source: "google"), Now));
        Assert.False(AttributionRules.SameTouch(Now.AddHours(-1), A(), A(AcquisitionChannel.Social), Now));
    }

    [Fact]
    public void SameTouch_case_insensitive_via_build() =>
        Assert.True(AttributionRules.SameTouch(Now.AddHours(-1), A(source: "Facebook", campaign: "TET"), A(), Now));

    [Fact]
    public void SameTouch_false_without_previous_or_clock_skew()
    {
        Assert.False(AttributionRules.SameTouch(Now, null, A(), Now));
        Assert.False(AttributionRules.SameTouch(Now.AddMinutes(5), A(), A(), Now));
    }

    [Fact]
    public void ChannelLabel_every_channel_has_label() =>
        Assert.All(Enum.GetValues<AcquisitionChannel>().Where(c => c != AcquisitionChannel.Other), c => Assert.NotEqual("Khác", AttributionRules.ChannelLabel(c)));
}
