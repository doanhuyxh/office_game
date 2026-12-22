using System.Security.Cryptography;
using System.Text;

namespace OfficeHub.Modules.Projects.Domain;

public enum UploadLinkState
{
    Active,
    Gone,
}

public static class UploadLinkRules
{
    public static readonly IReadOnlyList<int> AllowedMinutes = [15, 60, 1440];
    public const int DefaultMinutes = 60;
    public const int MaxFilesPerLink = 50;
    public const int MaxActivePerTask = 10;
    public const int TokenBytes = 32;
    public const int PublicRequestsPerMinute = 60;

    public static TimeSpan? Lifetime(int? minutes) =>
        minutes is null ? TimeSpan.FromMinutes(DefaultMinutes)
        : AllowedMinutes.Contains(minutes.Value) ? TimeSpan.FromMinutes(minutes.Value) : null;

    public static string NewToken() => Base64Url(RandomNumberGenerator.GetBytes(TokenBytes));

    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static bool LooksLikeToken(string? token) =>
        token is { Length: 43 } && token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    public static UploadLinkState State(DateTimeOffset expiresAt, DateTimeOffset? revokedAt, DateTimeOffset now, bool projectActive, bool creatorIsMember) =>
        revokedAt is null && expiresAt > now && projectActive && creatorIsMember ? UploadLinkState.Active : UploadLinkState.Gone;

    public static bool FilesLeft(int sent, int pending) => sent + pending < MaxFilesPerLink;

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
