namespace OfficeHub.BuildingBlocks.Configuration;

public static class TwoFactorScopes
{
    public const string AdminHr = "admin_hr";
    public const string Managers = "managers";
    public const string All = "all";
    public static readonly string[] Values = [AdminHr, Managers, All];
}

public sealed class TwoFactorSettings
{
    public string Scope { get; init; } = TwoFactorScopes.AdminHr;
}

public sealed class SessionSettings
{
    public const int DefaultIdleHours = 168, MinIdleHours = 1, MaxIdleHours = 720, MaxMaxDays = 365;
    public const int DefaultMaxDevices = 5, MinMaxDevices = 1, MaxMaxDevices = 20;

    public int IdleHours { get; init; } = DefaultIdleHours;
    public int MaxDays { get; init; }
    public int MaxDevices { get; init; } = DefaultMaxDevices;

    public TimeSpan Idle => TimeSpan.FromHours(IdleHours);
    public TimeSpan? MaxAge => MaxDays > 0 ? TimeSpan.FromDays(MaxDays) : null;
}

public sealed class PasswordPolicySettings
{
    public const int DefaultMinLength = 8, MinMinLength = 8, MaxMinLength = 64;
    public const int DefaultMaxFailures = 5, MinMaxFailures = 3, MaxMaxFailures = 20;
    public const int DefaultBlockMinutes = 15, MinBlockMinutes = 1, MaxBlockMinutes = 1440;

    public int MinLength { get; init; } = DefaultMinLength;
    public bool RequireDigit { get; init; } = true;
    public bool RequireLowercase { get; init; } = true;
    public bool RequireUppercase { get; init; }
    public bool RequireNonAlphanumeric { get; init; }
    public int MaxFailures { get; init; } = DefaultMaxFailures;
    public int BlockMinutes { get; init; } = DefaultBlockMinutes;

    public TimeSpan BlockFor => TimeSpan.FromMinutes(BlockMinutes);

    public string BlockText => FormatDuration(BlockFor);

    public static string FormatDuration(TimeSpan d)
    {
        var m = (int)Math.Round(d.TotalMinutes);
        return m switch
        {
            < 60 => $"{m} phút",
            _ when m % 60 == 0 => $"{m / 60} giờ",
            _ => $"{m / 60} giờ {m % 60} phút",
        };
    }

    public string Describe()
    {
        var parts = new List<string>();
        if (RequireDigit) parts.Add("chữ số");
        if (RequireLowercase) parts.Add("chữ thường");
        if (RequireUppercase) parts.Add("chữ hoa");
        if (RequireNonAlphanumeric) parts.Add("ký tự đặc biệt");
        return parts.Count == 0 ? $"tối thiểu {MinLength} ký tự" : $"tối thiểu {MinLength} ký tự, có {string.Join(", ", parts)}";
    }
}

public sealed class CompanySettings
{
    public const string LogoPrefix = "settings/company/";
    public const long LogoMaxBytes = 1024 * 1024;

    public string Name { get; init; } = "OfficeHub";
    public string? LegalName { get; init; }
    public string? TaxCode { get; init; }
    public string? Address { get; init; }
    public string? Phone { get; init; }
    public string? Email { get; init; }
    public string? Website { get; init; }
    public string? LogoKey { get; init; }
    public DateTimeOffset? UpdatedAt { get; init; }

    public static bool IsLogoKey(string? key) => key is not null && key.StartsWith(LogoPrefix, StringComparison.Ordinal) && !key.Contains("..");
}
