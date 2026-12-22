using System.Text.Json;

namespace OfficeHub.Realtime.Simulation;

public sealed record OfficeMap(int Version, string Name, double Grid, Rect Floor, Point Spawn, Door[] OuterDoors, Room[] Rooms, Area[] Areas,
    Seat[] Seats, MapObject[] Objects)
{
    public const double SeatTolerance = 0.05;

    public NavGrid Nav { get; private init; } = null!;

    public Rect[] SitAreas { get; private init; } = [];

    public static OfficeMap Load(string path)
    {
        var map = JsonSerializer.Deserialize<OfficeMap>(File.ReadAllText(path), new JsonSerializerOptions(JsonSerializerDefaults.Web))
                  ?? throw new InvalidOperationException($"Không đọc được bản đồ {path}");
        if (map.Version != 2) throw new InvalidOperationException($"Bản đồ {path} phải là version 2 (đang là {map.Version})");
        return map with
        {
            Nav = new NavGrid(map),
            SitAreas = map.Objects.Where(o => Sittable.Contains(o.Prefab)).Select(NavGrid.Footprint).ToArray(),
        };
    }

    public static readonly string[] Sittable = ["chair", "beanbag", "loungeSofa", "loungeSofaCorner"];

    public bool CanStand(double x, double z) =>
        Nav.Walkable(x, z)
        || Seats.Any(s => Math.Abs(s.X - x) <= SeatTolerance && Math.Abs(s.Z - z) <= SeatTolerance)
        || SitAreas.Any(f => x >= f.X0 - SeatTolerance && x <= f.X1 + SeatTolerance && z >= f.Z0 - SeatTolerance && z <= f.Z1 + SeatTolerance);

    public string? ZoneAt(double x, double z) =>
        Areas.FirstOrDefault(a => a.Contains(x, z))?.Id
        ?? (Rooms.FirstOrDefault(r => r.Walls && r.Contains(x, z)) ?? Rooms.FirstOrDefault(r => r.Contains(x, z)))?.Zone;

    public VoiceChannel VoiceAt(double x, double z) =>
        Rooms.FirstOrDefault(r => r.Walls && r.Contains(x, z)) is { } room
            ? new VoiceChannel(room.Id, room.Voice == "room")
            : new VoiceChannel(VoiceChannel.Open, false);

    public const double HearRange = 6;

    public bool CanHear(double x1, double z1, double x2, double z2, double slack = 0)
    {
        var channel = VoiceAt(x1, z1);
        if (channel.Id != VoiceAt(x2, z2).Id) return false;
        if (channel.Meeting) return true;
        double dx = x1 - x2, dz = z1 - z2, range = HearRange + slack;
        return dx * dx + dz * dz <= range * range;
    }
}

public sealed record VoiceChannel(string Id, bool Meeting)
{
    public const string Open = "open";
    public bool ScreenShare => Id != Open;
    public string LiveKitRoom => $"officehub-{Id}";
}

public record Rect(double X0, double X1, double Z0, double Z1)
{
    public bool Contains(double x, double z) => x >= X0 && x <= X1 && z >= Z0 && z <= Z1;
}
public sealed record Point(double X, double Z);
public sealed record Door(string Side, double At, double W, string? Id = null, string? Name = null);
public sealed record Room(string Id, string Name, string Kind, string Zone, bool Walls, double X0, double X1, double Z0, double Z1, Door[]? Doors = null,
    bool Glass = false, int? Capacity = null, string? Voice = null) : Rect(X0, X1, Z0, Z1);
public sealed record Area(string Id, string Name, string Dept, double X0, double X1, double Z0, double Z1) : Rect(X0, X1, Z0, Z1);
public sealed record Seat(string Id, string Dept, string Zone, double X, double Z, string Facing);
public sealed record MapObject(string Id, string Prefab, double X, double Z, double W, double D, double Rot, bool Solid, string? Action = null, string? Interact = null);
