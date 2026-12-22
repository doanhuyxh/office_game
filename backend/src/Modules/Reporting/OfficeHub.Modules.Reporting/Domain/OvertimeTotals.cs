namespace OfficeHub.Modules.Reporting.Domain;

public static class OvertimeTotals
{
    public static int MissingSalaryRows(IEnumerable<(int TotalMinutes, decimal? TotalAmount)> rows) =>
        rows.Count(r => r.TotalMinutes > 0 && r.TotalAmount is null);

    public static string? TotalNote(int missing) =>
        missing == 0 ? null : $"Tổng tiền chưa gồm {missing} người thiếu hợp đồng hoặc chưa nhập lương (xem cột Ghi chú)";
}
