using System.Text.RegularExpressions;

namespace OfficeHub.BuildingBlocks.Text;

public static partial class MentionCodes
{
    [GeneratedRegex(@"(?<![\p{L}\p{N}_.@])@([\p{L}\p{N}_.\-]{2,40})", RegexOptions.CultureInvariant)]
    private static partial Regex MentionRegex();

    public static IReadOnlyList<string> Parse(string? content, int max)
    {
        if (string.IsNullOrEmpty(content) || max <= 0) return [];
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var list = new List<string>();
        foreach (Match m in MentionRegex().Matches(content))
        {
            var code = m.Groups[1].Value.TrimEnd('.', '-');
            if (code.Length >= 2 && seen.Add(code)) list.Add(code);
            if (list.Count == max) break;
        }
        return list;
    }
}
