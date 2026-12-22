namespace OfficeHub.Modules.Projects.Domain;

public static class ProjectCostRules
{
    public static long LaborCost(long monthCost, decimal presentDays, decimal percent) =>
        presentDays <= 0 || percent <= 0 || monthCost <= 0 ? 0 : (long)Math.Round(monthCost * Math.Min(percent, 100) / 100m, MidpointRounding.AwayFromZero);

    public static (long Revenue, long Vat) ContractRevenue(string status, long valueBeforeTax, long totalValue, long collected)
    {
        if (status != "Cancelled") return (totalValue, totalValue - valueBeforeTax);
        if (collected <= 0 || totalValue <= 0) return (0, 0);
        return (collected, (long)Math.Round((decimal)collected * (totalValue - valueBeforeTax) / totalValue, MidpointRounding.AwayFromZero));
    }

    public static long Outstanding(string status, long totalValue, long collected) => status == "Cancelled" ? 0 : Math.Max(0, totalValue - collected);

    public static long Profit(long revenue, long vat, long otherIncome, long labor, long directExpense) => revenue - vat + otherIncome - labor - directExpense;

    public static decimal? MarginPercent(long profit, long revenue, long otherIncome) =>
        revenue + otherIncome <= 0 ? null : Math.Round(profit * 100m / (revenue + otherIncome), 1, MidpointRounding.AwayFromZero);

    public const decimal NearBudgetPercent = 80m;

    public static (bool Loss, bool OverBudget, bool NearBudget) Alerts(long profit, decimal manDays, decimal? budgetManDays)
    {
        var loss = profit < 0;
        if (budgetManDays is not { } b || b <= 0) return (loss, false, false);
        var over = manDays > b;
        return (loss, over, !over && manDays * 100m >= b * NearBudgetPercent);
    }

    public static decimal? BudgetUsedPercent(decimal manDays, decimal? budgetManDays) =>
        budgetManDays is { } b && b > 0 ? Math.Round(manDays * 100m / b, 1, MidpointRounding.AwayFromZero) : null;
}
