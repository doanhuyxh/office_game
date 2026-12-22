using Microsoft.AspNetCore.SignalR;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.Realtime.Hubs;

namespace OfficeHub.Realtime.Simulation;

public sealed record BotWatchEventDto(string Id, string Kind, string? Title, string? Text, string? Path, string? Diff, string? Output,
    bool? Ok, string? Task, string? Model, int? Turns, double? CostUsd, long Seq, string At);

public sealed record BotWatchDto(string BotId, string Name, bool? Busy, string? Task, BotWatchEventDto[] Events);

public sealed record BotActivityDto(string BotId, BotWatchEventDto[] Events, bool? Busy = null, string? Task = null, bool Cleared = false);

public sealed class BotWatch : IDisposable
{
    public static readonly TimeSpan Grace = TimeSpan.FromSeconds(3);
    public const double Slack = 1;
    public static readonly TimeSpan FlushEvery = TimeSpan.FromMilliseconds(250);

    public const string EndedRange = "range";
    public const string EndedOffline = "offline";
    public const string EndedLeft = "left";

    private sealed class Watch
    {
        public required string ConnectionId { get; init; }
        public required string WatcherId { get; init; }
        public required string BotId { get; init; }
        public readonly List<BotActivityEvent> Pending = [];
        public bool ClearedPending;
        public (bool? Busy, string? Task) Sent;
        public DateTimeOffset? MismatchSince;
    }

    private readonly Presence _presence;
    private readonly BotPresence _bots;
    private readonly OfficeMap _map;
    private readonly BotActivityFeed _feed;
    private readonly Lock _lock = new();
    private readonly Dictionary<string, Watch> _byConnection = [];

    public BotWatch(Presence presence, BotPresence bots, OfficeMap map, BotActivityFeed feed)
    {
        (_presence, _bots, _map, _feed) = (presence, bots, map, feed);
        feed.Appended += OnAppended;
        feed.Cleared += OnCleared;
    }

    public void Dispose()
    {
        _feed.Appended -= OnAppended;
        _feed.Cleared -= OnCleared;
    }

    public (BotWatchDto? Result, string? Error) Start(string connectionId, string watcherId, string botUserId)
    {
        if (!_presence.TryGet(watcherId, out var viewer) || viewer.ConnectionId != connectionId)
            return (null, "Hãy vào văn phòng 3D trước khi xem bot");
        if (string.IsNullOrWhiteSpace(botUserId) || !_bots.TryGet(botUserId, out var bot) || _presence.TryGet(botUserId, out _))
            return (null, "Người này không phải bot đang hiện trong văn phòng");
        float vx, vz;
        lock (viewer) (vx, vz) = (viewer.X, viewer.Z);
        if (!_map.CanHear(vx, vz, bot.X, bot.Z)) return (null, "Hãy lại gần hơn để xem");
        lock (_lock)
            _byConnection[connectionId] = new Watch { ConnectionId = connectionId, WatcherId = watcherId, BotId = botUserId, Sent = (bot.Busy, bot.Task) };
        var events = _feed.Snapshot(botUserId).Select(ToDto).ToArray();
        return (new BotWatchDto(botUserId, bot.Name, bot.Busy, bot.Task, events), null);
    }

    public bool Stop(string connectionId)
    {
        lock (_lock) return _byConnection.Remove(connectionId);
    }

    public List<(string ConnectionId, BotActivityDto Push)> Flush()
    {
        var pushes = new List<(string, BotActivityDto)>();
        lock (_lock)
        {
            foreach (var w in _byConnection.Values)
            {
                var state = _bots.TryGet(w.BotId, out var bot) ? (bot.Busy, bot.Task) : w.Sent;
                if (w.Pending.Count == 0 && !w.ClearedPending && state == w.Sent) continue;
                pushes.Add((w.ConnectionId, new BotActivityDto(w.BotId, [.. w.Pending.Select(ToDto)], state.Busy, state.Task, w.ClearedPending)));
                w.Pending.Clear();
                w.ClearedPending = false;
                w.Sent = state;
            }
        }
        return pushes;
    }

    public List<(string ConnectionId, string BotId, string Reason)> Sweep(DateTimeOffset now)
    {
        var ended = new List<(string, string, string)>();
        lock (_lock)
        {
            foreach (var w in _byConnection.Values.ToList())
            {
                if (!_presence.TryGet(w.WatcherId, out var viewer) || viewer.ConnectionId != w.ConnectionId) { End(w, EndedLeft, ended); continue; }
                if (!_bots.TryGet(w.BotId, out var bot) || _presence.TryGet(w.BotId, out _)) { End(w, EndedOffline, ended); continue; }
                float vx, vz;
                lock (viewer) (vx, vz) = (viewer.X, viewer.Z);
                if (_map.CanHear(vx, vz, bot.X, bot.Z, Slack)) { w.MismatchSince = null; continue; }
                w.MismatchSince ??= now;
                if (now - w.MismatchSince >= Grace) End(w, EndedRange, ended);
            }
        }
        return ended;
    }

    private void End(Watch w, string reason, List<(string, string, string)> ended)
    {
        _byConnection.Remove(w.ConnectionId);
        ended.Add((w.ConnectionId, w.BotId, reason));
    }

    private void OnAppended(string userId, BotActivityEvent e)
    {
        lock (_lock)
        {
            foreach (var w in _byConnection.Values)
            {
                if (w.BotId != userId) continue;
                var i = w.Pending.FindIndex(x => x.Id == e.Id);
                if (i >= 0) w.Pending[i] = e;
                else w.Pending.Add(e);
            }
        }
    }

    private void OnCleared(string userId)
    {
        lock (_lock)
        {
            foreach (var w in _byConnection.Values)
            {
                if (w.BotId != userId) continue;
                w.Pending.Clear();
                w.ClearedPending = true;
            }
        }
    }

    private static BotWatchEventDto ToDto(BotActivityEvent e) => new(e.Id, e.Kind, e.Title, e.Text, e.Path, e.Diff, e.Output, e.Ok,
        e.Task, e.Model, e.Turns, (double?)e.CostUsd, e.Seq, e.At is { } at ? Instants.Format(at) : "");
}

public sealed class BotWatchGuard(BotWatch watch, IHubContext<OfficeRoomHub, IOfficeClient> hub, TimeProvider clock, ILogger<BotWatchGuard> log)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(BotWatch.FlushEvery);
        var tick = 0;
        while (await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                if (++tick % 4 == 0)
                    foreach (var (conn, botId, reason) in watch.Sweep(clock.GetUtcNow()))
                        await hub.Clients.Client(conn).BotWatchEnded(botId, reason);
                foreach (var (conn, push) in watch.Flush())
                    await hub.Clients.Client(conn).BotActivity(push);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Lỗi phát luồng xem bot");
            }
        }
    }
}
