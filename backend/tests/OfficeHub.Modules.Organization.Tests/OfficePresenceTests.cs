using System.Net;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Caching;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Organization.Domain;
using OfficeHub.Modules.Organization.Features.Employees;
using OfficeHub.Modules.Organization.Infrastructure;

namespace OfficeHub.Modules.Organization.Tests;

public sealed class OfficePresenceTests : IAsyncLifetime
{
    private ServiceProvider _sp = null!;
    private readonly Guid[] _users = [.. Enumerable.Range(0, 6).Select(_ => Guid.NewGuid())];
    private Guid[] _ids = [];

    private sealed class NoEncryption : IFieldEncryptor
    {
        public string Encrypt(string plain) => plain;
        public string Decrypt(string token) => token;
    }

    private sealed class FakeOffice(IReadOnlyList<OfficePresenceItem>? live) : IOfficePresenceClient
    {
        public Task<IReadOnlyList<OfficePresenceItem>?> GetAsync(CancellationToken ct) => Task.FromResult(live);
    }

    private sealed class NoAccounts : IAccountService
    {
        public Task<IReadOnlyDictionary<Guid, AccountInfo>> GetManyAsync(IReadOnlyCollection<Guid> userIds, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyDictionary<Guid, AccountInfo>>(new Dictionary<Guid, AccountInfo>());
        public Task<AccountResult> CreateWithPasswordAsync(NewAccount account, string tempPassword, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> CreateInvitedAsync(NewAccount account, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> SendInviteAsync(Guid userId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> ResetToTempPasswordAsync(Guid userId, string tempPassword, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> SetRolesAsync(Guid userId, IReadOnlyCollection<string> roles, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> ResetTwoFactorAsync(Guid userId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountResult> SignOutAllDevicesAsync(Guid userId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task SetActiveAsync(Guid userId, bool active, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<bool> SetBotAsync(Guid userId, bool isBot, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<bool> SetFullNameAsync(Guid userId, string fullName, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<int> SyncFullNamesAsync(IReadOnlyDictionary<Guid, string> names, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AccountInfo?> GetAsync(Guid userId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<AccountInfo>> ListByRoleAsync(string role, CancellationToken ct = default) => throw new NotSupportedException();
    }

    public async Task InitializeAsync()
    {
        var s = new ServiceCollection();
        var dbName = Guid.NewGuid().ToString();
        s.AddDbContext<OrgDbContext>(o => o.UseInMemoryDatabase(dbName));
        s.AddCatalogCache<OrgDbContext>(r => r.On<Employee>(OrgCacheTags.Employees));
        s.AddSingleton<IFieldEncryptor, NoEncryption>();
        s.AddScoped<OrgCatalog>();
        s.AddScoped<IEmployeeDirectory, EmployeeDirectory>();
        _sp = s.BuildServiceProvider();

        await using var scope = _sp.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<OrgDbContext>();
        Employee E(int i, Guid? manager, EmployeeStatus status = EmployeeStatus.Active) => new()
        {
            Code = $"NV{i + 1:000}", FullName = $"NV{i + 1:000}", ManagerId = manager, UserId = _users[i],
            JoinedAt = new DateOnly(2025, 1, 1), Status = status,
        };
        var boss = E(0, null);
        var mgr = E(1, boss.Id);
        var staff = E(2, mgr.Id);
        var staff2 = E(3, mgr.Id);
        var other = E(4, boss.Id);
        var gone = E(5, mgr.Id, EmployeeStatus.Resigned);
        Employee[] all = [boss, mgr, staff, staff2, other, gone];
        db.AddRange(all);
        await db.SaveChangesAsync();
        _ids = [.. all.Select(e => e.Id)];
    }

    public async Task DisposeAsync() => await _sp.DisposeAsync();

    private ClaimsPrincipal User(int i, params string[] roles) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, _users[i].ToString()), .. roles.Select(r => new Claim(ClaimTypes.Role, r))], "test"));

    private FakeOffice Live(params int[] indexes) => new([.. indexes.Select(i => new OfficePresenceItem(_users[i], false, OfficeStatus.Person, "Khu mở"))]);

    private async Task<OfficePresenceResponse> Status(ClaimsPrincipal user, IOfficePresenceClient office)
    {
        await using var scope = _sp.CreateAsyncScope();
        var sp = scope.ServiceProvider;
        return (await EmployeeEndpoints.OfficePresenceAsync(user, sp.GetRequiredService<OrgDbContext>(),
            sp.GetRequiredService<IEmployeeDirectory>(), office, default)).Value!;
    }

    private async Task<PagedResult<EmployeeListItem>> List(ClaimsPrincipal user, IOfficePresenceClient office, int page, int pageSize, bool? inOffice = true) =>
        ((Microsoft.AspNetCore.Http.HttpResults.Ok<PagedResult<EmployeeListItem>>)await ListRaw(user, office, page, pageSize, inOffice)).Value!;

    private async Task<Microsoft.AspNetCore.Http.IResult> ListRaw(ClaimsPrincipal user, IOfficePresenceClient office, int? page, int pageSize, bool? inOffice)
    {
        await using var scope = _sp.CreateAsyncScope();
        var sp = scope.ServiceProvider;
        var res = await EmployeeEndpoints.ListAsync(null, null, null, null, inOffice, page, pageSize, user, sp.GetRequiredService<OrgDbContext>(),
            new NoAccounts(), sp.GetRequiredService<IEmployeeDirectory>(), office, default);
        return res.Result;
    }

    private IEnumerable<Guid> Ids(params int[] indexes) => indexes.Select(i => _ids[i]).Order();

    [Fact]
    public async Task Hr_sees_everyone_present_except_resigned()
    {
        var r = await Status(User(4, Roles.Hr), Live(0, 1, 2, 4, 5));
        Assert.True(r.Available);
        Assert.Equal(Ids(0, 1, 2, 4), r.Items.Select(x => x.EmployeeId).Order());
    }

    [Fact]
    public async Task Manager_sees_only_self_and_subordinates() =>
        Assert.Equal(Ids(1, 2, 3), (await Status(User(1), Live(0, 1, 2, 3, 4, 5))).Items.Select(x => x.EmployeeId).Order());

    [Fact]
    public async Task Staff_sees_only_self() =>
        Assert.Equal(Ids(2), (await Status(User(2), Live(0, 1, 2, 3, 4))).Items.Select(x => x.EmployeeId).Order());

    [Fact]
    public async Task Filter_applies_before_paging_and_within_scope()
    {
        var office = Live(0, 2, 3, 4);
        var p1 = await List(User(0, Roles.Hr), office, 1, 3);
        var p2 = await List(User(0, Roles.Hr), office, 2, 3);
        Assert.Equal((4, 3, 1), (p1.Total, p1.Items.Count, p2.Items.Count));
        var mgr = await List(User(1), office, 1, 1);
        Assert.Equal((2, "NV003"), (mgr.Total, mgr.Items.Single().Code));
        Assert.Equal(0, (await List(User(2), Live(0, 4), 1, 20)).Total);
    }

    [Fact]
    public async Task Unreachable_realtime_keeps_the_list_and_reports_unknown()
    {
        var office = new FakeOffice(null);
        var r = await Status(User(0, Roles.Hr), office);
        Assert.False(r.Available);
        Assert.Empty(r.Items);
        Assert.Equal(5, (await List(User(0, Roles.Hr), office, 1, 20, inOffice: null)).Total);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(null)]
    public async Task Unreachable_realtime_rejects_the_in_office_filter_instead_of_returning_everyone(int? page)
    {
        var res = await ListRaw(User(0, Roles.Hr), new FakeOffice(null), page, 20, true);
        var problem = Assert.IsType<Microsoft.AspNetCore.Http.HttpResults.ProblemHttpResult>(res);
        Assert.Equal(409, problem.StatusCode);
    }

    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => send(request, ct);
    }

    private sealed class Factory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, false) { BaseAddress = new Uri("http://rt"), Timeout = TimeSpan.FromMilliseconds(200) };
    }

    private static OfficePresenceClient Client(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) =>
        new(new Factory(new Handler(send)), Options.Create(new ChatSettings { InternalKey = new string('s', 40), ApiToRealtimeKey = new string('a', 40) }),
            NullLogger<OfficePresenceClient>.Instance);

    [Fact]
    public async Task Client_sends_its_own_key_and_reads_items()
    {
        string? key = null;
        var client = Client((req, _) =>
        {
            key = req.Headers.GetValues(BotActivityRoute.KeyHeader).Single();
            var json = $$"""[{"userId":"{{_users[0]}}","bot":true,"status":"idle","detail":"Pantry"}]""";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        });
        var items = await client.GetAsync(default);
        Assert.Equal(new string('a', 40), key);
        Assert.Equal(new OfficePresenceItem(_users[0], true, OfficeStatus.Idle, "Pantry"), Assert.Single(items!));
    }

    [Fact]
    public async Task Client_returns_unknown_when_realtime_is_silent_rejects_or_is_down()
    {
        Assert.Null(await Client(async (_, ct) => { await Task.Delay(Timeout.Infinite, ct); return new(); }).GetAsync(default));
        Assert.Null(await Client((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized))).GetAsync(default));
        Assert.Null(await Client((_, _) => throw new HttpRequestException("refused")).GetAsync(default));
    }
}
