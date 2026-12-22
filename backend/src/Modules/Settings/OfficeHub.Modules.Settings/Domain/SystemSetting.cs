using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Settings.Domain;

[Audited]
public sealed class SystemSetting
{
    public required string Group { get; set; }
    public required string Name { get; set; }
    public required string ValuesJson { get; set; }
    public string? SecretsEncrypted { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid? UpdatedById { get; set; }
    public string? UpdatedByName { get; set; }
}
