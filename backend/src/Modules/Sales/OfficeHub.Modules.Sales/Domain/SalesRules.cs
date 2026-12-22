namespace OfficeHub.Modules.Sales.Domain;

public static class SalesRules
{
    public static bool CanChangeStatus(ContractStatus from, ContractStatus to) => from == to || (from, to) switch
    {
        (ContractStatus.Active, ContractStatus.Completed or ContractStatus.Cancelled) => true,
        (ContractStatus.Completed, ContractStatus.Active) => true,
        _ => false,
    };

    public const long MaxAmount = 10_000_000_000_000;
    public const int DueSoonDays = 7;
    public static readonly int[] VatRates = [0, 5, 8, 10];

    public static string CustomerCode(long n) => $"KH-{n:D5}";

    public static int DefaultProbability(OpportunityStage s) => s switch
    {
        OpportunityStage.Lead => 10,
        OpportunityStage.Contacted => 20,
        OpportunityStage.Quoted => 40,
        OpportunityStage.Negotiating => 70,
        OpportunityStage.Won => 100,
        _ => 0,
    };

    public static bool IsClosed(OpportunityStage s) => s is OpportunityStage.Won or OpportunityStage.Lost;

    public static long Weighted(long value, int probability, OpportunityStage s) => IsClosed(s) ? 0 : value * Math.Clamp(probability, 0, 100) / 100;

    public static long Total(long beforeTax, int vatRate) => beforeTax + (long)Math.Round(beforeTax * vatRate / 100m, MidpointRounding.AwayFromZero);

    public static InstallmentState InstallmentStatus(bool cancelled, long amount, long collected, DateOnly dueOn, DateOnly today)
    {
        if (cancelled) return InstallmentState.Cancelled;
        if (collected >= amount) return InstallmentState.Paid;
        if (dueOn < today) return InstallmentState.Overdue;
        if (collected > 0) return InstallmentState.Partial;
        return dueOn.DayNumber - today.DayNumber <= DueSoonDays ? InstallmentState.DueSoon : InstallmentState.Upcoming;
    }

    public static string? AgingBucket(DateOnly dueOn, DateOnly today)
    {
        var days = today.DayNumber - dueOn.DayNumber;
        return days <= 0 ? null : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : ">90";
    }

    public static readonly string[] AgingBuckets = ["1-30", "31-60", "61-90", ">90"];

    public static Contracts.ReceivablesOutlook SummarizeReceivables(IEnumerable<(long Amount, long Collected, DateOnly DueOn)> items, DateOnly today)
    {
        long outstanding = 0, overdue = 0, dueSoon = 0;
        var overdueCount = 0;
        var buckets = AgingBuckets.ToDictionary(b => b, _ => (Amount: 0L, Count: 0));
        foreach (var (amount, collected, dueOn) in items)
        {
            var st = InstallmentStatus(false, amount, collected, dueOn, today);
            if (st == InstallmentState.Paid) continue;
            var remaining = Math.Max(0, amount - collected);
            outstanding += remaining;
            if (st == InstallmentState.DueSoon) dueSoon += remaining;
            if (st != InstallmentState.Overdue) continue;
            overdue += remaining;
            overdueCount++;
            if (AgingBucket(dueOn, today) is { } b) buckets[b] = (buckets[b].Amount + remaining, buckets[b].Count + 1);
        }
        return new(outstanding, overdue, overdueCount, dueSoon, [.. AgingBuckets.Select(b => new Contracts.AgingBucketSum(b, buckets[b].Amount, buckets[b].Count))]);
    }

    private static readonly OpportunityStage[] OpenStages = [OpportunityStage.Lead, OpportunityStage.Contacted, OpportunityStage.Quoted, OpportunityStage.Negotiating];

    public static Contracts.PipelineOutlook SummarizePipeline(IEnumerable<(OpportunityStage Stage, long Value, int Probability)> opportunities)
    {
        var open = opportunities.Where(o => !IsClosed(o.Stage)).ToList();
        var byStage = OpenStages.Select(s =>
        {
            var rows = open.Where(o => o.Stage == s).ToList();
            return new Contracts.PipelineStageSum(s.ToString(), rows.Count, rows.Sum(o => o.Value), rows.Sum(o => Weighted(o.Value, o.Probability, o.Stage)));
        }).ToList();
        return new(open.Count, byStage.Sum(x => x.Value), byStage.Sum(x => x.Weighted), byStage);
    }

    public static List<(string Title, DateOnly DueOn, long Amount)> MonthlySchedule(DateOnly firstDue, int count, long amountPerMonth)
    {
        var list = new List<(string, DateOnly, long)>();
        for (var i = 0; i < count; i++)
        {
            var m = new DateOnly(firstDue.Year, firstDue.Month, 1).AddMonths(i);
            var day = Math.Min(firstDue.Day, DateTime.DaysInMonth(m.Year, m.Month));
            list.Add(($"Tháng {m.Month:D2}/{m.Year}", new DateOnly(m.Year, m.Month, day), amountPerMonth));
        }
        return list;
    }

