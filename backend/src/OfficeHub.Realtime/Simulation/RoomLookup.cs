namespace OfficeHub.Realtime.Simulation;

public static class RoomLookup
{
    public static Room? WallRoomOf(this OfficeMap map, Player p)
    {
        float x, z;
        lock (p) { x = p.X; z = p.Z; }
        return map.Rooms.FirstOrDefault(r => r.Walls && r.Contains(x, z));
    }
}
