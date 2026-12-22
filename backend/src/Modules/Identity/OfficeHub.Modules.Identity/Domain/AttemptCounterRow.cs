namespace OfficeHub.Modules.Identity.Domain;

public sealed class AttemptCounterRow
{
    public string Key { get; set; } = "";
    public int Count { get; set; }
    public DateTimeOffset Until { get; set; }
}
