using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Realtime.Simulation;

public static class OfficeRoster
{
    public const string OpenArea = "Khu mở";

    public static List<OfficePresenceItem> Build(Presence presence, BotPresence bots, OfficeMap map, DateTimeOffset now)
    {
        var items = new List<OfficePresenceItem>();
        var people = new HashSet<string>();
        foreach (var p in presence.All)
        {
            if (!Guid.TryParse(p.UserId, out var id)) continue;
            people.Add(p.UserId);
            items.Add(new OfficePresenceItem(id, false, OfficeStatus.Person, map.WallRoomOf(p)?.Name ?? OpenArea));
        }
        foreach (var bot in bots.All)
        {
            if (people.Contains(bot.UserId) || now - bot.LastAt > BotPresence.Timeout || !Guid.TryParse(bot.UserId, out var id)) continue;
            var (status, detail) = StatusOf(bot, map);
            items.Add(new OfficePresenceItem(id, true, status, detail));
        }
        return items;
    }

    public static (string Status, string? Detail) StatusOf(Bot bot, OfficeMap map)
    {
        var (error, waiting, meeting, busy, task) = (bot.Error, bot.Waiting, bot.Meeting, bot.Busy, bot.Task);
        if (error is not null)
            return (OfficeStatus.Attention, Join(error.Text, BotPresence.CodeOf(error.Task)));
        if (waiting.Count == 1)
            return (OfficeStatus.Attention, Join(waiting[0].Kind == BotWaitingRoute.Approval ? "Chờ duyệt" : "Chờ phản hồi", waiting[0].Code));
        if (waiting.Count > 1)
            return (OfficeStatus.Attention, Join($"{waiting.Count} việc chờ người", string.Join(", ", waiting.Select(w => w.Code))));
        if (meeting is not null)
            return (OfficeStatus.Meeting, map.Rooms.FirstOrDefault(r => r.Id == meeting.RoomId)?.Name ?? meeting.RoomId);
        if (busy == true) return (OfficeStatus.Working, task);
        return (busy == false ? OfficeStatus.Idle : OfficeStatus.Present, PlaceOf(bot.X, bot.Z, map));
    }

    private static string PlaceOf(double x, double z, OfficeMap map) =>
        map.Rooms.FirstOrDefault(r => r.Contains(x, z))?.Name ?? map.Areas.FirstOrDefault(a => a.Contains(x, z))?.Name ?? OpenArea;

    private static string Join(string reason, string? code) => code is null ? reason : $"{reason} · {code}";
}
