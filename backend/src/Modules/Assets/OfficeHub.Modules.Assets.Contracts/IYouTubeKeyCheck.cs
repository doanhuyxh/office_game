using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Assets.Contracts;

public interface IYouTubeKeyCheck
{
    Task<YouTubeKeyCheckResult> CheckAsync(CancellationToken ct = default);
}

public sealed record YouTubeKeyCheckResult(bool Ok, string Message, YouTubeKeyScope? Scope = null);

[JsonConverter(typeof(JsonStringEnumConverter<YouTubeKeyProbeStatus>))]
public enum YouTubeKeyProbeStatus { Allowed, KeyBlocked, ServiceDisabled, IpBlocked, RefererBlocked, AppBlocked, Unknown }

public sealed record YouTubeKeyApiProbe(string Api, string Name, string Call, YouTubeKeyProbeStatus Status, string Label, string? Note);

public sealed record YouTubeKeyScope(IReadOnlyList<YouTubeKeyApiProbe> Apis, string Verdict, string Summary, IReadOnlyList<string> Notes, string ConsoleUrl);