    public static List<string> ValidateSchedule(BillingKind billing, long total, DateOnly signedOn, IReadOnlyList<(string Title, DateOnly DueOn, long Amount)> items)
    {
        var e = new List<string>();
        if (items.Count == 0) { e.Add("Cần ít nhất một đợt thu"); return e; }
        if (items.Count > 120) e.Add("Tối đa 120 đợt thu");
        if (billing == BillingKind.OneTime && items.Count != 1) e.Add("Hợp đồng thu một lần chỉ có 1 đợt");
        for (var i = 0; i < items.Count; i++)
        {
            var (title, due, amount) = items[i];
            if (string.IsNullOrWhiteSpace(title)) e.Add($"Đợt {i + 1}: thiếu tên");
            if (amount < 1) e.Add($"Đợt {i + 1}: số tiền phải lớn hơn 0");
            if (due < signedOn) e.Add($"Đợt {i + 1}: hạn thu trước ngày ký");
        }
        var sum = items.Sum(x => x.Amount);
        if (billing != BillingKind.Monthly && sum != total) e.Add($"Tổng các đợt ({sum:N0} đ) phải bằng giá trị hợp đồng sau thuế ({total:N0} đ)");
        if (billing == BillingKind.Monthly && sum > total) e.Add($"Tổng các đợt ({sum:N0} đ) vượt giá trị hợp đồng sau thuế ({total:N0} đ)");
        return e;
    }

    public enum Reminder { None, DueSoon, DueToday, Overdue }

    public static Reminder ReminderFor(InstallmentState state, DateOnly dueOn, DateOnly today, bool remindedSoon, bool remindedDue, DateOnly? lastOverdueOn)
    {
        if (state is InstallmentState.Paid or InstallmentState.Cancelled) return Reminder.None;
        if (dueOn < today)
            return lastOverdueOn is null || (today.DayOfWeek == DayOfWeek.Monday && lastOverdueOn < today) ? Reminder.Overdue : Reminder.None;
        if (dueOn == today) return remindedDue ? Reminder.None : Reminder.DueToday;
        return dueOn.DayNumber - today.DayNumber <= DueSoonDays && !remindedSoon ? Reminder.DueSoon : Reminder.None;
    }

    public static List<(string Field, string Message)> ValidateAppendix(long valueBeforeTaxDelta, long totalDelta, long currentBeforeTax, long currentTotal,
        long scheduled, DateOnly signedOn, DateOnly contractSignedOn, DateOnly today, IReadOnlyList<(string Title, DateOnly DueOn, long Amount)> items)
    {
        var e = new List<(string, string)>();
        if (valueBeforeTaxDelta == 0 || Math.Abs(valueBeforeTaxDelta) > MaxAmount) e.Add(("valueBeforeTaxDelta", "Giá trị tăng / giảm không hợp lệ"));
        else if (currentBeforeTax + valueBeforeTaxDelta < 1) e.Add(("valueBeforeTaxDelta", "Giảm vượt giá trị hợp đồng"));
        if (signedOn < contractSignedOn) e.Add(("signedOn", "Ngày ký phụ lục trước ngày ký hợp đồng"));
        else if (signedOn > today) e.Add(("signedOn", "Ngày ký không ở tương lai"));
        if (valueBeforeTaxDelta < 0)
        {
            if (items.Count > 0) e.Add(("installments", "Phụ lục giảm giá trị không kèm đợt thu mới"));
            if (currentTotal + totalDelta < scheduled)
                e.Add(("valueBeforeTaxDelta", $"Đợt thu đang lên lịch {scheduled:N0} đ vượt giá trị mới {currentTotal + totalDelta:N0} đ — huỷ bớt đợt trước"));
        }
        else if (valueBeforeTaxDelta > 0)
        {
            if (items.Count > 120) e.Add(("installments", "Tối đa 120 đợt"));
            if (items.Any(i => string.IsNullOrWhiteSpace(i.Title) || i.Title.Length > 200)) e.Add(("installments", "Mỗi đợt cần tên (≤ 200 ký tự)"));
            if (items.Any(i => i.Amount < 1)) e.Add(("installments", "Số tiền mỗi đợt phải lớn hơn 0"));
            if (items.Any(i => i.DueOn < signedOn)) e.Add(("installments", "Hạn thu trước ngày ký phụ lục"));
            var sum = items.Sum(i => i.Amount);
            if (sum > totalDelta) e.Add(("installments", $"Tổng đợt mới {sum:N0} đ vượt phần tăng {totalDelta:N0} đ"));
        }
        return e;
    }
    public static DateOnly? DueAfterUnaccept(DateOnly currentDue, DateOnly acceptedOn, DateOnly? restoreDueOn) =>
        restoreDueOn is { } d && currentDue == acceptedOn && d != currentDue ? d : null;

    public static bool UnacceptBlocked(long collected) => collected > 0;
}
