namespace OfficeHub.Modules.Sales.Contracts;

public interface ISalesOutlook
{
    Task<ReceivablesOutlook> ReceivablesAsync(CancellationToken ct = default);

    Task<PipelineOutlook> PipelineAsync(CancellationToken ct = default);

    Task<IReadOnlyList<OpenInstallment>> OpenInstallmentsAsync(CancellationToken ct = default);

    Task<IReadOnlyList<OpenOpportunity>> OpenOpportunitiesAsync(CancellationToken ct = default);
}

public sealed record OpenInstallment(Guid InstallmentId, Guid ContractId, string ContractCode, Guid CustomerId, string CustomerName, string Title,
    DateOnly DueOn, long Remaining);

public sealed record OpenOpportunity(Guid OpportunityId, Guid CustomerId, string CustomerName, string Title, string Stage, DateOnly? ExpectedCloseOn,
    long Value, int Probability, long Weighted);

public sealed record ReceivablesOutlook(long Outstanding, long Overdue, int OverdueCount, long DueSoon, IReadOnlyList<AgingBucketSum> Aging);

public sealed record AgingBucketSum(string Bucket, long Amount, int Count);

public sealed record PipelineOutlook(int OpenCount, long OpenValue, long Weighted, IReadOnlyList<PipelineStageSum> ByStage);

public sealed record PipelineStageSum(string Stage, int Count, long Value, long Weighted);
