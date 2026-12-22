namespace OfficeHub.Modules.Projects.Domain;

public static class FollowerRules
{
    public const int MaxFollowers = 30;

    public static string? AddError(bool isMember, bool alreadyFollowing, int currentCount)
    {
        if (alreadyFollowing) return null;
        if (!isMember) return "Người theo dõi phải là thành viên dự án";
        return currentCount >= MaxFollowers ? $"Tối đa {MaxFollowers} người theo dõi một việc" : null;
    }
}
