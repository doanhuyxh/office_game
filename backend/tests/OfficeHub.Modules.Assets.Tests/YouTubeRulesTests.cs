using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Tests;

/// <summary>Kênh YouTube (TEST-297): phân tích link / handle / ID, thời lượng ISO 8601, chặn bấm đồng bộ dồn, lỗi API.</summary>
public class YouTubeRulesTests
{
    private const string Id = "UCabcdefghijklmnopqrstuv"; // 24 ký tự

    [Theory]
    [InlineData(Id, YouTubeRefKind.ChannelId, Id)]
    [InlineData("  " + Id + " ", YouTubeRefKind.ChannelId, Id)]
    [InlineData("@studiomau", YouTubeRefKind.Handle, "@studiomau")]
    [InlineData("@Kênh.Việt-1", YouTubeRefKind.Handle, "@Kênh.Việt-1")]
    [InlineData("https://www.youtube.com/@studiomau", YouTubeRefKind.Handle, "@studiomau")]
    [InlineData("https://www.youtube.com/@studiomau/videos?view=0", YouTubeRefKind.Handle, "@studiomau")]
    [InlineData("youtube.com/@studiomau", YouTubeRefKind.Handle, "@studiomau")]
    [InlineData("https://m.youtube.com/channel/" + Id, YouTubeRefKind.ChannelId, Id)]
    [InlineData("http://youtube.com/channel/" + Id + "/featured", YouTubeRefKind.ChannelId, Id)]
    [InlineData("https://www.youtube.com/user/GoogleDevelopers", YouTubeRefKind.Username, "GoogleDevelopers")]
    [InlineData("https://www.youtube.com/%40studiomau", YouTubeRefKind.Handle, "@studiomau")]
    public void Parse_accepts_links_handles_and_ids(string input, YouTubeRefKind kind, string value)
    {
        var (r, err) = YouTubeRules.ParseChannelRef(input);
        Assert.Null(err);
        Assert.Equal(new YouTubeChannelRef(kind, value), r);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("kênh của tôi")]
    [InlineData("@ab")] // handle < 3 ký tự
    [InlineData("@a b c")]
    [InlineData("UCshort")]
    [InlineData("https://evil.example.com/@studiomau")] // không phải youtube.com
    [InlineData("https://youtube.com.evil.com/channel/" + Id)]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://www.youtube.com/watch?v=dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/channel/UC123")]
    [InlineData("https://www.youtube.com/c/TenKenh")]
    [InlineData("https://www.youtube.com/")]
    public void Parse_rejects_invalid(string? input)
    {
        var (r, err) = YouTubeRules.ParseChannelRef(input);
        Assert.Null(r);
        Assert.False(string.IsNullOrWhiteSpace(err));
    }

    [Fact]
    public void Parse_custom_url_explains_to_use_handle() =>
        Assert.Equal(YouTubeRules.CustomUrlError, YouTubeRules.ParseChannelRef("https://www.youtube.com/c/TenKenh").Error);

