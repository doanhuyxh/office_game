using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

public class WikiShareRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 25, 3, 0, 0, TimeSpan.Zero);
    private static DateTimeOffset EndOfDay(DateOnly d) => new DateTimeOffset(d.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();

    [Theory]
    [InlineData(false, true, null)]
    [InlineData(true, true, 403)]
    [InlineData(true, false, 403)]
    [InlineData(false, false, 403)]
    public void ManageDenial(bool byToken, bool canManage, int? status) =>
        Assert.Equal(status, WikiShareRules.ManageDenial(canManage, byToken)?.Status);

    [Fact]
    public void ManageDenial_token_message_mentions_web() =>
        Assert.Equal(WikiShareRules.NoAgent, WikiShareRules.ManageDenial(true, true)!.Message);

    [Theory]
    [InlineData(true, false, false, true)]
    [InlineData(false, true, false, true)]
    [InlineData(false, false, false, false)]
    [InlineData(true, true, true, false)]
    public void CanSeeViews(bool canManage, bool isCreator, bool byToken, bool expected) =>
        Assert.Equal(expected, WikiShareRules.CanSeeViews(canManage, isCreator, byToken));

    [Theory]
    [InlineData(null, 7)]
    [InlineData(1, 1)]
    [InlineData(7, 7)]
    [InlineData(30, 30)]
    public void ExpiresAt_days(int? days, int expected)
    {
        var (at, err) = WikiShareRules.ExpiresAt(days, null, Now, EndOfDay);
        Assert.Null(err);
        Assert.Equal(Now.AddDays(expected), at);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    [InlineData(90)]
    [InlineData(-1)]
    public void ExpiresAt_days_not_in_list(int days)
    {
        var (at, err) = WikiShareRules.ExpiresAt(days, null, Now, EndOfDay);
        Assert.Null(at);
        Assert.NotNull(err);
    }

    [Fact]
    public void ExpiresAt_custom_date_is_end_of_that_day_office_time()
    {
        var (at, err) = WikiShareRules.ExpiresAt(null, new DateOnly(2026, 12, 1), Now, EndOfDay);
        Assert.Null(err);
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 17, 0, 0, TimeSpan.Zero), at);
    }

    [Fact]
    public void ExpiresAt_today_allowed_past_not()
    {
        Assert.NotNull(WikiShareRules.ExpiresAt(null, new DateOnly(2026, 11, 25), Now, EndOfDay).At);
        Assert.NotNull(WikiShareRules.ExpiresAt(null, new DateOnly(2026, 11, 24), Now, EndOfDay).Error);
    }

    [Fact]
    public void ExpiresAt_max_90_days()
    {
        Assert.Null(WikiShareRules.ExpiresAt(null, new DateOnly(2027, 2, 22), Now, EndOfDay).Error);
        Assert.Equal("Hạn tối đa 90 ngày", WikiShareRules.ExpiresAt(null, new DateOnly(2027, 2, 23), Now, EndOfDay).Error);
    }

    [Fact]
    public void ExpiresAt_both_is_error() =>
        Assert.NotNull(WikiShareRules.ExpiresAt(7, new DateOnly(2026, 12, 1), Now, EndOfDay).Error);

    [Theory]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("abc", true)]
    [InlineData("abcd", false)]
    public void PasswordError(string? pw, bool error) => Assert.Equal(error, WikiShareRules.PasswordError(pw) is not null);

    [Fact]
    public void PasswordError_too_long() => Assert.NotNull(WikiShareRules.PasswordError(new string('x', 101)));

    [Theory]
    [InlineData(1, false, true, true, WikiShareState.Active)]
    [InlineData(-1, false, true, true, WikiShareState.Gone)]
    [InlineData(0, false, true, true, WikiShareState.Gone)]
    [InlineData(1, true, true, true, WikiShareState.Gone)]
    [InlineData(1, false, false, true, WikiShareState.Gone)]
    [InlineData(1, false, true, false, WikiShareState.Gone)]
    public void State(int hours, bool revoked, bool active, bool root, WikiShareState expected) =>
        Assert.Equal(expected, WikiShareRules.State(Now.AddHours(hours), revoked ? Now : null, Now, active, root));

    [Fact]
    public void UnlockExpires_24h_but_not_after_link()
    {
        Assert.Equal(Now.AddHours(24), WikiShareRules.UnlockExpires(Now, Now.AddDays(7)));
        Assert.Equal(Now.AddHours(3), WikiShareRules.UnlockExpires(Now, Now.AddHours(3)));
    }

    [Theory]
    [InlineData(0, 0, false)]
    [InlineData(4, 29, false)]
    [InlineData(5, 0, true)]
    [InlineData(0, 30, true)]
    public void UnlockBlocked(int ip, int link, bool expected) => Assert.Equal(expected, WikiShareRules.UnlockBlocked(ip, link));

    [Theory]
    [InlineData(true, false, null, true)]
    [InlineData(false, true, null, true)]
    [InlineData(false, false, null, false)]
    [InlineData(false, true, -30, false)]
    [InlineData(false, true, -60, true)]
    public void ShouldNotify(bool first, bool newDevice, int? notifiedMinutesAgo, bool expected) =>
        Assert.Equal(expected, WikiShareRules.ShouldNotify(first, newDevice, notifiedMinutesAgo is { } m ? Now.AddMinutes(m) : null, Now));

    private static readonly Guid Root = Guid.Parse("00000000-0000-0000-0000-000000000001");
    private static readonly Guid A = Guid.Parse("00000000-0000-0000-0000-00000000000a");
    private static readonly Guid B = Guid.Parse("00000000-0000-0000-0000-00000000000b");
    private static readonly Guid A1 = Guid.Parse("00000000-0000-0000-0000-0000000000a1");
    private static readonly Guid Other = Guid.Parse("00000000-0000-0000-0000-0000000000ff");

    private static readonly WikiShareNode[] Tree =
    [
        new(Other, null, 0, "Khác"),
        new(Root, null, 1, "Gốc"),
        new(B, Root, 1, "B"),
        new(A, Root, 0, "A"),
        new(A1, A, 0, "A1"),
    ];

    private static List<WikiShareSelection> Sel(params (Guid Id, bool Kids)[] xs) => xs.Select(x => new WikiShareSelection(x.Id, x.Kids)).ToList();
    private static List<Guid> Ids(List<WikiShareNode> r) => r.Select(x => x.Id).ToList();

    [Fact]
    public void SharedPages_root_only() =>
        Assert.Equal([Root], Ids(WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((Root, false)), Tree)));

    [Fact]
    public void SharedPages_with_children_in_tree_order()
    {
        var r = WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((Root, true)), Tree);
        Assert.Equal([Root, A, A1, B], Ids(r));
        Assert.Null(r[0].ParentId);
        Assert.Equal(Root, r.Single(x => x.Id == A).ParentId);
    }

    [Fact]
    public void SharedPages_deleted_parent_hides_subtree() =>
        Assert.Equal([Root, B], Ids(WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((Root, true)), Tree.Where(x => x.Id != A).ToList())));

    [Fact]
    public void SharedPages_missing_selection_is_empty() =>
        Assert.Empty(WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((Guid.NewGuid(), true)), Tree));

    [Fact]
    public void SharedPages_all_scope_every_page_tree_order() =>
        Assert.Equal([Other, Root, A, A1, B], Ids(WikiShareRules.SharedPages(WikiShareRules.ScopeAll, [], Tree)));

    [Fact]
    public void SharedPages_all_scope_includes_page_created_later()
    {
        var c = Guid.NewGuid();
        var later = Tree.Append(new WikiShareNode(c, Other, 0, "Mới")).ToList();
        Assert.Contains(c, Ids(WikiShareRules.SharedPages(WikiShareRules.ScopeAll, [], later)));
    }

    [Fact]
    public void SharedPages_scattered_pages_attach_to_nearest_shared_ancestor()
    {
        var r = WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A1, false), (Other, false), (Root, false)), Tree);
        Assert.Equal([Other, Root, A1], Ids(r));
        Assert.Null(r.Single(x => x.Id == Other).ParentId);
        Assert.Null(r.Single(x => x.Id == Root).ParentId);
        Assert.Equal(Root, r.Single(x => x.Id == A1).ParentId);
    }

    [Fact]
    public void SharedPages_selected_without_shared_ancestor_stands_at_root()
    {
        var r = WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A1, false), (B, false)), Tree);
        Assert.Equal([A1, B], Ids(r));
        Assert.All(r, x => Assert.Null(x.ParentId));
    }

    [Fact]
    public void SharedPages_child_created_later_under_included_page_shows()
    {
        var c = Guid.NewGuid();
        var later = Tree.Append(new WikiShareNode(c, A1, 0, "Con mới")).ToList();
        var withKids = WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A, true)), later);
        Assert.Equal([A, A1, c], Ids(withKids));
        Assert.Equal(A1, withKids.Single(x => x.Id == c).ParentId);
        Assert.Equal([A], Ids(WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A, false)), later)));
    }

    [Fact]
    public void SharedPages_selected_page_under_deleted_ancestor_hidden() =>
        Assert.Equal([B], Ids(WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A1, true), (B, false)), Tree.Where(x => x.Id != A).ToList())));

    [Theory]
    [InlineData("pages", 0, false)]
    [InlineData("pages", 2, true)]
    [InlineData("all", 0, true)]
    public void HasContent(string scope, int count, bool expected) => Assert.Equal(expected, WikiShareRules.HasContent(scope, count));

    [Fact]
    public void Gone_when_all_selected_pages_deleted()
    {
        var shared = WikiShareRules.SharedPages(WikiShareRules.ScopePages, Sel((A, true), (B, false)), Tree.Where(x => x.Id != A && x.Id != B).ToList());
        Assert.Equal(WikiShareState.Gone, WikiShareRules.State(Now.AddDays(1), null, Now, true, WikiShareRules.HasContent(WikiShareRules.ScopePages, shared.Count)));
    }

    [Fact]
    public void Selection_all_ignores_pages()
    {
        var (scope, pages, err) = WikiShareRules.Selection("all", Sel((A, true)), null, false);
        Assert.Equal(WikiShareRules.ScopeAll, scope);
        Assert.Empty(pages);
        Assert.Null(err);
    }

    [Fact]
    public void Selection_legacy_single_page_shorthand()
    {
        var (scope, pages, err) = WikiShareRules.Selection(null, null, A, true);
        Assert.Null(err);
        Assert.Equal(WikiShareRules.ScopePages, scope);
        Assert.Equal([new WikiShareSelection(A, true)], pages);
    }

    [Fact]
    public void Selection_errors()
    {
        Assert.Equal("pages", WikiShareRules.Selection("pages", [], null, false).Error?.Field);
        Assert.Equal("pages", WikiShareRules.Selection("pages", Sel((A, false), (A, true)), null, false).Error?.Field);
        Assert.Equal("scope", WikiShareRules.Selection("x", Sel((A, false)), null, false).Error?.Field);
        var many = Enumerable.Range(0, WikiShareRules.MaxSelectedPages + 1).Select(_ => new WikiShareSelection(Guid.NewGuid(), false)).ToList();
        Assert.Equal("pages", WikiShareRules.Selection("pages", many, null, false).Error?.Field);
        Assert.Null(WikiShareRules.Selection("pages", many.Take(WikiShareRules.MaxSelectedPages).ToList(), null, false).Error);
    }

    [Theory]
    [InlineData("https://office.lokid.me/projects/01a1cb11-4644-716a-bf4d-8ab17b2f159b?tab=wiki&page=00000000-0000-0000-0000-00000000000a", true)]
    [InlineData("/projects/01a1cb11-4644-716a-bf4d-8ab17b2f159b?page=00000000-0000-0000-0000-00000000000a&tab=wiki", true)]
    [InlineData("?tab=wiki&page=00000000-0000-0000-0000-00000000000a", true)]
    [InlineData("https://example.com/?page=00000000-0000-0000-0000-00000000000a", false)]
    [InlineData("/projects/x?tab=wiki", false)]
    public void WikiPageIdOf(string url, bool isWiki) => Assert.Equal(isWiki ? A : null, WikiShareRules.WikiPageIdOf(url));

    [Fact]
    public void RewriteLinks_shared_public_other_marked_external_kept()
    {
        var md = $"Xem [A](/projects/p?tab=wiki&page={A}) và [Khác](https://office.lokid.me/projects/p?tab=wiki&page={Other} \"tiêu đề\") " +
                 "hoặc [web](https://example.com) ![ảnh](https://cdn.example.com/a.png)";
        var r = WikiShareRules.RewriteLinks(md, new HashSet<Guid> { Root, A }, id => $"/w/T?page={id}");
        Assert.Equal($"Xem [A](/w/T?page={A}) và [Khác]({WikiShareRules.NotSharedHref} \"tiêu đề\") hoặc [web](https://example.com) ![ảnh](https://cdn.example.com/a.png)", r);
        Assert.DoesNotContain(Other.ToString(), r);
    }

    [Fact]
    public void RewriteLinks_no_links_unchanged() => Assert.Equal("Không có link", WikiShareRules.RewriteLinks("Không có link", new HashSet<Guid>(), _ => ""));

    [Theory]
    [InlineData("```html\n{0}\n```")]
    [InlineData("```HTML\r\n{0}\r\n`````")]
    [InlineData("  ~~~\n```\n{0}\n~~~")]
    [InlineData("````html\n```\n{0}\n```\n````")]
    [InlineData("```\n{0}")]
    public void RewriteLinks_keeps_fenced_code(string block)
    {
        var link = $"[A](/projects/p?tab=wiki&page={A})";
        var code = string.Format(block, link);
        var r = WikiShareRules.RewriteLinks($"{link}\n{code}", new HashSet<Guid> { A }, id => $"/w/T?page={id}");
        Assert.Equal($"[A](/w/T?page={A})\n{code}", r);
    }

    [Theory]
    [InlineData("> ```html\n> {0}\n> ```")]
    [InlineData(">> ~~~\n>> > ```\n>> {0}\n>> ~~~")]
    [InlineData("- mục\n\n    ```html\n\n    {0}\n    ```")]
    [InlineData("1. ```html\n   {0}\n   ```")]
    [InlineData("- a\n  - > ```\n    > {0}\n    > ```")]
    [InlineData("-\t```html\n\t{0}\n\t```")]
    [InlineData("1.\t```html\n\t{0}\n\t```")]
    [InlineData("- a\n\n\t-\t~~~html\n\t\t{0}\n\t\t~~~")]
    [InlineData(">\t```\n>\t{0}\n>\t```")]
    [InlineData("- \t```html\n    {0}\n    ```")]
    [InlineData("  -\t```html\n\t{0}\n\t```")]
    public void RewriteLinks_keeps_fenced_code_in_quote_and_list(string block)
    {
        var link = $"[A](/projects/p?tab=wiki&page={A})";
        var code = string.Format(block, link);
        var r = WikiShareRules.RewriteLinks($"{code}\n\n{link}", new HashSet<Guid> { A }, _ => "/w");
        Assert.Equal($"{code}\n\n[A](/w)", r);
    }

    [Theory]
    [InlineData("> ```\n> x\n{0}")]
    [InlineData("- ```\n  x\n{0}")]
    [InlineData("    ```\n\n{0}")]
    [InlineData("> x\n\n    > ```\n{0}")]
    public void RewriteLinks_fence_ends_with_its_container(string block)
    {
        var link = $"[Khác](/projects/p?tab=wiki&page={Other})";
        var r = WikiShareRules.RewriteLinks(string.Format(block, link), new HashSet<Guid> { A }, _ => "/w");
        Assert.DoesNotContain(Other.ToString(), r);
    }

    [Fact]
    public void RewriteLinks_resumes_after_fence_and_ignores_inline_backticks()
    {
        var link = $"[A](/projects/p?tab=wiki&page={A})";
        var r = WikiShareRules.RewriteLinks($"``` a ``` {link}\n```js\nx\n```\n{link}", new HashSet<Guid> { A }, _ => "/w");
        Assert.Equal("``` a ``` [A](/w)\n```js\nx\n```\n[A](/w)", r);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("  ", null)]
    [InlineData(" Anh\r\nBình\t ", "Anh Bình")]
    public void OneLine(string? s, string? expected) => Assert.Equal(expected, WikiShareRules.OneLine(s));
}
