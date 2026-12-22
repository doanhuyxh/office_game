namespace OfficeHub.Modules.Assets.Contracts;

public interface IServiceRenewals
{
    Task<IReadOnlyList<ServiceRenewal>> ActiveRenewalsAsync(CancellationToken ct = default);
}

public sealed record ServiceRenewal(Guid ServiceId, string Name, string? Vendor, string Cycle, long Cost, DateOnly RenewalDate);
