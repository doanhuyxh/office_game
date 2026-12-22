namespace OfficeHub.Modules.Sales.Contracts;

public interface ISalesRevenueLookup
{
    Task<IReadOnlyList<ContractRevenue>> ContractRevenueAsync(IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default);
}

public sealed record ContractRevenue(Guid ContractId, string Code, string Title, string CustomerName, string Status, long ValueBeforeTax, int VatRate, long TotalValue,
    long Scheduled, long Collected, IReadOnlyList<CollectedOn> Collections);

public sealed record CollectedOn(DateOnly Date, long Amount);
