using System.Collections.Frozen;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using ModelContextProtocol.Server;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Mcp.Infrastructure;

public sealed class BotPresenceReporter(IHttpClientFactory http, IMemoryCache cache, IOptions<ChatSettings> chat, BotToolFeed toolFeed, ILogger<BotPresenceReporter> log)
{
    public const string RealtimeClientName = "officehub-realtime";
    private const int IdentityCacheMinutes = 5;
    private static readonly HashSet<string> TaskTools = ["get_task", "update_task_status", "update_task", "comment_task", "list_task_comments"];
    private static readonly string[] TargetArgs = ["task", "project", "document", "request", "meeting", "department", "position", "employee", "place"];

    private static readonly FrozenDictionary<string, string> Titles = typeof(BotPresenceReporter).Assembly.GetTypes()
        .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Static))
        .Select(m => m.GetCustomAttribute<McpServerToolAttribute>())
        .Where(a => a?.Name is not null)
        .ToFrozenDictionary(a => a!.Name!, a => a!.Title ?? a.Name!);

    private sealed record Caller(Guid UserId, string Name, string? Look, string? Zone);

    public void Report(string? authorization, string? clientIp, string? tool, IDictionary<string, JsonElement>? args, bool ok)
    {
        if (string.IsNullOrEmpty(authorization) || string.IsNullOrEmpty(tool) || string.IsNullOrEmpty(chat.Value.McpRealtimeKey)) return;
        var activity = Describe(tool, args);
        _ = Task.Run(async () =>
        {
            try
            {
                if (await GetCallerAsync(authorization, clientIp) is not { } caller) return;
                var (busy, task) = await WorkAsync(authorization, clientIp, tool, args, touch: ok);
                if (ok) await SendAsync(new BotActivity(caller.UserId, caller.Name, caller.Look, caller.Zone, activity, busy, task));
                if (toolFeed.OnToolCall(caller.UserId, tool, Titles.GetValueOrDefault(tool, tool), task, TaskCodeOf(tool, args, ok ? task : null), ok) is { } events)
                    await SendFeedAsync(caller.UserId, events);
            }
            catch (Exception e)
            {
                log.LogWarning("Báo bot online cho Realtime thất bại: {Message}", e.Message);
            }
        });
    }

    public async Task<bool?> ReportPresenceAsync(string authorization, string? clientIp, BotPresenceReport body)
    {
        if (string.IsNullOrEmpty(chat.Value.McpRealtimeKey)) return false;
        if (await GetCallerAsync(authorization, clientIp) is not { } caller) return null;
        toolFeed.RunnerSeen(caller.UserId);
        var (busy, task, activity, error) = Presence(body);
        return await SendAsync(new BotActivity(caller.UserId, caller.Name, caller.Look, caller.Zone, activity, busy, task, FromRunner: true, Error: error));
    }

    internal static bool IsPresenceState(string? state) => state is BotWork.Working or BotWork.Idle or BotWork.Error;

    internal static (bool Busy, string? Task, string Activity, BotError? Error) Presence(BotPresenceReport body)
    {
        if (body.State == BotWork.Error)
        {
            var text = Clip(OneLine(body.Error), BotWork.MaxError) ?? "Lỗi";
            var errTask = Clip(OneLine(body.Task), BotWork.MaxTask);
            var code = errTask?.Split(" · ", 2)[0];
            var bubble = Clip(code is null ? $"⚠ {text}" : $"⚠ {code} · {text}", BotWork.MaxActivity)!;
            return (false, null, bubble, new BotError(text, errTask, body.TaskId, body.ProjectId));
        }
        var busy = body.State == BotWork.Working;
        var task = busy ? Clip(body.Task, BotWork.MaxTask) : null;
        var activity = busy ? Clip(body.Activity, BotWork.MaxActivity) ?? task ?? "Đang làm việc" : BotWork.IdleBubble;
        return (busy, task, activity, null);
    }

    private static string? OneLine(string? s) =>
        s is null ? null : string.Create(s.Length, s, static (span, src) => { for (var i = 0; i < src.Length; i++) span[i] = char.IsControl(src[i]) ? ' ' : src[i]; });

    public async Task<bool?> ReportActivityAsync(string authorization, string? clientIp, IReadOnlyList<BotActivityEvent> events)
    {
        if (string.IsNullOrEmpty(chat.Value.McpRealtimeKey)) return false;
        if (await GetCallerAsync(authorization, clientIp) is not { } caller) return null;
        toolFeed.RunnerSeen(caller.UserId);
        return await SendFeedAsync(caller.UserId, events);
    }

    internal async Task<bool> SendFeedAsync(Guid userId, IReadOnlyList<BotActivityEvent> events)
    {
        if (string.IsNullOrEmpty(chat.Value.McpRealtimeKey)) return false;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, BotActivityFeedRoute.Path)
                { Content = JsonContent.Create(new BotActivityBatch(userId, events), options: OfficeHubApi.Json) };
            req.Headers.Add(BotActivityRoute.KeyHeader, chat.Value.McpRealtimeKey);
            using var res = await http.CreateClient(RealtimeClientName).SendAsync(req);
            if (res.IsSuccessStatusCode) return true;
            log.LogWarning("Chuyển {Count} sự kiện hoạt động cho Realtime: {Status}", events.Count, (int)res.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Chuyển sự kiện hoạt động cho Realtime thất bại: {Message}", e.Message);
        }
        return false;
    }

    private static string? Clip(string? s, int max) =>
        string.IsNullOrWhiteSpace(s) ? null : (s = string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))).Length > max ? s[..max] + "…" : s;

    private async Task<bool> SendAsync(BotActivity activity)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, BotActivityRoute.Path) { Content = JsonContent.Create(activity, options: OfficeHubApi.Json) };
            req.Headers.Add(BotActivityRoute.KeyHeader, chat.Value.McpRealtimeKey);
            using var res = await http.CreateClient(RealtimeClientName).SendAsync(req);
            if (res.IsSuccessStatusCode) return true;
            log.LogWarning("Báo bot online cho Realtime: {Status}", (int)res.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Báo bot online cho Realtime thất bại: {Message}", e.Message);
        }
        return false;
    }

    private async Task<(bool? Busy, string? Task)> WorkAsync(string authorization, string? clientIp, string tool, IDictionary<string, JsonElement>? args, bool touch)
    {
        var key = "work:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(authorization)));
        if (touch && TaskTools.Contains(tool) && args is not null && args.TryGetValue("task", out var v) && v.ValueKind == JsonValueKind.String
            && v.GetString()?.Trim() is { Length: > 0 } task)
        {
            var label = cache.TryGetValue(key, out string? prev) && prev is not null && SameTask(prev, task) ? prev : await TaskLabelAsync(authorization, clientIp, task);
            cache.Set(key, label, TimeSpan.FromMinutes(BotWork.TaskWindowMinutes));
            return (true, label);
        }
        return cache.TryGetValue(key, out string? current) ? (true, current) : (false, null);
    }

    private static bool SameTask(string label, string task) =>
        label.StartsWith(task, StringComparison.OrdinalIgnoreCase);

    internal static string? TaskCodeOf(string tool, IDictionary<string, JsonElement>? args, string? taskLabel)
    {
        if (!TaskTools.Contains(tool) || args is null || !args.TryGetValue("task", out var v) || v.ValueKind != JsonValueKind.String
            || v.GetString()?.Trim() is not { Length: > 0 } s) return null;
        if (!Guid.TryParse(s, out _)) return s.ToUpperInvariant();
        var code = taskLabel?.Split(" · ", 2)[0];
        return code is null || code == "Việc" || Guid.TryParse(code, out _) ? null : code;
    }

    private async Task<string> TaskLabelAsync(string authorization, string? clientIp, string task)
    {
        var api = http.CreateClient(OfficeHubApi.HttpClientName);
        try
        {
            if (Guid.TryParse(task, out var id))
                return LabelOf((await GetJsonAsync(api, $"/api/projects/tasks/{id}", authorization, clientIp))?["task"] as JsonObject) ?? "Việc";
            var code = task.ToUpperInvariant();
            var mine = await GetJsonAsync(api, "/api/projects/tasks/mine", authorization, clientIp) as JsonArray;
            return LabelOf(mine?.OfType<JsonObject>().FirstOrDefault(t => string.Equals(t["code"]?.GetValue<string>(), code, StringComparison.OrdinalIgnoreCase))) ?? code;
        }
        catch (HttpRequestException)
        {
            return Guid.TryParse(task, out _) ? "Việc" : task.ToUpperInvariant();
        }
    }

    internal static string? LabelOf(JsonObject? t)
    {
        if (t?["code"]?.GetValue<string>() is not { Length: > 0 } code) return null;
        var title = t["title"]?.GetValue<string>();
        return Clip(string.IsNullOrWhiteSpace(title) ? code : $"{code} · {title}", BotWork.MaxTask);
    }

    internal static string Describe(string tool, IDictionary<string, JsonElement>? args)
    {
        var title = Titles.GetValueOrDefault(tool, tool);
        if (args is null) return title;
        if (tool is "send_chat_message" or "speak_in_meeting" && args.TryGetValue("text", out var t) && t.ValueKind == JsonValueKind.String
            && t.GetString()?.Trim() is { Length: > 0 } said)
            return "💬 " + (said.Length > 80 ? said[..80] + "…" : said);
        if (tool == "present_screen") return "🖥 Đang chiếu màn hình";
        if (tool == "present_markdown") return "📝 Đang trình bày";
        if (tool == "go_to" && args.TryGetValue("place", out var pl) && pl.ValueKind == JsonValueKind.String && pl.GetString()?.Trim() is { Length: > 0 } where)
            return "🚶 " + (where.Length > 40 ? where[..40] + "…" : where);
        foreach (var key in TargetArgs)
        {
            if (!args.TryGetValue(key, out var v) || v.ValueKind != JsonValueKind.String) continue;
            var s = v.GetString()?.Trim();
            if (string.IsNullOrEmpty(s) || Guid.TryParse(s, out _)) continue;
            return $"{title} · {(s.Length > 40 ? s[..40] + "…" : s)}";
        }
        return title;
    }

    public async Task<BotActivity?> BotActivityAsync(string authorization, string? clientIp, string activity) =>
        await GetCallerAsync(authorization, clientIp) is { } c ? new BotActivity(c.UserId, c.Name, c.Look, c.Zone, activity) : null;

    public async Task<Guid?> BotUserIdAsync(string authorization, string? clientIp) =>
        (await GetCallerAsync(authorization, clientIp))?.UserId;

    private async Task<Caller?> GetCallerAsync(string authorization, string? clientIp)
    {
        var key = "bot:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(authorization)));
        if (cache.TryGetValue(key, out Caller? cached)) return cached;

        var api = http.CreateClient(OfficeHubApi.HttpClientName);
        var me = await MeAsync(api, authorization, clientIp);
        if (me is null) return null;
        Caller? caller = null;
        if (me["isBot"]?.GetValue<bool>() == true && Guid.TryParse(me["id"]?.GetValue<string>(), out var userId))
        {
            var look = me["avatar"] is { } a ? a.ToJsonString() : null;
            caller = new Caller(userId, me["fullName"]?.GetValue<string>() ?? "Bot", look, await ZoneAsync(api, authorization, clientIp));
        }
        cache.Set(key, caller, TimeSpan.FromMinutes(IdentityCacheMinutes));
        return caller;
    }

    private static async Task<string?> ZoneAsync(HttpClient api, string authorization, string? clientIp)
    {
        var emp = await GetJsonAsync(api, "/api/org/employees/me", authorization, clientIp);
        if (!Guid.TryParse(emp?["employee"]?["departmentId"]?.GetValue<string>(), out var deptId)) return null;
        if (await GetJsonAsync(api, "/api/org/departments", authorization, clientIp) is not JsonArray depts) return null;
        var byId = depts.OfType<JsonObject>()
            .Where(d => Guid.TryParse(d["id"]?.GetValue<string>(), out _))
            .ToDictionary(d => Guid.Parse(d["id"]!.GetValue<string>()));
        for (var i = 0; i < 20 && byId.TryGetValue(deptId, out var d); i++)
        {
            if (d["mapZone"]?.GetValue<string>() is { Length: > 0 } zone) return zone;
            if (!Guid.TryParse(d["parentId"]?.GetValue<string>(), out deptId)) break;
        }
        return null;
    }

    internal IReadOnlyList<TimeSpan> RetryDelays { get; init; } = ApiRetry.DefaultDelays;

    private async Task<JsonNode?> MeAsync(HttpClient api, string authorization, string? clientIp)
    {
        HttpRequestMessage NewRequest()
        {
            var req = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
            req.Headers.TryAddWithoutValidation("Authorization", authorization);
            if (clientIp is not null) req.Headers.TryAddWithoutValidation("X-Forwarded-For", clientIp);
            req.Headers.TryAddWithoutValidation("User-Agent", UserAgents.McpInternal);
            return req;
        }
        using var res = await ApiRetry.SendAsync(api, NewRequest, log, CancellationToken.None, RetryDelays);
        if (res.IsSuccessStatusCode) return JsonNode.Parse(await res.Content.ReadAsStringAsync());
        if ((int)res.StatusCode is 401 or 403) return null;
        log.LogWarning("Xác định bot: Api trả {Status}", (int)res.StatusCode);
        throw new ApiUnavailableException(false, null, $"OfficeHub.Api trả {(int)res.StatusCode}");
    }

    private static async Task<JsonNode?> GetJsonAsync(HttpClient api, string path, string authorization, string? clientIp)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, path);
        req.Headers.TryAddWithoutValidation("Authorization", authorization);
        if (clientIp is not null) req.Headers.TryAddWithoutValidation("X-Forwarded-For", clientIp);
        req.Headers.TryAddWithoutValidation("User-Agent", UserAgents.McpInternal);
        using var res = await api.SendAsync(req);
        return res.IsSuccessStatusCode ? JsonNode.Parse(await res.Content.ReadAsStringAsync()) : null;
    }
}
