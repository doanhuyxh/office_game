namespace OfficeHub.Modules.Payroll.Domain;

/// <summary>Kiểm một bộ thông số lương trước khi lưu (TEST-314: thêm ngày 1, số ngày không lương không âm, thuế suất 0–100).</summary>
public static class PayrollSettingsRules
{
    public const string LockedOverwriteMessage =
        "Bộ thông số này đã dùng cho kỳ lương đã chốt — không ghi đè được (để tái lập kỳ cũ). Tạo bản mới với ngày hiệu lực khác.";

    /// <summary>Lỗi theo key (<c>effectiveFrom</c> / <c>rules</c>); rỗng = hợp lệ.</summary>
    public static IReadOnlyList<(string Key, string Message)> Errors(DateOnly effectiveFrom, PayrollRules r)
    {
        var e = new List<(string, string)>();
        if (effectiveFrom.Day != 1) e.Add(("effectiveFrom", "Ngày hiệu lực phải là ngày 1 của tháng"));
        if (r.BaseSalary <= 0 || r.RegionMinWage <= 0 || r.CapMultiplier <= 0)
            e.Add(("rules", "Lương cơ sở, lương tối thiểu vùng, hệ số trần phải > 0"));
        if (new[] { r.EmployeeSocial, r.EmployeeHealth, r.EmployeeUnemployment, r.EmployerSocial, r.EmployerHealth, r.EmployerUnemployment, r.FlatTaxRate }
            .Any(x => x is < 0 or > 50))
            e.Add(("rules", "Tỉ lệ % phải trong 0–50"));
        if (r.PersonalDeduction < 0 || r.DependentDeduction < 0 || r.FlatTaxThreshold < 0) e.Add(("rules", "Mức giảm trừ / ngưỡng khấu trừ không được âm"));
        if (r.UnpaidDaysNoInsurance is < 0 or > 31) e.Add(("rules", "Số ngày không lương để không đóng bảo hiểm phải trong 0–31 (0 = tắt)"));
        if (r.Brackets.Count == 0 || r.Brackets[^1].UpTo is not null) e.Add(("rules", "Biểu thuế phải có bậc cuối không giới hạn"));
        if (r.Brackets.Zip(r.Brackets.Skip(1)).Any(p => p.First.UpTo is null || p.Second.UpTo is { } u && u <= p.First.UpTo))
            e.Add(("rules", "Các bậc thuế phải tăng dần"));
        if (r.Brackets.Any(b => b.Rate is < 0 or > 100 || b.UpTo is <= 0m)) e.Add(("rules", "Thuế suất từng bậc phải trong 0–100%, mức trần bậc > 0"));
        return e;
    }
}
