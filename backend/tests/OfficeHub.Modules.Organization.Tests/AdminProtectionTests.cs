using OfficeHub.Modules.Organization.Domain;
using static OfficeHub.Modules.Organization.Domain.AdminProtection;

namespace OfficeHub.Modules.Organization.Tests;

public class AdminProtectionTests
{
    private static readonly Guid Hr = Guid.NewGuid(), Admin1 = Guid.NewGuid(), Admin2 = Guid.NewGuid(), Staff = Guid.NewGuid();

    [Fact]
    public void Cannot_resign_self_even_as_admin()
    {
        Assert.Equal(SelfResignMessage, CanResign(Hr, false, [new(Hr, false)], [Admin1]).Forbidden);
        Assert.Equal(SelfResignMessage, CanResign(Admin1, true, [new(Admin1, true), new(Staff, false)], [Admin1, Admin2]).Forbidden);
    }

    [Fact]
    public void Hr_cannot_resign_admin_account() =>
        Assert.Equal(AdminResignMessage, CanResign(Hr, false, [new(Staff, false), new(Admin2, true)], [Admin1, Admin2]).Forbidden);

    [Fact]
    public void Hr_can_resign_normal_staff() => Assert.True(CanResign(Hr, false, [new(Staff, false)], [Admin1]).Allowed);

    [Fact]
    public void Admin_can_resign_another_admin_while_one_remains() =>
        Assert.True(CanResign(Admin1, true, [new(Admin2, true)], [Admin1, Admin2]).Allowed);

    [Fact]
    public void Cannot_resign_the_last_active_admins()
    {
        // Admin1 (seed, không có hồ sơ) đã bị khoá → chỉ còn Admin2
        Assert.Equal(LastAdminMessage, CanResign(Admin1, true, [new(Admin2, true)], [Admin2]).Conflict);
    }

    [Fact]
    public void Only_admin_marks_admin_as_bot()
    {
        Assert.Equal(AdminBotMessage, CanSetBot(callerIsAdmin: false, targetIsAdmin: true).Forbidden);
        Assert.True(CanSetBot(callerIsAdmin: true, targetIsAdmin: true).Allowed);
        Assert.True(CanSetBot(callerIsAdmin: false, targetIsAdmin: false).Allowed);
    }

    [Fact]
    public void Dropping_admin_role_keeps_at_least_one_active_admin()
    {
        Assert.Equal(LastAdminMessage, CanDropAdminRole(Admin2, true, keepsAdmin: false, [Admin2]).Conflict);
        Assert.True(CanDropAdminRole(Admin2, true, keepsAdmin: false, [Admin1, Admin2]).Allowed);
        Assert.True(CanDropAdminRole(Admin2, true, keepsAdmin: true, [Admin2]).Allowed);
        Assert.True(CanDropAdminRole(Staff, false, keepsAdmin: false, [Admin2]).Allowed);
    }
}
