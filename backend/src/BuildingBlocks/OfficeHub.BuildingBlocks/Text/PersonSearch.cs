using System.Globalization;
using System.Text;

namespace OfficeHub.BuildingBlocks.Text;

public static class PersonSearch
{
    public const int MaxTokens = 3;
    public const int MaxTermLength = 40;

    public static string Fold(string? s)
    {
        var sb = new StringBuilder();
        foreach (var c in (s ?? "").Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(c is 'đ' or 'Đ' ? 'd' : char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }

    public static IReadOnlyList<string> Tokens(string? term)
    {
        var t = (term ?? "").Trim();
        if (t.Length > MaxTermLength) t = t[..MaxTermLength];
        return Fold(t).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Distinct().Take(MaxTokens).ToList();
    }

    public static int? Rank(IReadOnlyList<string> tokens, string fullName, string code, string? department = null, string? title = null)
    {
        if (tokens.Count == 0) return 0;
        var name = Words(fullName);
        var fCode = Fold(code);
        var other = Words($"{department} {title}");
        int worst = 0, sum = 0;
        foreach (var t in tokens)
        {
            int tier;
            if (fCode == t) tier = 0;
            else if (name.Length > 0 && name[^1].StartsWith(t, StringComparison.Ordinal)) tier = 1;
            else if (name.Any(w => w.StartsWith(t, StringComparison.Ordinal))) tier = 2;
            else if (fCode.StartsWith(t, StringComparison.Ordinal) || other.Any(w => w.StartsWith(t, StringComparison.Ordinal))) tier = 3;
            else if (name.Any(w => w.Contains(t, StringComparison.Ordinal)) || fCode.Contains(t, StringComparison.Ordinal)
                     || other.Any(w => w.Contains(t, StringComparison.Ordinal))) tier = 4;
            else return null;
            worst = Math.Max(worst, tier);
            sum += tier;
        }
        return worst * 16 + sum;
    }

    public static List<T> Search<T>(IEnumerable<T> people, string? term, int limit, Func<T, string> fullName, Func<T, string> code,
        Func<T, string?>? department = null, Func<T, string?>? title = null)
    {
        var tokens = Tokens(term);
        return people
            .Select(p => (p, rank: Rank(tokens, fullName(p), code(p), department?.Invoke(p), title?.Invoke(p))))
            .Where(x => x.rank is not null)
            .OrderBy(x => x.rank)
            .ThenBy(x => fullName(x.p), StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), ignoreCase: true))
            .Take(limit)
            .Select(x => x.p)
            .ToList();
    }

    private static string[] Words(string? s) => Fold(s).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);

    public static readonly (string From, string To) SqlFoldMap = BuildSqlFoldMap();

    private static (string, string) BuildSqlFoldMap()
    {
        var from = new StringBuilder();
        var to = new StringBuilder();
        foreach (var (start, end) in new[] { (0x00C0, 0x024F), (0x1E00, 0x1EFF) })
            for (var i = start; i <= end; i++)
            {
                var c = (char)i;
                var f = Fold(c.ToString());
                if (f.Length == 1 && f[0] is >= 'a' and <= 'z') { from.Append(c); to.Append(f[0]); }
            }
        return (from.ToString(), to.ToString());
    }
}
