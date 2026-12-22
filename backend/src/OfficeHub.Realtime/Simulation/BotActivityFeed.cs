using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Realtime.Simulation;

public sealed class BotActivityFeed
{
    public static readonly TimeSpan Idle = TimeSpan.FromMinutes(BotActivityRoute.OnlineMinutes);

    private sealed class Feed
    {
        public readonly List<BotActivityEvent> Events = [];
        public long Seq;
        public DateTimeOffset LastAt;
    }

    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, Feed> _feeds = new();

    public event Action<string, BotActivityEvent>? Appended;
    public event Action<string>? Cleared;

    public IReadOnlyList<BotActivityEvent> Snapshot(string userId)
    {
        if (!_feeds.TryGetValue(userId, out var f)) return [];
        lock (f) return f.Events.ToList();
    }

    public IReadOnlyList<BotActivityEvent> Append(string userId, IEnumerable<BotActivityEvent> events, DateTimeOffset now)
    {
        var f = _feeds.GetOrAdd(userId, _ => new Feed());
        var result = new List<BotActivityEvent>();
        lock (f)
        {
            f.LastAt = now;
            foreach (var e in events)
            {
                if (e.Kind == BotActivityFeedRoute.SessionEnd)
                {
                    result.Add(e with { Seq = ++f.Seq, At = now });
                    f.Events.Clear();
                    continue;
                }
                if (e.Kind == BotActivityFeedRoute.SessionStart) f.Events.Clear();
                var i = f.Events.FindIndex(x => x.Id == e.Id);
                BotActivityEvent saved;
                if (i >= 0) saved = f.Events[i] = Merge(f.Events[i], e);
                else
                {
                    saved = e with { Seq = ++f.Seq, At = now };
                    f.Events.Add(saved);
                    if (f.Events.Count > BotActivityFeedRoute.BufferSize) f.Events.RemoveRange(0, f.Events.Count - BotActivityFeedRoute.BufferSize);
                }
                result.Add(saved);
            }
            foreach (var e in result) Appended?.Invoke(userId, e);
        }
        return result;
    }

    private static BotActivityEvent Merge(BotActivityEvent old, BotActivityEvent e) => old with
    {
        Kind = e.Kind,
        Title = e.Title ?? old.Title,
        Text = e.Text ?? old.Text,
        Path = e.Path ?? old.Path,
        Diff = e.Diff ?? old.Diff,
        Output = e.Output ?? old.Output,
        Ok = e.Ok ?? old.Ok,
        Task = e.Task ?? old.Task,
        Model = e.Model ?? old.Model,
        Turns = e.Turns ?? old.Turns,
        CostUsd = e.CostUsd ?? old.CostUsd,
    };

    public bool Clear(string userId)
    {
        if (!_feeds.TryRemove(userId, out var f)) return false;
        bool had;
        lock (f) had = f.Events.Count > 0;
        if (had) Cleared?.Invoke(userId);
        return had;
    }

    public List<string> Sweep(DateTimeOffset now)
    {
        var gone = new List<string>();
        foreach (var (userId, f) in _feeds)
        {
            bool stale;
            lock (f) stale = now - f.LastAt > Idle;
            if (stale && Clear(userId)) gone.Add(userId);
        }
        return gone;
    }

    public static BotActivityEvent? Clean(BotActivityEvent? e, out string? error)
    {
        error = null;
        if (e is null) { error = "Sự kiện rỗng"; return null; }
        if (e.Kind is null || !BotActivityFeedRoute.Kinds.Contains(e.Kind))
        {
            error = $"kind không hợp lệ: \"{Cut(Line(e.Kind) ?? "", 40)}\" (cho phép: {string.Join(", ", BotActivityFeedRoute.Kinds)})";
            return null;
        }
        if (Line(e.Id) is not { } id) { error = "Thiếu id sự kiện"; return null; }
        return new BotActivityEvent(
            Cut(id, BotActivityFeedRoute.MaxId), e.Kind,
            Title: Cut(Line(e.Title), BotActivityFeedRoute.MaxTitle),
            Text: Cut(Multi(e.Text), BotActivityFeedRoute.MaxText),
            Path: Cut(Line(e.Path), BotActivityFeedRoute.MaxPath),
            Diff: CutDiff(Multi(e.Diff)),
            Output: CutTail(Multi(e.Output), BotActivityFeedRoute.MaxOutput),
            Ok: e.Ok,
            Task: Cut(Line(e.Task), BotActivityFeedRoute.MaxTask),
            Model: Cut(Line(e.Model), BotActivityFeedRoute.MaxModel),
            Turns: e.Turns is >= 0 ? e.Turns : null,
            CostUsd: e.CostUsd is >= 0 ? e.CostUsd : null);
    }

    private static string? Multi(string? s)
    {
        if (string.IsNullOrEmpty(s)) return null;
        var r = new string(s.Where(c => c is '\n' or '\t' || !char.IsControl(c)).ToArray());
        return r.Trim().Length == 0 ? null : r;
    }

    private static string? Line(string? s)
    {
        if (string.IsNullOrEmpty(s)) return null;
        var r = new string(s.Select(c => char.IsControl(c) ? ' ' : c).ToArray()).Trim();
        return r.Length == 0 ? null : r;
    }

    [return: System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(s))]
    private static string? Cut(string? s, int max) => s is null || s.Length <= max ? s : s[..(max - 1)] + "…";

    private static string? CutTail(string? s, int max) => s is null || s.Length <= max ? s : "…" + s[^(max - 1)..];

    private static string? CutDiff(string? s)
    {
        if (s is null) return null;
        var lines = s.Split('\n');
        if (lines.Length > BotActivityFeedRoute.MaxDiffLines)
            s = string.Join('\n', lines.Take(BotActivityFeedRoute.MaxDiffLines - 1)) + "\n…";
        return Cut(s, BotActivityFeedRoute.MaxDiffChars);
    }
}
