using System.Text;
using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Projects.Domain;

public enum WikiShareState
{
    Active,
    Gone,
}

public sealed record WikiShareNode(Guid Id, Guid? ParentId, int Position, string Title);

public sealed record WikiShareSelection(Guid PageId, bool IncludeChildren);

public static class WikiShareRules
{
    public static readonly IReadOnlyList<int> AllowedDays = [1, 7, 30];
    public const int MaxDays = 90;
    public const int MaxLabel = 200;
    public const int MaxRecipient = 200;
    public const int MinPassword = 4;
    public const int MaxPassword = 100;
    public const int MaxActivePerProject = 100;
    public const int PublicRequestsPerMinute = 60;
    public static readonly TimeSpan UnlockLifetime = TimeSpan.FromHours(24);
    public const int MaxFailuresPerIp = 5;
    public const int MaxFailuresPerLink = 30;
    public static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan NotifyInterval = TimeSpan.FromHours(1);
    public const int MaxViewPageSize = 100;
    public const string NotSharedHref = "wiki-share:not-shared";

    public const string GoneMessage = "Link đã hết hạn hoặc bị thu hồi";
    public const string ManagerOnly = "Chỉ quản lý dự án hoặc HR được chia sẻ sổ tay ra ngoài";
    public const string NoAgent = "Trợ lý AI không tạo / xem / thu hồi link chia sẻ sổ tay — làm trên web";

    public static WikiDenial? ManageDenial(bool canManage, bool byToken)
    {
        if (byToken) return new(403, NoAgent);
        return canManage ? null : new(403, ManagerOnly);
    }

    public static bool CanSeeViews(bool canManage, bool isCreator, bool byToken) => !byToken && (canManage || isCreator);

    public static (DateTimeOffset? At, string? Error) ExpiresAt(int? days, DateOnly? expiresOn, DateTimeOffset now, Func<DateOnly, DateTimeOffset> endOfDay)
    {
        if (days is not null && expiresOn is not null) return (null, "Chọn số ngày hoặc ngày hết hạn, không chọn cả hai");
        if (expiresOn is { } d)
        {
            var at = endOfDay(d);
            if (at <= now) return (null, "Ngày hết hạn phải sau hôm nay");
            if (at > now.AddDays(MaxDays)) return (null, $"Hạn tối đa {MaxDays} ngày");
            return (at, null);
        }
        var n = days ?? 7;
        return AllowedDays.Contains(n) ? (now.AddDays(n), null) : (null, "Hạn chỉ chọn 1 ngày, 7 ngày, 30 ngày hoặc một ngày cụ thể");
    }

    public static string? PasswordError(string? password) =>
        string.IsNullOrEmpty(password) ? null
        : password.Length < MinPassword ? $"Mật khẩu tối thiểu {MinPassword} ký tự"
        : password.Length > MaxPassword ? $"Mật khẩu tối đa {MaxPassword} ký tự" : null;

    public static WikiShareState State(DateTimeOffset expiresAt, DateTimeOffset? revokedAt, DateTimeOffset now, bool projectActive, bool hasContent) =>
        revokedAt is null && expiresAt > now && projectActive && hasContent ? WikiShareState.Active : WikiShareState.Gone;

    public static bool IsActive(DateTimeOffset expiresAt, DateTimeOffset? revokedAt, DateTimeOffset now) => revokedAt is null && expiresAt > now;

    public static DateTimeOffset UnlockExpires(DateTimeOffset now, DateTimeOffset linkExpiresAt) =>
        now + UnlockLifetime < linkExpiresAt ? now + UnlockLifetime : linkExpiresAt;

    public static bool UnlockBlocked(int failuresFromIp, int failuresOnLink) => failuresFromIp >= MaxFailuresPerIp || failuresOnLink >= MaxFailuresPerLink;

    public static bool ShouldNotify(bool firstView, bool newDevice, DateTimeOffset? lastNotifiedAt, DateTimeOffset now) =>
        (firstView || newDevice) && (lastNotifiedAt is null || now - lastNotifiedAt.Value >= NotifyInterval);

    public const string ScopeAll = "all";
    public const string ScopePages = "pages";
    public const int MaxSelectedPages = 200;

    public static (string Scope, List<WikiShareSelection> Pages, (string Field, string Message)? Error) Selection(string? scope,
        IReadOnlyList<WikiShareSelection>? pages, Guid? pageId, bool includeChildren)
    {
        var s = string.IsNullOrWhiteSpace(scope) ? ScopePages : scope.Trim().ToLowerInvariant();
        if (s == ScopeAll) return (ScopeAll, [], null);
        if (s != ScopePages) return (s, [], ("scope", "Phạm vi chỉ là toàn bộ sổ tay (all) hoặc chọn trang (pages)"));
        var list = pages is { Count: > 0 } ? pages.ToList() : pageId is { } one ? [new WikiShareSelection(one, includeChildren)] : [];
        if (list.Count == 0) return (s, [], ("pages", "Chọn ít nhất một trang để chia sẻ"));
        if (list.Count > MaxSelectedPages) return (s, [], ("pages", $"Chọn tối đa {MaxSelectedPages} trang"));
        if (list.Select(x => x.PageId).Distinct().Count() != list.Count) return (s, [], ("pages", "Danh sách trang bị trùng"));
        return (s, list, null);
    }

