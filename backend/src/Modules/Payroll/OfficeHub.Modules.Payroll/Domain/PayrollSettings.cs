namespace OfficeHub.Modules.Payroll.Domain;

public sealed record TaxBracket(decimal? UpTo, decimal Rate);

public sealed record PayrollRules
{
    public decimal BaseSalary { get; init; } = 2_340_000m;
    public decimal RegionMinWage { get; init; } = 5_310_000m;
    public decimal CapMultiplier { get; init; } = 20m;

    public decimal EmployeeSocial { get; init; } = 8m;
    public decimal EmployeeHealth { get; init; } = 1.5m;
    public decimal EmployeeUnemployment { get; init; } = 1m;
    public decimal EmployerSocial { get; init; } = 17.5m;
    public decimal EmployerHealth { get; init; } = 3m;
    public decimal EmployerUnemployment { get; init; } = 1m;
    public bool InsuranceIncludesAllowance { get; init; } = true;

    public decimal PersonalDeduction { get; init; } = 15_500_000m;
    public decimal DependentDeduction { get; init; } = 6_200_000m;
    public IReadOnlyList<TaxBracket> Brackets { get; init; } =
        [new(10_000_000m, 5m), new(30_000_000m, 10m), new(60_000_000m, 20m), new(100_000_000m, 30m), new(null, 35m)];
    public decimal FlatTaxRate { get; init; } = 10m;
    public decimal FlatTaxThreshold { get; init; } = 2_000_000m;
    public bool OvertimePremiumTaxExempt { get; init; } = true;
    public int UnpaidDaysNoInsurance { get; init; } = 14;
    public bool MissingCheckoutCountsAsWorked { get; init; } = true;
}

[OfficeHub.BuildingBlocks.Auditing.Audited]
public sealed class PayrollSettings
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateOnly EffectiveFrom { get; set; }
    public string RulesJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
}

[OfficeHub.BuildingBlocks.Auditing.Audited]
public sealed class EmployeePayProfile
{
    public Guid EmployeeId { get; set; }
    public int Dependents { get; set; }
    public bool? Insured { get; set; }
    public string? TaxCode { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public enum PeriodStatus { Draft = 0, Locked = 1 }

[OfficeHub.BuildingBlocks.Auditing.Audited]
public sealed class PayPeriod
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateOnly Month { get; set; }
    public PeriodStatus Status { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ComputedAt { get; set; }
    public DateTimeOffset? LockedAt { get; set; }
    public string? LockedByName { get; set; }
    public Guid SettingsId { get; set; }
}

public sealed class Payslip
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PeriodId { get; set; }
    public Guid EmployeeId { get; set; }
    public string DataEncrypted { get; set; } = "";
    public DateTimeOffset ComputedAt { get; set; }
}

[OfficeHub.BuildingBlocks.Auditing.Audited]
public sealed class PayAdjustment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PeriodId { get; set; }
    public Guid EmployeeId { get; set; }
    public string Label { get; set; } = "";
    public string AmountEncrypted { get; set; } = "";
    public bool Taxable { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
}
