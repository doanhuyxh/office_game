namespace OfficeHub.Modules.LaborContracts.Contracts;

public interface ISalaryLookup
{
    Task<IReadOnlyDictionary<Guid, SalaryInfo>> GetAsync(IReadOnlyCollection<Guid> employeeIds, DateOnly date, CancellationToken ct = default);
}

public sealed record SalaryInfo(Guid EmployeeId, Guid ContractId, string ContractNumber, decimal? Salary, decimal? Allowance, string ContractType = "Indefinite");
