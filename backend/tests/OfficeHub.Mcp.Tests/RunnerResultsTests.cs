using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Hosting;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.Mcp.Infrastructure;

namespace OfficeHub.Mcp.Tests;

/// <summary>TEST-281: đường agent-runner gọi — Api / Realtime tạm tắt → 503 + Retry-After (không phải 403 "chỉ tài khoản bot"); không phải bot → 403.</summary>
public class RunnerResultsTests
{
    private sealed class Fake(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(respond(request));
        }
    }

    private sealed class Factory(HttpMessageHandler api, HttpMessageHandler realtime) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => name == BotPresenceReporter.RealtimeClientName
            ? new HttpClient(realtime, disposeHandler: false) { BaseAddress = new Uri("http://realtime.test") }
            : new HttpClient(api, disposeHandler: false) { BaseAddress = new Uri("http://api.test") };
    }

    private static HttpRequestException Refused() =>
        new(HttpRequestError.ConnectionError, "Connection refused (api:8080)", new SocketException((int)SocketError.ConnectionRefused));

    private static HttpResponseMessage Json(string json) => new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static HttpResponseMessage Me(bool isBot) =>
        Json($$"""{"id":"0193a000-0000-7000-8000-000000000001","fullName":"Bot","isBot":{{(isBot ? "true" : "false")}}}""");

    private static Fake RealtimeOk() => new(_ => new HttpResponseMessage(HttpStatusCode.NoContent));

    private static BotPresenceReporter Reporter(HttpMessageHandler api, HttpMessageHandler realtime) =>
        new(new Factory(api, realtime), new MemoryCache(new MemoryCacheOptions()),
            Options.Create(new ChatSettings { InternalKey = new string('k', 40) }), new BotToolFeed(TimeProvider.System),
            NullLogger<BotPresenceReporter>.Instance)
        { RetryDelays = [TimeSpan.Zero, TimeSpan.Zero] };

    private static async Task<HttpContext> PresenceAsync(BotPresenceReporter reporter)
    {
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddLogging().BuildServiceProvider() };
        http.Request.Headers.Authorization = "Bearer ohk_test";
        http.Request.Path = BotWork.PresencePath;
        http.Response.Body = new MemoryStream();
        var result = await RunnerResults.PresenceAsync(new BotPresenceReport(BotWork.Working, Task: "TEST-1 · Việc"), http, reporter);
        await result.ExecuteAsync(http);
        return http;
    }

    [Fact]
    public async Task Api_connection_refused_gives_503_with_retry_after_not_403()
    {
        var api = new Fake(_ => throw Refused());

        var http = await PresenceAsync(Reporter(api, RealtimeOk()));

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, http.Response.StatusCode);
        Assert.Equal("30", http.Response.Headers.RetryAfter.ToString());
        Assert.Equal(3, api.Calls); // có thử lại
        Assert.True(HostingExtensions.IsTemporaryUnavailable(http, null));
    }

    [Fact]
    public async Task Api_server_error_gives_503_not_403()
    {
        var http = await PresenceAsync(Reporter(new Fake(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError)), RealtimeOk()));

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, http.Response.StatusCode);
        Assert.Equal("30", http.Response.Headers.RetryAfter.ToString());
    }

    [Fact]
    public async Task Non_bot_account_still_gets_403()
    {
        var http = await PresenceAsync(Reporter(new Fake(_ => Me(isBot: false)), RealtimeOk()));

        Assert.Equal(StatusCodes.Status403Forbidden, http.Response.StatusCode);
        Assert.False(http.Response.Headers.ContainsKey("Retry-After"));
    }

    [Fact]
    public async Task Bot_with_realtime_up_gets_204_and_realtime_down_gets_503_retry_after()
    {
        var ok = await PresenceAsync(Reporter(new Fake(r => r.RequestUri!.AbsolutePath == "/api/auth/me" ? Me(isBot: true) : new HttpResponseMessage(HttpStatusCode.NotFound)), RealtimeOk()));
        Assert.Equal(StatusCodes.Status204NoContent, ok.Response.StatusCode);

        var down = await PresenceAsync(Reporter(new Fake(r => r.RequestUri!.AbsolutePath == "/api/auth/me" ? Me(isBot: true) : new HttpResponseMessage(HttpStatusCode.NotFound)),
            new Fake(_ => throw Refused())));
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, down.Response.StatusCode);
        Assert.Equal("30", down.Response.Headers.RetryAfter.ToString());
    }

    [Fact]
    public async Task Bot_user_id_for_usage_and_transcript_throws_unavailable_instead_of_null_when_api_down()
    {
        var reporter = Reporter(new Fake(_ => throw Refused()), RealtimeOk());

        var e = await Assert.ThrowsAsync<ApiUnavailableException>(() => reporter.BotUserIdAsync("Bearer ohk_test", null));
        Assert.True(RunnerResults.IsTransient(e, new DefaultHttpContext()));
        Assert.Null(await Reporter(new Fake(_ => Me(isBot: false)), RealtimeOk()).BotUserIdAsync("Bearer ohk_test", null));
    }

    [Fact]
    public void Only_503_with_retry_after_and_no_exception_is_logged_as_warning()
    {
        static HttpContext Ctx(int status, bool retryAfter)
        {
            var c = new DefaultHttpContext();
            c.Response.StatusCode = status;
            if (retryAfter) c.Response.Headers.RetryAfter = "30";
            return c;
        }
        Assert.True(HostingExtensions.IsTemporaryUnavailable(Ctx(503, true), null));
        Assert.False(HostingExtensions.IsTemporaryUnavailable(Ctx(503, false), null));
        Assert.False(HostingExtensions.IsTemporaryUnavailable(Ctx(500, true), null));
        Assert.False(HostingExtensions.IsTemporaryUnavailable(Ctx(503, true), new InvalidOperationException()));
    }

    [Fact]
    public void Relay_503_outcome_gets_retry_after_other_statuses_do_not()
    {
        var c503 = new DefaultHttpContext();
        RunnerResults.Problem(c503, 503, "Máy chủ OfficeHub không nhận mức dùng AI lúc này, thử lại sau.");
        Assert.Equal("30", c503.Response.Headers.RetryAfter.ToString());

        var c403 = new DefaultHttpContext();
        RunnerResults.Problem(c403, 403, "Chỉ tài khoản bot");
        Assert.False(c403.Response.Headers.ContainsKey("Retry-After"));
    }
}