    [Theory]
    [InlineData("PT1M35S", 95)]
    [InlineData("PT45S", 45)]
    [InlineData("PT1H2M3S", 3723)]
    [InlineData("PT2H", 7200)]
    [InlineData("P1DT1S", 86401)]
    [InlineData("P0D", 0)]
    [InlineData("PT0S", 0)]
    [InlineData("P1W", 604800)]
    public void Duration_parses_iso8601(string iso, int seconds) => Assert.Equal(seconds, YouTubeRules.ParseDuration(iso));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("P")]
    [InlineData("PT")]
    [InlineData("1:35")]
    [InlineData("PT1.5S")]
    [InlineData("PT-1S")]
    public void Duration_rejects_garbage(string? iso) => Assert.Null(YouTubeRules.ParseDuration(iso));

    [Theory]
    [InlineData(95, "1:35")]
    [InlineData(5, "0:05")]
    [InlineData(3723, "1:02:03")]
    public void Duration_formats(int s, string text) => Assert.Equal(text, YouTubeRules.FormatDuration(s));

    [Fact]
    public void Cooldown_blocks_manual_sync_within_one_minute()
    {
        var now = new DateTimeOffset(2026, 12, 16, 1, 0, 0, TimeSpan.Zero);
        Assert.Null(YouTubeRules.CooldownLeft(null, now));
        Assert.Null(YouTubeRules.CooldownLeft(now.AddMinutes(-1), now));
        Assert.Equal(50, YouTubeRules.CooldownLeft(now.AddSeconds(-10), now));
        Assert.Equal(1, YouTubeRules.CooldownLeft(now.AddMilliseconds(-59_500), now));
    }

    [Theory]
    [InlineData(403, "quotaExceeded", "hết hạn mức")]
    [InlineData(400, "badRequest", "Khoá YouTube không hợp lệ")]
    [InlineData(400, "keyInvalid", "Khoá YouTube không hợp lệ")]
    [InlineData(403, "accessNotConfigured", "chưa bật YouTube Data API")]
    [InlineData(404, "playlistNotFound", "Không tìm thấy")]
    [InlineData(503, null, "Máy chủ YouTube đang lỗi")]
    [InlineData(418, null, "418")]
    public void Errors_are_described_in_vietnamese(int status, string? reason, string expected) =>
        Assert.Contains(expected, YouTubeRules.DescribeError(status, reason));

    [Fact]
    public void Sort_accepts_only_known_values()
    {
        Assert.True(YouTubeRules.IsValidSort(null));
        Assert.True(YouTubeRules.IsValidSort("newest"));
        Assert.True(YouTubeRules.IsValidSort("views"));
        Assert.False(YouTubeRules.IsValidSort("likes"));
    }

    // ---------------- TEST-301: ảnh bìa + mức tăng 7 ngày + biểu đồ ----------------

    private static DateOnly D(int day) => new(2026, 12, day);

    [Fact]
    public void Baseline_is_latest_day_between_7_and_14_days_before_last_data()
    {
        // dữ liệu cuối 17/12 → khoảng mốc [3/12, 10/12] → chọn 10/12 (muộn nhất), bỏ 11/12 (chưa đủ 7 ngày) và 2/12 (quá cũ)
        Assert.Equal(D(10), YouTubeRules.GrowthBaselineDate([D(2), D(5), D(10), D(11), D(17)]));
        Assert.Equal(D(3), YouTubeRules.GrowthBaselineDate([D(3), D(17)]));
    }

    [Fact]
    public void Baseline_is_null_without_enough_history()
    {
        Assert.Null(YouTubeRules.GrowthBaselineDate([]));
        Assert.Null(YouTubeRules.GrowthBaselineDate([D(17)]));
        Assert.Null(YouTubeRules.GrowthBaselineDate([D(11), D(14), D(17)])); // mới 6 ngày
        Assert.Null(YouTubeRules.GrowthBaselineDate([D(2), D(17)]));         // mốc cũ 15 ngày — kênh lâu không đồng bộ
    }

    [Theory]
    [InlineData(6310L, 6190L, 120L)]
    [InlineData(469L, 470L, -1L)] // xoá video → âm
    [InlineData(null, 100L, null)] // ẩn số đăng ký
    [InlineData(100L, null, null)] // mốc bị ẩn / chưa có
    public void Growth_is_difference_or_null(long? now, long? baseline, long? expected) =>
        Assert.Equal(expected, YouTubeRules.Growth(now, baseline));

    [Theory]
    [InlineData(null, 90)]
    [InlineData(0, 90)]
    [InlineData(-5, 90)]
    [InlineData(30, 30)]
    [InlineData(5000, 730)]
    public void Stats_days_are_clamped(int? days, int expected) => Assert.Equal(expected, YouTubeRules.ClampStatsDays(days));

    [Theory]
    [InlineData("https://yt3.googleusercontent.com/abc=w1060", true)]
    [InlineData("http://yt3.googleusercontent.com/abc", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("//yt3.googleusercontent.com/abc", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Banner_must_be_absolute_https(string? url, bool ok) => Assert.Equal(ok, YouTubeRules.IsHttpsUrl(url));
}
