namespace OfficeHub.Modules.Finance.Contracts;

public interface IFinanceLedger
{
    Task<LedgerWriteResult> RecordIncomeAsync(LedgerIncome income, CancellationToken ct = default);

    Task<IReadOnlyDictionary<Guid, long>> ActiveSourcesAsync(string sourceType, IReadOnlyCollection<Guid> sourceIds, CancellationToken ct = default);

    Task<IReadOnlyList<ProjectLedgerRow>> ProjectTotalsAsync(IReadOnlyCollection<Guid> projectIds, CancellationToken ct = default);
}

public sealed record ProjectLedgerRow(Guid ProjectId, DateOnly Month, bool IsIncome, string? CategoryName, long Amount);

public sealed record LedgerIncome(string SourceType, Guid SourceId, DateOnly Date, long Amount, Guid AccountId, Guid? CategoryId, Guid? BusinessLineId,
    string? Counterparty, string? Description, string? InvoiceNumber, Guid CreatedByUserId, string CreatedByName);

public sealed record LedgerWriteResult(Guid? EntryId, IReadOnlyDictionary<string, string> Errors)
{
    public bool Succeeded => EntryId is not null;
}