    public static List<WikiShareNode> SharedPages(string scope, IReadOnlyCollection<WikiShareSelection> selected, IReadOnlyCollection<WikiShareNode> pages)
    {
        var children = pages.ToLookup(p => p.ParentId);
        var all = scope == ScopeAll;
        var pick = selected.GroupBy(x => x.PageId).ToDictionary(g => g.Key, g => g.Any(x => x.IncludeChildren));
        var result = new List<WikiShareNode>();
        var seen = new HashSet<Guid>();
        void Walk(Guid? parent, Guid? sharedAncestor, bool underIncluded, int depth)
        {
            if (depth > WikiRules.MaxDepth + 1) return;
            foreach (var c in children[parent].OrderBy(x => x.Position).ThenBy(x => x.Title, StringComparer.OrdinalIgnoreCase))
            {
                if (!seen.Add(c.Id)) continue;
                var picked = pick.TryGetValue(c.Id, out var inc);
                var shared = all || underIncluded || picked;
                if (shared) result.Add(c with { ParentId = sharedAncestor });
                Walk(c.Id, shared ? c.Id : sharedAncestor, underIncluded || (picked && inc), depth + 1);
            }
        }
        Walk(null, null, false, 1);
        return result;
    }

    public static bool HasContent(string scope, int sharedCount) => scope == ScopeAll || sharedCount > 0;

    private static readonly Regex MdLink = new(@"\]\((?<url>[^)\s]+)(?<rest>(?:\s+""[^""]*"")?)\)", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex PageParam = new(@"[?&]page=(?<id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex QuoteMark = new(@"^ {0,3}> ?", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex ListMark = new(@"^ {0,3}(?:[-*+]|\d{1,9}[.)])(?: {1,4}(?! )| |$)", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex FenceLine = new(@"^ {0,3}(?<mark>`{3,}(?=[^`]*$)|~{3,})(?<info>.*)$",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static Guid? WikiPageIdOf(string url)
    {
        if (!url.Contains("/projects/", StringComparison.OrdinalIgnoreCase) && !url.Contains("tab=wiki", StringComparison.OrdinalIgnoreCase)) return null;
        var m = PageParam.Match(url);
        return m.Success && Guid.TryParse(m.Groups["id"].Value, out var id) ? id : null;
    }

    public static string RewriteLinks(string content, IReadOnlySet<Guid> shared, Func<Guid, string> publicHref)
    {
        if (string.IsNullOrEmpty(content) || !content.Contains("](", StringComparison.Ordinal)) return content;
        var result = new StringBuilder(content.Length);
        var copied = 0;
        string? open = null;
        var containers = new List<int>();
        for (var start = 0; start < content.Length;)
        {
            var newline = content.IndexOf('\n', start);
            var end = newline < 0 ? content.Length : newline + 1;
            var rest = ExpandTabs(content[start..end].TrimEnd('\r', '\n'));
            var matched = MatchContainers(containers, ref rest);
            if (open is not null && matched < containers.Count)
            {
                result.Append(content, copied, start - copied);
                copied = start;
                open = null;
            }
            if (open is null)
            {
                containers.RemoveRange(matched, containers.Count - matched);
                OpenContainers(containers, ref rest);
            }
            var fence = FenceLine.Match(rest);
            var mark = fence.Groups["mark"].Value;
            if (open is null && fence.Success)
            {
                result.Append(RewriteText(content[copied..start], shared, publicHref));
                copied = start;
                open = mark;
            }
            else if (open is not null && fence.Success && mark[0] == open[0] && mark.Length >= open.Length && string.IsNullOrWhiteSpace(fence.Groups["info"].Value))
            {
                result.Append(content, copied, end - copied);
                copied = end;
                open = null;
            }
            start = end;
        }
        var tail = content[copied..];
        return result.Append(open is null ? RewriteText(tail, shared, publicHref) : tail).ToString();
    }

    private static string ExpandTabs(string line)
    {
        if (!line.Contains('\t')) return line;
        var expanded = new StringBuilder(line.Length + 8);
        foreach (var c in line)
        {
            if (c == '\t') expanded.Append(' ', 4 - expanded.Length % 4);
            else expanded.Append(c);
        }
        return expanded.ToString();
    }

    private static int MatchContainers(List<int> containers, ref string rest)
    {
        var matched = 0;
        foreach (var width in containers)
        {
            if (width == 0)
            {
                var quote = QuoteMark.Match(rest);
                if (!quote.Success) break;
                rest = rest[quote.Length..];
            }
            else if (string.IsNullOrWhiteSpace(rest)) rest = "";
            else if (rest.Length > width && rest.AsSpan(0, width).IndexOfAnyExcept(' ') < 0) rest = rest[width..];
            else break;
            matched++;
        }
        return matched;
    }

    private static void OpenContainers(List<int> containers, ref string rest)
    {
        while (true)
        {
            var quote = QuoteMark.Match(rest);
            var m = quote.Success ? quote : ListMark.Match(rest);
            if (!m.Success) return;
            containers.Add(quote.Success ? 0 : m.Length);
            rest = rest[m.Length..];
        }
    }

    private static string RewriteText(string text, IReadOnlySet<Guid> shared, Func<Guid, string> publicHref) =>
        MdLink.Replace(text, m =>
        {
            if (WikiPageIdOf(m.Groups["url"].Value) is not { } id) return m.Value;
            var href = shared.Contains(id) ? publicHref(id) : NotSharedHref;
            return $"]({href}{m.Groups["rest"].Value})";
        });

    public static string? OneLine(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        return string.Join(' ', s.Split(['\r', '\n', '\t'], StringSplitOptions.RemoveEmptyEntries)).Trim();
    }
}
