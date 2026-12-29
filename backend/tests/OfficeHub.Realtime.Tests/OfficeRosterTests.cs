using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.Realtime.Hubs;
using OfficeHub.Realtime.Simulation;

namespace OfficeHub.Realtime.Tests;

public class OfficeRosterTests
{
    private static readonly OfficeMap Map = OfficeMap.Load(FindMap());
    private static readonly DateTimeOffset T0 = new(2026, 11, 10, 3, 0, 0, TimeSpan.Zero);

    private static string FindMap()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
            if (File.Exists(Path.Combine(d.FullName, "shared", "office-map.json"))) return Path.Combine(d.FullName, "shared", "office-map.json");
        throw new InvalidOperationException("Không tìm thấy shared/office-map.json");
    }

    private static Bot NewBot() => new() { UserId = Guid.NewGuid().ToString(), LastAt = T0, X = (float)Map.Spawn.X, Z = (float)Map.Spawn.Z };
    private static BotWaitingTask Waiting(string code, string kind) => new(Guid.NewGuid(), Guid.NewGuid(), code, "Việc", "Chờ review", kind, T0);

    [Fact]
    public void Status_follows_the_priority_order()
    {
        var bot = NewBot();
        Assert.Equal(OfficeStatus.Present, OfficeRoster.StatusOf(bot, Map).Status);
        bot.Busy = false;
        Assert.Equal(OfficeStatus.Idle, OfficeRoster.StatusOf(bot, Map).Status);
        (bot.Busy, bot.Task) = (true, "TEST-1 · Sửa lỗi");
        Assert.Equal((OfficeStatus.Working, "TEST-1 · Sửa lỗi"), OfficeRoster.StatusOf(bot, Map));
        var room = Map.Rooms.First();
        bot.Meeting = new BotMeeting(Guid.NewGuid(), room.Id, "Họp");
        Assert.Equal((OfficeStatus.Meeting, room.Name), OfficeRoster.StatusOf(bot, Map));
        bot.Waiting = [Waiting("TEST-2", BotWaitingRoute.Approval)];
        Assert.Equal((OfficeStatus.Attention, "Chờ duyệt · TEST-2"), OfficeRoster.StatusOf(bot, Map));
        bot.Waiting = [Waiting("TEST-2", BotWaitingRoute.Approval), Waiting("TEST-3", "reply")];
        Assert.Equal((OfficeStatus.Attention, "2 việc chờ người · TEST-2, TEST-3"), OfficeRoster.StatusOf(bot, Map));
        bot.Error = new BotError("Hết lượt", "TEST-4 · Deploy", null, null);
        Assert.Equal((OfficeStatus.Attention, "Hết lượt · TEST-4"), OfficeRoster.StatusOf(bot, Map));
    }

    [Fact]
    public void Lists_people_and_recent_bots_and_a_real_person_wins_over_the_bot_of_the_same_account()
    {
        var presence = new Presence();
        var bots = new BotPresence(Map, presence);
        var shared = Guid.NewGuid();
        var botOnly = Guid.NewGuid();
        bots.Record(new BotActivity(shared, "Chung", null, null, "Đang làm", true, "TEST-1"), T0);
        bots.Record(new BotActivity(botOnly, "Bot", null, null, "Đang nghỉ", false), T0);
        presence.Add(new Player { UserId = shared.ToString(), Name = "Người", ConnectionId = "c", Context = null!, X = (float)Map.Spawn.X, Z = (float)Map.Spawn.Z });

        var items = OfficeRoster.Build(presence, bots, Map, T0);
        Assert.Equal(2, items.Count);
        var person = items.Single(x => x.UserId == shared);
        Assert.Equal((false, OfficeStatus.Person), (person.Bot, person.Status));
        Assert.Equal(OfficeStatus.Idle, items.Single(x => x.UserId == botOnly).Status);
        Assert.Equal(shared, Assert.Single(OfficeRoster.Build(presence, bots, Map, T0 + BotPresence.Timeout + TimeSpan.FromSeconds(1))).UserId);
    }

    [Fact]
    public void Presence_endpoint_has_its_own_key()
    {
        var s = new ChatSettings { InternalKey = new('s', 40), McpToRealtimeKey = new('m', 40), ApiToRealtimeKey = new('a', 40) };
        Assert.Equal(s.ApiToRealtimeKey, InternalRouteGuard.KeyFor(OfficePresenceRoute.Path, s));
        Assert.Equal(s.McpToRealtimeKey, InternalRouteGuard.KeyFor(BotActivityRoute.Path, s));
        s.ApiToRealtimeKey = null;
        Assert.Equal(s.InternalKey, InternalRouteGuard.KeyFor(OfficePresenceRoute.Path, s));
    }
}
