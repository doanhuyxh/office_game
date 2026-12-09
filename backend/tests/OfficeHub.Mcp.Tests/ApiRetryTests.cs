using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using ModelContextProtocol;
using OfficeHub.Mcp.Infrastructure;

namespace OfficeHub.Mcp.Tests;

/// <summary>TEST-281: Api tạm không phản hồi → thử lại đúng loại lỗi, không gửi lại request ghi đã có thể tới Api, ghi log lỗi gốc.</summary>
public class ApiRetryTests
{
    private sealed class FakeApi(Func<int, HttpRequestMessage, CancellationToken, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];
        public List<string?> Bodies { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            Bodies.Add(request.Content?.ReadAsStringAsync(ct).GetAwaiter().GetResult());
            return Task.FromResult(respond(Requests.Count, request, ct));
        }
    }

    private sealed class CaptureLog : ILogger<OfficeHubApi>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Entries.Add((logLevel, formatter(state, exception)));
    }

    private static OfficeHubApi Api(FakeApi handler, CaptureLog? log = null, TimeSpan delay = default)
    {
        var http = new DefaultHttpContext();
        http.Request.Headers.Authorization = "Bearer ohk_secret_token";
        return new OfficeHubApi(new HttpClient(handler) { BaseAddress = new Uri("http://api.test") }, new HttpContextAccessor { HttpContext = http }, log ?? new CaptureLog())
        {
            RetryDelays = [delay, delay],
        };
    }

    private static HttpResponseMessage Ok(string json) => new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static HttpRequestException Refused() =>
        new(HttpRequestError.ConnectionError, "Connection refused (api:8080)", new SocketException((int)SocketError.ConnectionRefused));

    /// <summary>HttpClient.Timeout ném TaskCanceledException (inner TimeoutException) dù token của người gọi chưa huỷ.</summary>
    private static TaskCanceledException Timeout() => new("The request was canceled due to the configured HttpClient.Timeout", new TimeoutException());

    [Fact]
    public async Task Get_connection_error_once_then_success_returns_result_with_fresh_request()
    {
        var log = new CaptureLog();
        var handler = new FakeApi((n, _, _) => n == 1 ? throw Refused() : Ok("""{"items":[1]}"""));

        var result = await Api(handler, log).GetAsync("/api/projects?search=abc", CancellationToken.None);

        Assert.Equal(1, result!["items"]![0]!.GetValue<int>());
        Assert.Equal(2, handler.Requests.Count);
        Assert.NotSame(handler.Requests[0], handler.Requests[1]);
        var warn = Assert.Single(log.Entries, e => e.Level == LogLevel.Warning);
        Assert.Contains("GET /api/projects", warn.Message);
        Assert.Contains("ConnectionError", warn.Message);
        Assert.DoesNotContain("search=abc", warn.Message);
        Assert.DoesNotContain("ohk_secret_token", warn.Message);
    }

    [Fact]
    public async Task Post_connection_error_is_retried_because_request_never_reached_api()
    {
        var handler = new FakeApi((n, _, _) => n == 1 ? throw Refused() : Ok("""{"id":"x"}"""));

        var result = await Api(handler).PostAsync("/api/projects/p/tasks/t/comments", new { content = "hi" }, CancellationToken.None);

        Assert.Equal("x", result!["id"]!.GetValue<string>());
        Assert.Equal(2, handler.Requests.Count);
        Assert.Equal("""{"content":"hi"}""", handler.Bodies[1]);
    }

    [Fact]
    public async Task Post_timeout_is_not_resent_and_warns_write_may_have_applied()
    {
        var log = new CaptureLog();
        var handler = new FakeApi((_, _, _) => throw Timeout());

        var e = await Assert.ThrowsAsync<McpException>(() => Api(handler, log).PostAsync("/api/projects/p/tasks", new { }, CancellationToken.None));

        Assert.Single(handler.Requests);
        Assert.Equal(ApiRetry.WriteMayHaveAppliedMessage, e.Message);
        Assert.Contains(log.Entries, x => x.Level == LogLevel.Warning && x.Message.Contains("Timeout") && x.Message.Contains("POST /api/projects/p/tasks"));
    }

    [Fact]
    public async Task Get_timeout_is_retried()
    {
        var handler = new FakeApi((n, _, _) => n < 3 ? throw Timeout() : Ok("{}"));

        await Api(handler).GetAsync("/api/projects", CancellationToken.None);

        Assert.Equal(3, handler.Requests.Count);
    }

    [Fact]
    public async Task Gives_up_after_two_retries_with_temporary_message()
    {
        var log = new CaptureLog();
        var handler = new FakeApi((_, _, _) => throw Refused());

        var e = await Assert.ThrowsAsync<McpException>(() => Api(handler, log).PutAsync("/api/x", new { }, CancellationToken.None));

        Assert.Equal(3, handler.Requests.Count);
        Assert.Equal(ApiRetry.UnavailableMessage, e.Message);
        Assert.Equal(3, log.Entries.Count(x => x.Level == LogLevel.Warning));
    }

    [Fact]
    public async Task Cancelled_token_stops_immediately_without_retry()
    {
        using var cts = new CancellationTokenSource();
        var handler = new FakeApi((_, _, _) => { cts.Cancel(); throw Refused(); });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Api(handler).GetAsync("/api/projects", cts.Token));

        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task Cancelling_during_retry_wait_stops_without_waiting_full_delay()
    {
        using var cts = new CancellationTokenSource();
        var handler = new FakeApi((_, _, _) => { cts.CancelAfter(50); throw Refused(); });
        var api = Api(handler, delay: TimeSpan.FromSeconds(30));

        var watch = System.Diagnostics.Stopwatch.StartNew();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => api.GetAsync("/api/projects", cts.Token));

        Assert.Single(handler.Requests);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), $"chờ {watch.Elapsed}");
    }

    [Fact]
    public async Task Caller_cancellation_during_request_is_not_reported_as_unavailable()
    {
        using var cts = new CancellationTokenSource();
        var handler = new FakeApi((_, _, ct) => { cts.Cancel(); throw new TaskCanceledException(null, null, ct); });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Api(handler).GetAsync("/api/projects", cts.Token));

        Assert.Single(handler.Requests);
    }

    [Fact]
    public void Only_connect_failures_allow_retrying_writes()
    {
        Assert.Equal(ApiRetry.Failure.NotSent, ApiRetry.Classify(Refused()));
        Assert.Equal(ApiRetry.Failure.NotSent, ApiRetry.Classify(new HttpRequestException(HttpRequestError.NameResolutionError, "no such host")));
        Assert.Equal(ApiRetry.Failure.Broken, ApiRetry.Classify(new HttpRequestException(HttpRequestError.ResponseEnded, "ended")));
        Assert.Equal(ApiRetry.Failure.Timeout, ApiRetry.Classify(Timeout()));

        Assert.True(ApiRetry.CanRetry(HttpMethod.Post, ApiRetry.Failure.NotSent));
        Assert.False(ApiRetry.CanRetry(HttpMethod.Post, ApiRetry.Failure.Broken));
        Assert.False(ApiRetry.CanRetry(HttpMethod.Delete, ApiRetry.Failure.Timeout));
        Assert.True(ApiRetry.CanRetry(HttpMethod.Get, ApiRetry.Failure.Timeout));
    }
}
