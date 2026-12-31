namespace OfficeHub.Modules.Identity.Contracts;

public interface IAccountService
{
    Task<AccountResult> CreateWithPasswordAsync(NewAccount account, string tempPassword, CancellationToken ct = default);

    Task<AccountResult> CreateInvitedAsync(NewAccount account, CancellationToken ct = default);

    Task<AccountResult> SendInviteAsync(Guid userId, CancellationToken ct = default);

    Task<AccountResult> ResetToTempPasswordAsync(Guid userId, string tempPassword, CancellationToken ct = default);

    Task<AccountResult> SetRolesAsync(Guid userId, IReadOnlyCollection<string> roles, CancellationToken ct = default);

    Task<AccountResult> ResetTwoFactorAsync(Guid userId, CancellationToken ct = default);

    Task<AccountResult> SignOutAllDevicesAsync(Guid userId, CancellationToken ct = default);

    Task SetActiveAsync(Guid userId, bool active, CancellationToken ct = default);

    Task<bool> SetBotAsync(Guid userId, bool isBot, CancellationToken ct = default);

    Task<bool> SetFullNameAsync(Guid userId, string fullName, CancellationToken ct = default);

    Task<int> SyncFullNamesAsync(IReadOnlyDictionary<Guid, string> names, CancellationToken ct = default);

    Task<AccountInfo?> GetAsync(Guid userId, CancellationToken ct = default);

    Task<IReadOnlyDictionary<Guid, AccountInfo>> GetManyAsync(IReadOnlyCollection<Guid> userIds, CancellationToken ct = default);

    Task<IReadOnlyList<AccountInfo>> ListByRoleAsync(string role, CancellationToken ct = default);
}

public sealed record NewAccount(string UserName, string? Email, string FullName, IReadOnlyCollection<string> Roles);

public sealed record AccountResult(bool Succeeded, Guid? UserId, IReadOnlyList<string> Errors, string? Code = null)
{
    public static AccountResult Ok(Guid userId) => new(true, userId, []);
    public static AccountResult Fail(params string[] errors) => new(false, null, errors);
    public static AccountResult FailWithCode(string code, string error) => new(false, null, [error], code);
}

public static class AccountErrors
{
    public const string EmailFailed = "email_failed";
}

public sealed record AccountInfo(
    Guid Id,
    string UserName,
    string? Email,
    IReadOnlyList<string> Roles,
    bool IsActive,
    bool MustChangePassword,
    bool InvitePending,
    DateTimeOffset? LastLoginAt,
    string FullName = "",
    bool TwoFactorEnabled = false,
    bool IsBot = false);

