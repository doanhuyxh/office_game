using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Approval.Domain;

namespace OfficeHub.Modules.Approval.Infrastructure;

internal sealed class DelegationLookup(ApprovalDbContext db, TimeProvider clock, IOptions<OfficeSettings> office)
{
    private readonly TimeZoneInfo _tz = TimeZoneInfo.FindSystemTimeZoneById(office.Value.TimeZone);

    public DateOnly Today() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), _tz).DateTime);

    public async Task<IReadOnlySet<Guid>> DelegatorsOfAsync(Guid? delegateEmployeeId, CancellationToken ct)
    {
        if (delegateEmployeeId is not { } id) return new HashSet<Guid>();
        var today = Today();
        var list = await db.Delegations.AsNoTracking()
            .Where(d => d.DelegateEmployeeId == id && d.RevokedAt == null && d.FromDate <= today && d.ToDate >= today)
            .Select(d => d.DelegatorEmployeeId).ToListAsync(ct);
        return list.ToHashSet();
    }

    public async Task<ApprovalDelegation?> ActiveOfAsync(Guid delegatorEmployeeId, CancellationToken ct)
    {
        var today = Today();
        return await db.Delegations.AsNoTracking()
            .Where(d => d.DelegatorEmployeeId == delegatorEmployeeId && d.RevokedAt == null && d.FromDate <= today && d.ToDate >= today)
            .OrderByDescending(d => d.CreatedAt).FirstOrDefaultAsync(ct);
    }
}
