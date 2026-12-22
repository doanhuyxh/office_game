using Microsoft.EntityFrameworkCore;

namespace OfficeHub.BuildingBlocks.Http;

public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public static class Paging
{
    public const int DefaultPageSize = 20;
    public const int MaxPageSize = 200;

    public static (int Page, int Size) Normalize(int page, int? pageSize) =>
        (Math.Max(1, page), Math.Clamp(pageSize ?? DefaultPageSize, 1, MaxPageSize));

    public static PagedResult<T> Of<T>(IReadOnlyList<T> all, int page, int? pageSize)
    {
        var (p, s) = Normalize(page, pageSize);
        return new([.. all.Skip((p - 1) * s).Take(s)], all.Count, p, s);
    }

    public static async Task<PagedResult<T>> ToPagedAsync<T>(this IQueryable<T> query, int page, int? pageSize, CancellationToken ct)
    {
        var (p, s) = Normalize(page, pageSize);
        var total = await query.CountAsync(ct);
        return new(await query.Skip((p - 1) * s).Take(s).ToListAsync(ct), total, p, s);
    }

    public static PagedResult<TOut> With<TIn, TOut>(this PagedResult<TIn> page, IReadOnlyList<TOut> items) =>
        new(items, page.Total, page.Page, page.PageSize);

    public static PagedResult<TOut> Map<TIn, TOut>(this PagedResult<TIn> page, Func<TIn, TOut> map) =>
        page.With([.. page.Items.Select(map)]);
}
