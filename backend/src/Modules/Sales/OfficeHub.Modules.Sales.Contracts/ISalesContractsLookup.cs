namespace OfficeHub.Modules.Sales.Contracts;

public interface ISalesContractsLookup
{
    Task<SalesContractRef?> GetAsync(Guid contractId, CancellationToken ct = default);
    Task<IReadOnlyList<SalesContractRef>> GetManyAsync(IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default);
    Task<IReadOnlyList<SalesContractRef>> SearchActiveAsync(string? search, CancellationToken ct = default);
    Task<IReadOnlyList<InstallmentRef>> InstallmentsAsync(Guid contractId, CancellationToken ct = default);
    Task<IReadOnlySet<Guid>> VisibleToAsync(Guid userId, IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default);
    Task<DateOnly?> MarkAcceptedAsync(Guid installmentId, DateOnly acceptedOn, string milestoneTitle, string projectName, int attachmentCount = 0, CancellationToken ct = default);

    Task<UnacceptResult> UnmarkAcceptedAsync(Guid installmentId, DateOnly? restoreDueOn, DateOnly acceptedOn, string milestoneTitle, string projectName, string reason,
        CancellationToken ct = default);

    Task<IReadOnlyList<AppendixRef>> AppendicesOfChangeRequestsAsync(IReadOnlyCollection<Guid> changeRequestIds, CancellationToken ct = default);

    Task NotifyChangeRequestApprovedAsync(IReadOnlyCollection<Guid> contractIds, string changeRequestCode, string changeRequestTitle, string projectName,
        CancellationToken ct = default);
}

public enum UnacceptResult { Done, Blocked, NotLinked }

public sealed record AppendixRef(Guid Id, Guid ChangeRequestId, string Code, Guid ContractId, string ContractCode, DateOnly SignedOn);

public sealed record SalesContractRef(Guid Id, string Code, string Title, string CustomerName, string Status, Guid? BusinessLineId);

public sealed record InstallmentRef(Guid Id, Guid ContractId, string Title, DateOnly DueOn, bool Cancelled);
