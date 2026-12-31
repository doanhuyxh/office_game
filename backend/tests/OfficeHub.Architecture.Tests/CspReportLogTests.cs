using OfficeHub.Api;

namespace OfficeHub.Architecture.Tests;

public sealed class CspReportLogTests
{
    private const string Token = "Zk3_q9-LmN0pQrStUvWxYz1234567890AbCdEfGhIjK";

    [Fact]
    public void Share_token_and_query_are_hidden()
    {
        var body = $$$"""{"csp-report":{"document-uri":"https://a.test/s/{{{Token}}}?page=1#x","referrer":"https://a.test/api/projects/public/wiki-shares/{{{Token}}}","blocked-uri":"https://x.test/p?token=abc","violated-directive":"img-src"}}""";
        var log = CspReportLog.Sanitize(body);
        Assert.Equal("""{"csp-report":{"document-uri":"https://a.test/s/***?***","referrer":"https://a.test/api/projects/public/wiki-shares/***","blocked-uri":"https://x.test/p?***","violated-directive":"img-src"}}""", log);
    }

    [Fact]
    public void Token_cut_by_length_limit_is_not_leaked()
    {
        var log = CspReportLog.Sanitize(new string('.', CspReportLog.MaxLength - 10) + "/s/" + Token);
        Assert.Equal(CspReportLog.MaxLength - 4, log.Length);
        Assert.EndsWith("/s/***", log);
    }
}
