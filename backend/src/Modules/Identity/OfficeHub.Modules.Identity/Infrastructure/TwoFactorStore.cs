using Microsoft.AspNetCore.Identity;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

internal static class TwoFactorStore
{
    public static async Task ClearTwoFactorAsync(this UserManager<AppUser> users, AppUser user)
    {
        await users.SetTwoFactorEnabledAsync(user, false);
        await users.RemoveAuthenticationTokenAsync(user, TwoFactorRules.StoreProvider, TwoFactorRules.AuthenticatorKeyName);
        await users.RemoveAuthenticationTokenAsync(user, TwoFactorRules.StoreProvider, TwoFactorRules.RecoveryCodesName);
    }
}
