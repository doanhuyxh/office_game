using OfficeHub.Modules.Organization.Domain;

namespace OfficeHub.Modules.Organization.Tests;

public class PositionGrantTests
{
    private static readonly Guid Old = Guid.NewGuid(), New = Guid.NewGuid();

    [Theory]
    [InlineData(0, false, false)]
    [InlineData(1, false, true)]
    [InlineData(0, true, true)]
    [InlineData(6, true, true)]
    public void Privileged_when_any_finance_bit_or_task_columns(int finance, bool columns, bool expected) =>
        Assert.Equal(expected, PositionGrant.IsPrivileged(finance, columns));

    [Fact]
    public void Hr_cannot_grant_self_a_privileged_position() =>
        Assert.True(PositionGrant.BlocksSelfGrant(isSelf: true, isAdmin: false, Old, New, newIsPrivileged: true));

    [Fact]
    public void Hr_can_grant_privileged_position_to_someone_else() =>
        Assert.False(PositionGrant.BlocksSelfGrant(isSelf: false, isAdmin: false, Old, New, newIsPrivileged: true));

    [Fact]
    public void Admin_can_grant_self() =>
        Assert.False(PositionGrant.BlocksSelfGrant(isSelf: true, isAdmin: true, Old, New, newIsPrivileged: true));

    [Fact]
    public void Keeping_current_privileged_position_is_allowed() =>
        Assert.False(PositionGrant.BlocksSelfGrant(isSelf: true, isAdmin: false, Old, Old, newIsPrivileged: true));

    [Fact]
    public void Self_can_take_plain_position_or_clear_it()
    {
        Assert.False(PositionGrant.BlocksSelfGrant(isSelf: true, isAdmin: false, Old, New, newIsPrivileged: false));
        Assert.False(PositionGrant.BlocksSelfGrant(isSelf: true, isAdmin: false, Old, null, newIsPrivileged: false));
    }
}
