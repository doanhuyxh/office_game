using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Caching;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Organization.Features.Departments;
using OfficeHub.Modules.Organization.Features.Employees;
using OfficeHub.Modules.Organization.Features.Positions;
using OfficeHub.Modules.Organization.Features.Profile;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Organization.Features.Guides;
using OfficeHub.Modules.Organization.Infrastructure;

namespace OfficeHub.Modules.Organization;

public sealed class OrganizationModule : IModule
{
    public string Name => "org";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<OrgDbContext>(config, OrgDbContext.Schema);
        services.AddFieldEncryption(config);
        services.AddEncryptedColumns<OrgDbContext, Domain.Employee>(nameof(Domain.Employee.IdNumberEncrypted), nameof(Domain.Employee.BankAccountEncrypted));
        services.AddEncryptedColumns<OrgDbContext, Domain.ProfileChangeRequest>(nameof(Domain.ProfileChangeRequest.DataEncrypted));
        services.AddCatalogCache<OrgDbContext>(r => r
            .On<Domain.Employee>(OrgCacheTags.Employees)
            .On<Domain.Department>(OrgCacheTags.Departments, OrgCacheTags.Employees)
            .On<Domain.Position>(OrgCacheTags.Positions));
        services.AddScoped<OrgCatalog>();
        services.AddScoped<IEmployeeDirectory, EmployeeDirectory>();
        services.AddScoped<IFinanceAccess, FinanceAccess>();
        services.AddOfficePresenceClient(config);
        services.AddHostedService<OrgMigrator>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var org = api.MapGroup("/org").RequireAuthorization();
        DepartmentEndpoints.Map(org);
        PositionEndpoints.Map(org);
        GuideEndpoints.Map(org);
        ProfileEndpoints.Map(org);
        EmployeeEndpoints.Map(org);
        ImportEndpoints.Map(org);
        BulkEndpoints.Map(org);
        AccountEndpoints.Map(org);
    }
}
