using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Realtime.Auth;

namespace OfficeHub.Realtime.Screens;

public sealed record ScreenDto(string RoomId, string RoomName, string AssetId, string Title, string FileName, string ContentType, string Kind,
    string Url, bool Inline, string ByName, string At, bool Live = false, string? Markdown = null);

public sealed class RoomScreens(IHttpClientFactory http, TimeProvider clock, ILogger<RoomScreens> log)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(170);
    public const string DocPathPrefix = "/rt/screens/doc";
    private static readonly TimeSpan PresignedLife = TimeSpan.FromMinutes(30), RefreshBefore = TimeSpan.FromMinutes(8);
    private readonly ConcurrentDictionary<string, (ScreenDto Screen, DateTimeOffset Expires)> _screens = new();

    private sealed class DocShow
    {
        public required string Token { get; init; }
        public required string Cookie { get; init; }
        public required Guid AssetId { get; init; }
        public required string FileUrl { get; set; }
        public required DateTimeOffset FileUrlExpires { get; set; }
        public readonly SemaphoreSlim Gate = new(1, 1);
    }
    private readonly ConcurrentDictionary<string, DocShow> _docs = new();

    public ScreenDto? Get(string roomId)
    {
        if (!_screens.TryGetValue(roomId, out var s)) return null;
        if (s.Expires > clock.GetUtcNow()) return s.Screen;
        _screens.TryRemove(roomId, out _);
        return null;
    }

    public void Set(ScreenDto screen)
    {
        _screens[screen.RoomId] = (screen, clock.GetUtcNow() + Lifetime);
        if (_docs.TryGetValue(screen.RoomId, out var d) && screen.Url != DocUrl(screen.RoomId, d.Token)) _docs.TryRemove(screen.RoomId, out _);
    }

    public bool Clear(string roomId)
    {
        _docs.TryRemove(roomId, out _);
        return _screens.TryRemove(roomId, out _);
    }

    public static string DocUrl(string roomId, string token) => $"{DocPathPrefix}/{roomId}/{token}";

    public async Task<string?> ResolveDocAsync(string roomId, string token, CancellationToken ct)
    {
        if (Get(roomId) is null || !_docs.TryGetValue(roomId, out var d)
            || !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(System.Text.Encoding.ASCII.GetBytes(d.Token), System.Text.Encoding.ASCII.GetBytes(token ?? "")))
            return null;
        if (d.FileUrlExpires - clock.GetUtcNow() > RefreshBefore) return d.FileUrl;
        await d.Gate.WaitAsync(ct);
        try
        {
            if (d.FileUrlExpires - clock.GetUtcNow() > RefreshBefore) return d.FileUrl;
            var (status, file) = await GetAsync(http.CreateClient(SessionValidator.HttpClientName), $"/api/documents/assets/{d.AssetId}/file?present=true", d.Cookie, ct);
            var url = status == HttpStatusCode.OK ? FileUrlOf(file) : null;
            if (url is null)
            {
                log.LogInformation("Màn hình phòng {Room}: không làm mới được link tài liệu ({Status}) → tắt", roomId, status);
                Clear(roomId);
                return null;
            }
            (d.FileUrl, d.FileUrlExpires) = (url, clock.GetUtcNow() + PresignedLife);
            return url;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Màn hình phòng {Room}: Api không phản hồi khi làm mới link ({Message})", roomId, ex.Message);
            return d.FileUrlExpires > clock.GetUtcNow() ? d.FileUrl : null;
        }
        finally { d.Gate.Release(); }
    }

    private static string? FileUrlOf(string fileJson)
    {
        try
        {
            using var f = JsonDocument.Parse(fileJson);
            var url = f.RootElement.GetProperty("url").GetString();
            return url is not null && Uri.TryCreate(url, UriKind.Absolute, out var u) && (u.Scheme == "https" || u.Scheme == "http") ? url : null;
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException) { return null; }
    }

    public async Task<(ScreenDto? Screen, string? Error)> FetchAsync(string? authCookie, Guid assetId, Simulation.Room room, string byName, CancellationToken ct)
    {
        if (authCookie is null) return (null, "Phiên đăng nhập đã hết hiệu lực");
        try
        {
            var client = http.CreateClient(SessionValidator.HttpClientName);
            var (s1, detail) = await GetAsync(client, $"/api/documents/assets/{assetId}", authCookie, ct);
            if (s1 != HttpStatusCode.OK) return (null, ErrorFor(s1));
            var (s2, file) = await GetAsync(client, $"/api/documents/assets/{assetId}/file?present=true", authCookie, ct);
            if (s2 != HttpStatusCode.OK) return (null, ErrorFor(s2));
            var screen = Parse(detail, file, room.Id, room.Name, assetId, byName, Instants.Format(clock.GetUtcNow()));
            if (screen is null) return (null, "Không đọc được tài liệu");
            var doc = new DocShow
            {
                Token = Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)), Cookie = authCookie, AssetId = assetId,
                FileUrl = screen.Url, FileUrlExpires = clock.GetUtcNow() + PresignedLife,
            };
            _docs[room.Id] = doc;
            return (screen with { Url = DocUrl(room.Id, doc.Token) }, null);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Chiếu tài liệu: không gọi được Api ({Message})", ex.Message);
            return (null, "Máy chủ tài liệu chưa sẵn sàng, thử lại sau");
        }
    }

    private static async Task<(HttpStatusCode, string)> GetAsync(HttpClient client, string path, string cookie, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, path);
        req.Headers.Add("Cookie", cookie);
        using var res = await client.SendAsync(req, ct);
        return (res.StatusCode, await res.Content.ReadAsStringAsync(ct));
    }

    public static string ErrorFor(HttpStatusCode s) => s switch
    {
        HttpStatusCode.NotFound or HttpStatusCode.Forbidden => "Không tìm thấy tài liệu hoặc bạn không có quyền xem",
        HttpStatusCode.Gone => "File đã bị huỷ theo hạn lưu trữ",
        HttpStatusCode.Unauthorized => "Phiên đăng nhập đã hết hiệu lực",
        _ => "Chưa lấy được tài liệu, thử lại sau",
    };

    public static ScreenDto? Parse(string detailJson, string fileJson, string roomId, string roomName, Guid assetId, string byName, string at)
    {
        try
        {
            using var d = JsonDocument.Parse(detailJson);
            using var f = JsonDocument.Parse(fileJson);
            var title = d.RootElement.GetProperty("asset").GetProperty("title").GetString();
            var fr = f.RootElement;
            var url = fr.GetProperty("url").GetString();
            if (title is null || url is null || !Uri.TryCreate(url, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http")) return null;
            return new ScreenDto(roomId, roomName, assetId.ToString(), title, fr.GetProperty("fileName").GetString() ?? "",
                fr.GetProperty("contentType").GetString() ?? "", fr.GetProperty("kind").GetString() ?? "Other", url,
                fr.GetProperty("inline").GetBoolean(), byName, at);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
    }
}
