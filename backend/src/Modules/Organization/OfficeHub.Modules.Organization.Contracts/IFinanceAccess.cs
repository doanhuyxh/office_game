
namespace OfficeHub.Modules.Organization.Contracts;

public interface IFinanceAccess
{
    Task<FinancePermission> GetAsync(Guid userId, CancellationToken ct = default);

    Task<IReadOnlyList<Guid>> ListUserIdsAsync(FinancePermission required, CancellationToken ct = default);
}
