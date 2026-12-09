using System.Diagnostics;

namespace OfficeHub.Mcp.Infrastructure;

/// <summary>
/// TEST-281: gọi OfficeHub.Api có thử lại khi Api tạm không phản hồi (deploy tạo lại container api, Api khởi động lại…).
/// <list type="bullet">
/// <item>Không kết nối được (<see cref="HttpRequestError.ConnectionError"/> / <see cref="HttpRequestError.NameResolutionError"/>) → request chắc chắn
/// chưa tới Api → thử lại với mọi method.</item>
/// <item>Hết thời gian chờ / kết nối đứt giữa chừng → request có thể đã tới Api → chỉ GET / HEAD thử lại; POST / PUT / DELETE không gửi lại (tránh tạo trùng).</item>
/// </list>
/// Tối đa <c>delays.Count</c> lần thử lại (mặc định chờ 1 s rồi 3 s), tổng thời gian ≤ <see cref="DefaultBudget"/> (mỗi lần thử vẫn ≤ Timeout của HttpClient, 30 s).
/// Mỗi lần lỗi ghi log Warning: method, path (bỏ query), loại lỗi, thời gian đã chờ — không ghi header / token.
/// <see cref="HttpRequestMessage"/> không gửi lại được → <paramref name="newRequest"/> tạo request mới cho mỗi lần thử.
/// </summary>
public static class ApiRetry
{
    public static readonly IReadOnlyList<TimeSpan> DefaultDelays = [TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(3)];
    /// <summary>Tổng thời gian tối đa cho mọi lần thử + thời gian chờ giữa các lần.</summary>
    public static readonly TimeSpan DefaultBudget = TimeSpan.FromSeconds(60);

    /// <summary>
    /// Header <c>Retry-After</c> (giây) của các 503 "tạm thời" (Api / Realtime không phản hồi) ở BearerGate + đường agent-runner gọi.
    /// 503 có header này được log request ghi mức Warning, không phải Error (HostingExtensions.UseOfficeHubDefaults).
    /// </summary>
    public const int RetryAfterSeconds = 30;

    public const string UnavailableMessage ="Máy chủ OfficeHub tạm không phản hồi (có thể đang cập nhật) — đợi khoảng 30 giây rồi gọi lại tool.";
    public const string WriteMayHaveAppliedMessage = UnavailableMessage
        + " Thao tác ghi có thể đã được thực hiện: đọc lại dữ liệu (get_task, list_…) trước khi gọi lại để tránh tạo trùng.";

    internal enum Failure { NotSent, Timeout, Broken }

    public static async Task<HttpResponseMessage> SendAsync(HttpClient http, Func<HttpRequestMessage> newRequest, ILogger log, CancellationToken ct,
        IReadOnlyList<TimeSpan>? delays = null, TimeSpan? budget = null)
    {
        delays ??= DefaultDelays;
        var limit = budget ?? DefaultBudget;
        var started = Stopwatch.GetTimestamp();
        for (var attempt = 0; ; attempt++)
        {
            using var req = newRequest();
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            var remaining = limit - Stopwatch.GetElapsedTime(started);
            deadline.CancelAfter(remaining > TimeSpan.Zero ? remaining : TimeSpan.Zero);
            try
            {
                return await http.SendAsync(req, deadline.Token);
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !ct.IsCancellationRequested)
            {
                var elapsed = Stopwatch.GetElapsedTime(started);
                var failure = Classify(e);
                var retry = attempt < delays.Count && CanRetry(req.Method, failure) && elapsed + delays[attempt] < limit;
                log.LogWarning("Gọi Api lỗi: {Method} {Path} — {Failure} ({Detail}) sau {ElapsedMs} ms, lần {Attempt}; {Next}",
                    req.Method.Method, PathOnly(req.RequestUri), failure, Detail(e), (long)elapsed.TotalMilliseconds, attempt + 1,
                    retry ? $"thử lại sau {delays[attempt].TotalMilliseconds:0} ms" : "dừng");
                if (!retry) throw new ApiUnavailableException(failure != Failure.NotSent && !IsSafe(req.Method), e);
            }
            catch (HttpRequestException) when (ct.IsCancellationRequested)
            {
                ct.ThrowIfCancellationRequested(); // người gọi đã huỷ → dừng ngay, không báo "Api không phản hồi"
                throw;
            }
            await Task.Delay(delays[attempt], ct);
        }
    }

    internal static Failure Classify(Exception e) => e switch
    {
        HttpRequestException { HttpRequestError: HttpRequestError.ConnectionError or HttpRequestError.NameResolutionError } => Failure.NotSent,
        HttpRequestException => Failure.Broken,
        _ => Failure.Timeout,
    };

    internal static bool CanRetry(HttpMethod method, Failure failure) => failure == Failure.NotSent || IsSafe(method);

    private static bool IsSafe(HttpMethod method) => method == HttpMethod.Get || method == HttpMethod.Head;

    private static string PathOnly(Uri? uri)
    {
        if (uri is { IsAbsoluteUri: true }) return uri.AbsolutePath; // HttpClient đã ghép BaseAddress
        var s = uri?.OriginalString ?? "";
        var q = s.IndexOf('?');
        return q < 0 ? s : s[..q];
    }

    private static string Detail(Exception e) => e switch
    {
        HttpRequestException h => $"{h.HttpRequestError}: {h.InnerException?.Message ?? h.Message}",
        _ => "hết thời gian chờ",
    };
}

/// <summary>Api không phản hồi sau các lần thử lại. <see cref="MayHaveApplied"/> = request ghi có thể đã tới Api (hết thời gian chờ / đứt giữa chừng).</summary>
public sealed class ApiUnavailableException(bool mayHaveApplied, Exception? inner, string message = "OfficeHub.Api không phản hồi") : Exception(message, inner)
{
    public bool MayHaveApplied { get; } = mayHaveApplied;
}
