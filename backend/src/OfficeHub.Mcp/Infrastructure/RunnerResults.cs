using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Mcp.Infrastructure;

/// <summary>
/// TEST-281: kết quả của các đường agent-runner gọi (<c>/mcp/presence</c>, <c>/mcp/activity…</c>, <c>/mcp/usage</c>, <c>/mcp/transcript…</c>).
/// Api / Realtime tạm không phản hồi → 503 kèm <c>Retry-After</c> (<see cref="ApiRetry.RetryAfterSeconds"/> s) + log Warning lỗi gốc;
/// log request của 503 có Retry-After cũng xuống Warning (HostingExtensions). Không phải bot → 403 như cũ.
/// </summary>
public static class RunnerResults
{
    public const string ApiUnavailable = "Máy chủ OfficeHub tạm không phản hồi (có thể đang cập nhật), thử lại sau khoảng 30 giây.";

    /// <summary>Lỗi tạm thời khi gọi Api / Realtime: không kết nối được, Api trả lỗi khi xác định bot, hết thời gian chờ (không phải do client huỷ).</summary>
    public static bool IsTransient(Exception e, HttpContext http) =>
        e is ApiUnavailableException or HttpRequestException || e is TaskCanceledException && !http.RequestAborted.IsCancellationRequested;

    /// <summary>503 + <c>Retry-After</c>. Có <paramref name="cause"/> → log Warning (loại lỗi + thông điệp, không có token / body).</summary>
    public static IResult Unavailable(HttpContext http, string? detail = null, Exception? cause = null)
    {
        if (cause is not null)
            http.RequestServices.GetService<ILoggerFactory>()?.CreateLogger(typeof(RunnerResults).FullName!)
                .LogWarning("{Path}: Api / Realtime tạm không phản hồi — {Error}: {Message}", http.Request.Path.Value, cause.GetType().Name, cause.Message);
        http.Response.Headers.RetryAfter = ApiRetry.RetryAfterSeconds.ToString();
        return Results.Problem(detail ?? ApiUnavailable, statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    /// <summary>Kết quả relay (status + lỗi): 503 → kèm Retry-After; khác → ProblemDetails như cũ.</summary>
    public static IResult Problem(HttpContext http, int status, string? error) =>
        status == StatusCodes.Status503ServiceUnavailable ? Unavailable(http, error) : Results.Problem(error, statusCode: status);

    /// <summary><see cref="BotWork.PresencePath"/>: agent-runner báo bot đang làm / rảnh / lỗi (TEST-118). Api tắt → 503, không phải 403.</summary>
    public static async Task<IResult> PresenceAsync(BotPresenceReport? body, HttpContext http, BotPresenceReporter reporter)
    {
        if (body is null || !BotPresenceReporter.IsPresenceState(body.State))
            return Results.Problem($"state phải là \"{BotWork.Working}\", \"{BotWork.Idle}\" hoặc \"{BotWork.Error}\"", statusCode: StatusCodes.Status400BadRequest);
        try
        {
            return await reporter.ReportPresenceAsync(http.Request.Headers.Authorization.ToString(), http.Connection.RemoteIpAddress?.ToString(), body) switch
            {
                null => Results.Problem("Chỉ tài khoản bot (HR đánh dấu) mới hiện trong văn phòng 3D", statusCode: StatusCodes.Status403Forbidden),
                false => Unavailable(http, "Văn phòng 3D không nhận trạng thái lúc này"),
                true => Results.NoContent(),
            };
        }
        catch (Exception e) when (IsTransient(e, http))
        {
            return Unavailable(http, cause: e);
        }
    }
}
