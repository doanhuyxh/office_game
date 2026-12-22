using System.Globalization;
using OfficeHub.BuildingBlocks.Ai;

namespace OfficeHub.Modules.Audit.Domain;

public sealed record AiUsageRow(Guid SessionId, DateTimeOffset FinishedAt, decimal? SessionCostUsd, string Model,
    long? InputTokens, long? OutputTokens, long? CacheReadTokens, long? CacheWriteTokens, decimal? ModelCostUsd);

public sealed record AiUsageGroup(string Bucket, string Model, int Sessions, long InputTokens, long OutputTokens,
    long CacheReadTokens, long CacheWriteTokens, decimal CostUsd, int CostMissing);

public sealed record AiUsageTotal(string? Bucket, int Sessions, long InputTokens, long OutputTokens, long CacheReadTokens, long CacheWriteTokens,
    decimal CostUsd, int CostMissing);

public sealed record AiUsageSummaryData(IReadOnlyList<AiUsageGroup> Groups, IReadOnlyList<AiUsageTotal> Buckets, AiUsageTotal Total);

public static class AiSessionLedger
{
    public const string Day = "day", Month = "month", Year = "year";
    public const int MaxRangeDays = 366 * 10;

    public sealed record Normalized(string SourceId, string Kind, string Executor, string? TaskCode, decimal? CostUsd, IReadOnlyList<AiSessionModel> Models);

    public static Normalized Normalize(AiUsageSession s)
    {
        var models = new List<AiSessionModel>();
        foreach (var m in (s.Models ?? []).OfType<AiUsageModel>())
        {
            var name = string.IsNullOrWhiteSpace(m.Model) ? AiUsageRoute.UnknownModel : m.Model.Trim();
            if (models.FirstOrDefault(x => x.Model == name) is { } same)
            {
                same.InputTokens = Add(same.InputTokens, m.InputTokens);
                same.OutputTokens = Add(same.OutputTokens, m.OutputTokens);
                same.CacheReadTokens = Add(same.CacheReadTokens, m.CacheReadTokens);
                same.CacheWriteTokens = Add(same.CacheWriteTokens, m.CacheWriteTokens);
                same.CostUsd = Add(same.CostUsd, m.CostUsd);
                continue;
            }
            models.Add(new AiSessionModel
            {
                Model = name, InputTokens = m.InputTokens, OutputTokens = m.OutputTokens,
                CacheReadTokens = m.CacheReadTokens, CacheWriteTokens = m.CacheWriteTokens, CostUsd = m.CostUsd,
            });
        }
        if (models.Count == 0) models.Add(new AiSessionModel { Model = AiUsageRoute.UnknownModel });

        var cost = s.CostUsd;
        if (models.Count == 1 && models[0].CostUsd is null) models[0].CostUsd = cost;
        if (cost is null && models.All(m => m.CostUsd is not null)) cost = models.Sum(m => m.CostUsd!.Value);

        return new Normalized(s.SourceId!.Trim(), s.Kind ?? AiUsageRoute.DefaultKind,
            string.IsNullOrWhiteSpace(s.Executor) ? AiUsageRoute.DefaultExecutor : s.Executor.Trim(),
            string.IsNullOrWhiteSpace(s.TaskCode) ? null : s.TaskCode.Trim(), cost, models);
    }

    private static long? Add(long? a, long? b) => a is null && b is null ? null : (a ?? 0) + (b ?? 0);
    private static decimal? Add(decimal? a, decimal? b) => a is null && b is null ? null : (a ?? 0) + (b ?? 0);

    public static bool IsGroup(string? group) => group is Day or Month or Year;

    public static bool TryKind(string? kind, out string? value)
    {
        value = string.IsNullOrWhiteSpace(kind) ? null : kind.Trim().ToLowerInvariant();
        return value is null || AiUsageRoute.Kinds.Contains(value);
    }

    public static bool TryStatus(string? status, out string? value)
    {
        value = string.IsNullOrWhiteSpace(status) ? null : status.Trim().ToLowerInvariant();
        return value is null || AiUsageRoute.Statuses.Contains(value);
    }

