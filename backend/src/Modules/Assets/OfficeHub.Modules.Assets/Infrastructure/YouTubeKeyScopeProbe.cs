using Microsoft.Extensions.Options;
using OfficeHub.Modules.Assets.Contracts;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

/// <summary>
/// Dò quyền hạn của khoá YouTube (TEST-299) bằng cách GỌI THỬ các API Google trong <see cref="YouTubeKeyScopeRules.Probes"/> — song song, mỗi lời
/// gọi có timeout riêng, một API lỗi không làm hỏng kết quả chung. Khoá chỉ đi qua header <c>X-Goog-Api-Key</c> tới host cố định (hoặc
/// <c>YouTube__ProbeUrl</c> khi test); không ghi log khoá / nguyên văn lỗi Google. Không lưu kết quả.
/// </summary>
internal sealed class YouTubeKeyScopeProbe(IHttpClientFactory factory, IOptions<YouTubeSettings> options)
{
    public async Task<YouTubeKeyScope> ProbeAsync(string key, CancellationToken ct)
    {
        var rows = await Task.WhenAll(YouTubeKeyScopeRules.Probes.Select(p => ProbeOneAsync(p, key, ct)));
        return YouTubeKeyScopeRules.Assess([YouTubeKeyScopeRules.YouTubeRow(), .. rows]);
    }

    private async Task<YouTubeKeyApiProbe> ProbeOneAsync(YouTubeKeyProbeDef def, string key, CancellationToken ct)
    {
        var baseUrl = options.Value.ProbeUrl;
        var url = string.IsNullOrWhiteSpace(baseUrl) ? def.Url : $"{baseUrl.TrimEnd('/')}/{def.Id}/{def.PathAndQuery}";
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(YouTubeKeyScopeRules.ProbeTimeout);
        int? status = null;
        string? body = null;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.Add("X-Goog-Api-Key", key);
            foreach (var (k, v) in def.Headers) req.Headers.Add(k, v);
            using var res = await factory.CreateClient(YouTubeApi.HttpClientName).SendAsync(req, cts.Token);
            status = (int)res.StatusCode;
            body = await res.Content.ReadAsStringAsync(cts.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            status = null; // mạng / quá giờ → Không xác định được
        }
        return YouTubeKeyScopeRules.Row(def, YouTubeKeyScopeRules.Classify(status, body));
    }
}
