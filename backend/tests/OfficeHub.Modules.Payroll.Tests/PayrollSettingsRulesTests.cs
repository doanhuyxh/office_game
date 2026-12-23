using System.Text.Json;
using OfficeHub.Modules.Payroll.Domain;

namespace OfficeHub.Modules.Payroll.Tests;

public class PayrollSettingsRulesTests
{
    private static readonly DateOnly Jan = new(2027, 1, 1);

    [Fact]
    public void Defaults_on_first_of_month_are_valid() => Assert.Empty(PayrollSettingsRules.Errors(Jan, new PayrollRules()));

    [Fact]
    public void Old_rules_json_without_missing_checkout_flag_reads_true()
    {
        var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Assert.True(JsonSerializer.Deserialize<PayrollRules>("{\"baseSalary\":2340000}", web)!.MissingCheckoutCountsAsWorked);
        Assert.True(JsonSerializer.Deserialize<PayrollRules>("{}", web)!.MissingCheckoutCountsAsWorked);
        Assert.False(JsonSerializer.Deserialize<PayrollRules>("{\"missingCheckoutCountsAsWorked\":false}", web)!.MissingCheckoutCountsAsWorked);
    }

    [Fact]
    public void Effective_date_must_be_first_of_month() =>
        Assert.Contains(PayrollSettingsRules.Errors(new DateOnly(2027, 1, 15), new PayrollRules()), e => e.Key == "effectiveFrom");

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(14, false)]
    [InlineData(31, false)]
    [InlineData(32, true)]
    public void Unpaid_days_threshold_in_range(int days, bool invalid) =>
        Assert.Equal(invalid, PayrollSettingsRules.Errors(Jan, new PayrollRules { UnpaidDaysNoInsurance = days }).Any(e => e.Key == "rules"));

    [Theory]
    [InlineData(-5)]
    [InlineData(101)]
    public void Bracket_rate_in_0_100(decimal rate) =>
        Assert.Contains(PayrollSettingsRules.Errors(Jan, new PayrollRules { Brackets = [new(10_000_000m, 5m), new(null, rate)] }),
            e => e.Message.Contains("Thuế suất"));

    [Fact]
    public void Existing_checks_still_apply()
    {
        Assert.NotEmpty(PayrollSettingsRules.Errors(Jan, new PayrollRules { BaseSalary = 0 }));
        Assert.NotEmpty(PayrollSettingsRules.Errors(Jan, new PayrollRules { EmployeeSocial = 60 }));
        Assert.NotEmpty(PayrollSettingsRules.Errors(Jan, new PayrollRules { Brackets = [new(10_000_000m, 5m)] }));
        Assert.NotEmpty(PayrollSettingsRules.Errors(Jan, new PayrollRules { Brackets = [new(30_000_000m, 5m), new(10_000_000m, 10m), new(null, 20m)] }));
        Assert.NotEmpty(PayrollSettingsRules.Errors(Jan, new PayrollRules { FlatTaxThreshold = -1 }));
    }
}
