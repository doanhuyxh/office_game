using OfficeHub.Modules.Organization.Domain;

namespace OfficeHub.Modules.Organization.Tests;

public class SelfPublishTests
{
    [Theory]
    [InlineData(1, true)]
    [InlineData(5, true)]
    [InlineData(6, true)]
    [InlineData(7, false)]
    [InlineData(8, false)]
    [InlineData(0, false)]
    public void Only_specialist_and_above_can_self_publish(int level, bool expected) =>
        Assert.Equal(expected, PositionLadder.CanSelfPublish(level));

    [Fact]
    public void Specialist_level_matches_default_ladder() =>
        Assert.Equal(PositionLadder.SpecialistLevel, PositionLadder.LevelOf("Chuyên viên"));
}
