using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Mcp.Infrastructure;

public sealed class BotToolFeed(TimeProvider clock)
{
    private sealed class Session
    {
        public DateTimeOffset LastTool;
        public string? Task;
    }

    private readonly object _lock = new();
    private readonly Dictionary<Guid, DateTimeOffset> _runnerSeen = [];
    private readonly Dictionary<Guid, Session> _sessions = [];

    public void RunnerSeen(Guid userId)
    {
        lock (_lock)
        {
            _runnerSeen[userId] = clock.GetUtcNow();
            _sessions.Remove(userId);
        }
    }

    public IReadOnlyList<BotActivityEvent>? OnToolCall(Guid userId, string tool, string title, string? taskLabel, string? taskCode, bool ok)
    {
        var now = clock.GetUtcNow();
        lock (_lock)
        {
            if (_runnerSeen.TryGetValue(userId, out var seen) && now - seen < TimeSpan.FromMinutes(BotActivityRoute.OnlineMinutes)) return null;
            var ev = new BotActivityEvent(NewId(), "tool", Title: title, Text: taskCode is null ? tool : $"{tool} {taskCode}", Ok: ok);
            if (_sessions.TryGetValue(userId, out var s))
            {
                s.LastTool = now;
                s.Task = taskLabel ?? s.Task;
                return [ev];
            }
            _sessions[userId] = new Session { LastTool = now, Task = taskLabel };
            return [new BotActivityEvent(NewId(), BotActivityFeedRoute.SessionStart, Task: taskLabel), ev];
        }
    }

    public IReadOnlyList<(Guid UserId, BotActivityEvent Event)> Sweep()
    {
        var now = clock.GetUtcNow();
        lock (_lock)
        {
            foreach (var id in _runnerSeen.Where(p => now - p.Value >= TimeSpan.FromMinutes(BotActivityRoute.OnlineMinutes)).Select(p => p.Key).ToList())
                _runnerSeen.Remove(id);
            var ended = new List<(Guid, BotActivityEvent)>();
            foreach (var (id, s) in _sessions.Where(p => now - p.Value.LastTool >= TimeSpan.FromMinutes(BotWork.TaskWindowMinutes)).ToList())
            {
                _sessions.Remove(id);
                ended.Add((id, new BotActivityEvent(NewId(), BotActivityFeedRoute.SessionEnd, Task: s.Task)));
            }
            return ended;
        }
    }

    private static string NewId() => "mcp-" + Guid.NewGuid().ToString("n");
}

public sealed class BotToolFeedSweeper(BotToolFeed feed, BotPresenceReporter reporter, ILogger<BotToolFeedSweeper> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
        {
            foreach (var (userId, ev) in feed.Sweep())
            {
                try
                {
                    await reporter.SendFeedAsync(userId, [ev]);
                }
                catch (Exception e)
                {
                    log.LogWarning("Gửi session_end cho Realtime thất bại: {Message}", e.Message);
                }
            }
        }
    }
}
