using System.Text.RegularExpressions;

namespace OfficeHub.Api;

public static partial class CspReportLog
{
    public const int MaxLength = 2000;

    public static string Sanitize(string body)
    {
        var safe = LongSecret().Replace(QueryOrFragment().Replace(body, "$1***"), "***");
        return safe.Length > MaxLength ? safe[..MaxLength] : safe;
    }

    [GeneratedRegex(@"([?#])[^""\s\\?#]+(?:[?#][^""\s\\?#]*)*")]
    private static partial Regex QueryOrFragment();

    [GeneratedRegex(@"[A-Za-z0-9_\-]{40,}")]
    private static partial Regex LongSecret();
}
