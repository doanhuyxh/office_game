namespace OfficeHub.Modules.Reporting.Domain;

/// <summary>
/// Tổng tiền tăng ca chỉ cộng người quy ra tiền được; người có giờ tăng ca nhưng thiếu hợp đồng / lương (tiền null) bị bỏ ra khỏi tổng
/// → phải báo số người đó ở cấp tổng (TEST-316), không để tổng tháng trông như đủ.
/// </summary>
public static class OvertimeTotals
{
    /// <summary>Số người có giờ tăng ca mà chưa quy ra tiền.</summary>
    public static int MissingSalaryRows(IEnumerable<(int TotalMinutes, decimal? TotalAmount)> rows) =>
        rows.Count(r => r.TotalMinutes > 0 && r.TotalAmount is null);

    /// <summary>Ghi chú cạnh tổng (trang, Excel); null khi đủ.</summary>
    public static string? TotalNote(int missing) =>
        missing == 0 ? null : $"Tổng tiền chưa gồm {missing} người thiếu hợp đồng hoặc chưa nhập lương (xem cột Ghi chú)";
}
