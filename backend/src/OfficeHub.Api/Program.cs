using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Hosting;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Approval;
using OfficeHub.Modules.Attendance;
using OfficeHub.Modules.Audit;
using OfficeHub.Modules.Assets;
using OfficeHub.Modules.Finance;
using OfficeHub.Modules.Sales;
using OfficeHub.Modules.Projects;
using OfficeHub.Modules.Documents;
using OfficeHub.Modules.Chat;
using OfficeHub.Modules.News;
using OfficeHub.Modules.LaborContracts;
using OfficeHub.Modules.Identity;
using OfficeHub.Modules.Leave;
using OfficeHub.Modules.Meetings;
using OfficeHub.Modules.Payroll;
using OfficeHub.Modules.Notification;
using OfficeHub.Modules.Organization;
using OfficeHub.Modules.Reporting;
using OfficeHub.Modules.Settings;
using OfficeHub.Api;
using Scalar.AspNetCore;

EnvLoader.Load();
var builder = WebApplication.CreateBuilder(args);
builder.AddOfficeHubDefaults("officehub-api");

builder.Services.AddOfficeHubFileStorage(builder.Configuration);
builder.Services.AddSingleton<StorageReport>();
builder.Services.AddSingleton<OpsReport>();
builder.Services.AddOfficeHubEmail(builder.Configuration);
builder.Services.AddOfficeHubAuthorization();
builder.Services.AddOpenApi();

IModule[] modules =
[
    new IdentityModule(),
    new OrganizationModule(),
    new AttendanceModule(),
    new LeaveModule(),
    new LaborContractsModule(),
    new ApprovalModule(),
    new NotificationModule(),
    new MeetingsModule(),
    new PayrollModule(),
    new ReportingModule(),
    new AuditModule(),
    new DocumentsModule(),
    new AssetsModule(),
    new FinanceModule(),
    new SalesModule(),
    new ProjectsModule(),
    new ChatModule(),
    new NewsModule(),
    new SettingsModule(),
];
foreach (var m in modules) m.Register(builder.Services, builder.Configuration);

var app = builder.Build();
app.UseOfficeHubDefaults();
app.UseCors();
app.UseCsrfGuard();
app.UseAuthentication();
app.UsePasswordChangeGate();
app.UseTwoFactorEnrollmentGate();
app.UseAuthorization();
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

app.MapSystemEndpoints();

var api = app.MapGroup("/api");
foreach (var m in modules) m.MapEndpoints(api);

app.Run();

public partial class Program;
