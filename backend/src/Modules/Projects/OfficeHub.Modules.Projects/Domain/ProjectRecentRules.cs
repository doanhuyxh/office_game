namespace OfficeHub.Modules.Projects.Domain;

/// <summary>Thứ tự danh sách dự án theo người xem (TEST-275).</summary>
public static class ProjectRecentRules
{
    /// <summary>
    /// <paramref name="rows"/> đã xếp theo thứ tự cũ (trạng thái, rồi tên — DB sắp theo collation). Dự án người xem đã làm việc
    /// (<paramref name="lastWorked"/> có giá trị) lên trước, mới nhất trước; dự án chưa từng làm giữ nguyên thứ tự cũ phía sau (sắp ổn định).
    /// </summary>
    public static List<T> Order<T>(IEnumerable<T> rows, Func<T, DateTimeOffset?> lastWorked) =>
        rows.OrderBy(r => lastWorked(r) is null).ThenByDescending(r => lastWorked(r) ?? DateTimeOffset.MinValue).ToList();
}
