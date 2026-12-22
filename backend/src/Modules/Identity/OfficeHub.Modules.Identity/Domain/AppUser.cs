using OfficeHub.BuildingBlocks.Auditing;
using Microsoft.AspNetCore.Identity;

namespace OfficeHub.Modules.Identity.Domain;

[Audited]
public sealed class AppUser : IdentityUser<Guid>
{
    public string FullName { get; set; } = "";
    public bool MustChangePassword { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastLoginAt { get; set; }
    public bool IsBot { get; set; }
}