    public static (DateOnly From, DateOnly To)? ParseRange(string? from, string? to, string group, DateOnly today, out string? errorField)
    {
        errorField = null;
        DateOnly t = today, f;
        if (!string.IsNullOrWhiteSpace(to) && !TryDate(to, out t)) { errorField = "to"; return null; }
        if (!string.IsNullOrWhiteSpace(from))
        {
            if (!TryDate(from, out f)) { errorField = "from"; return null; }
        }
        else f = group switch
        {
            Month => new DateOnly(t.Year, t.Month, 1).AddMonths(-11),
            Year => new DateOnly(t.Year - 4, 1, 1),
            _ => t.AddDays(-29),
        };
        if (f > t || t.DayNumber - f.DayNumber > MaxRangeDays) { errorField = "from"; return null; }
        return (f, t);
    }

    private static bool TryDate(string s, out DateOnly d) =>
        DateOnly.TryParseExact(s.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d);

    public static string BucketOf(DateTimeOffset finishedAt, TimeZoneInfo tz, string group)
    {
        var local = TimeZoneInfo.ConvertTime(finishedAt, tz);
        return group switch
        {
            Month => local.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            Year => local.ToString("yyyy", CultureInfo.InvariantCulture),
            _ => local.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        };
    }

    public static AiUsageSummaryData Summarize(IEnumerable<AiUsageRow> rows, string group, TimeZoneInfo tz)
    {
        var list = rows.Select(r => (Bucket: BucketOf(r.FinishedAt, tz, group), Row: r)).ToList();
        var groups = list.GroupBy(x => (x.Bucket, x.Row.Model))
            .Select(g => new AiUsageGroup(g.Key.Bucket, g.Key.Model,
                g.Select(x => x.Row.SessionId).Distinct().Count(),
                g.Sum(x => x.Row.InputTokens ?? 0), g.Sum(x => x.Row.OutputTokens ?? 0),
                g.Sum(x => x.Row.CacheReadTokens ?? 0), g.Sum(x => x.Row.CacheWriteTokens ?? 0),
                g.Sum(x => x.Row.ModelCostUsd ?? 0), g.Count(x => x.Row.ModelCostUsd is null)))
            .OrderBy(g => g.Bucket, StringComparer.Ordinal).ThenByDescending(g => g.CostUsd).ThenBy(g => g.Model, StringComparer.Ordinal)
            .ToList();
        var buckets = list.GroupBy(x => x.Bucket).OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => Total(g.Key, g.Select(x => x.Row))).ToList();
        return new AiUsageSummaryData(groups, buckets, Total(null, list.Select(x => x.Row)));
    }

    private static AiUsageTotal Total(string? bucket, IEnumerable<AiUsageRow> rows)
    {
        var all = rows.ToList();
        var sessions = all.GroupBy(r => r.SessionId).Select(g => g.First().SessionCostUsd).ToList();
        return new AiUsageTotal(bucket, sessions.Count,
            all.Sum(r => r.InputTokens ?? 0), all.Sum(r => r.OutputTokens ?? 0), all.Sum(r => r.CacheReadTokens ?? 0), all.Sum(r => r.CacheWriteTokens ?? 0),
            sessions.Sum(c => c ?? 0), sessions.Count(c => c is null));
    }

    public sealed record Scope(Guid? UserId);

    public static (Scope? Scope, string? Error) ResolveScope(Guid me, bool isAdminOrHr, string? userId)
    {
        if (string.IsNullOrWhiteSpace(userId)) return (new Scope(me), null);
        var v = userId.Trim();
        if (string.Equals(v, "all", StringComparison.OrdinalIgnoreCase)) return isAdminOrHr ? (new Scope(null), null) : (null, "forbidden");
        if (!Guid.TryParse(v, out var id)) return (null, "invalid");
        return id == me || isAdminOrHr ? (new Scope(id), null) : (null, "forbidden");
    }
}
