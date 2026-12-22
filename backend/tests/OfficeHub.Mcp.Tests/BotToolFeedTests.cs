using System.Text.Json;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.Mcp.Infrastructure;

namespace OfficeHub.Mcp.Tests;

public class BotToolFeedTests
{
    private sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static readonly DateTimeOffset T0 = new(2026, 11, 14, 3, 0, 0, TimeSpan.Zero);
    private static readonly Guid Bot = Guid.NewGuid();

    [Fact]
    public void First_call_opens_session_then_only_tool_events()
    {
        var feed = new BotToolFeed(new FakeTimeProvider(T0));

        var first = feed.OnToolCall(Bot, "get_task", "Chi tiết việc", "TEST-5 · Sửa lỗi", "TEST-5", ok: true);
        Assert.NotNull(first);
        Assert.Equal(2, first.Count);
        Assert.Equal(BotActivityFeedRoute.SessionStart, first[0].Kind);
        Assert.Equal("TEST-5 · Sửa lỗi", first[0].Task);
        Assert.Equal("tool", first[1].Kind);
        Assert.Equal("Chi tiết việc", first[1].Title);
        Assert.Equal("get_task TEST-5", first[1].Text);
        Assert.True(first[1].Ok);
        Assert.Null(first[1].Path);
        Assert.Null(first[1].Diff);
        Assert.Null(first[1].Output);

        var second = feed.OnToolCall(Bot, "list_my_tasks", "Việc của tôi", "TEST-5 · Sửa lỗi", null, ok: false);
        Assert.NotNull(second);
        var ev = Assert.Single(second);
        Assert.Equal("tool", ev.Kind);
        Assert.Equal("list_my_tasks", ev.Text);
        Assert.False(ev.Ok);
        Assert.NotEqual(first[1].Id, ev.Id);
    }

    [Fact]
    public void Runner_active_suppresses_and_drops_open_session()
    {
        var clock = new FakeTimeProvider(T0);
        var feed = new BotToolFeed(clock);
        Assert.NotNull(feed.OnToolCall(Bot, "get_task", "Chi tiết việc", null, null, ok: true));

        feed.RunnerSeen(Bot);
        Assert.Null(feed.OnToolCall(Bot, "get_task", "Chi tiết việc", null, null, ok: true));
        clock.Now = T0.AddMinutes(BotWork.TaskWindowMinutes + 1);
        Assert.Empty(feed.Sweep());

        clock.Now = T0.AddMinutes(BotActivityRoute.OnlineMinutes + BotWork.TaskWindowMinutes + 2);
        var events = feed.OnToolCall(Bot, "get_task", "Chi tiết việc", null, null, ok: true);
        Assert.NotNull(events);
        Assert.Equal(BotActivityFeedRoute.SessionStart, events[0].Kind);
    }

    [Fact]
    public void Sweep_ends_idle_session_after_task_window()
    {
        var clock = new FakeTimeProvider(T0);
        var feed = new BotToolFeed(clock);
        feed.OnToolCall(Bot, "get_task", "Chi tiết việc", "TEST-5 · Sửa lỗi", "TEST-5", ok: true);

        clock.Now = T0.AddMinutes(BotWork.TaskWindowMinutes - 1);
        Assert.Empty(feed.Sweep());
        feed.OnToolCall(Bot, "list_my_tasks", "Việc của tôi", null, null, ok: true);

        clock.Now = clock.Now.AddMinutes(BotWork.TaskWindowMinutes);
        var ended = Assert.Single(feed.Sweep());
        Assert.Equal(Bot, ended.UserId);
        Assert.Equal(BotActivityFeedRoute.SessionEnd, ended.Event.Kind);
        Assert.Equal("TEST-5 · Sửa lỗi", ended.Event.Task);
        Assert.Empty(feed.Sweep());

        var events = feed.OnToolCall(Bot, "get_task", "Chi tiết việc", null, null, ok: true);
        Assert.NotNull(events);
        Assert.Equal(BotActivityFeedRoute.SessionStart, events[0].Kind);
    }

    [Fact]
    public void Events_pass_gate_validation()
    {
        var feed = new BotToolFeed(new FakeTimeProvider(T0));
        var events = feed.OnToolCall(Bot, "get_task", "Chi tiết việc", "TEST-5 · Sửa lỗi", "TEST-5", ok: true)!;
        Assert.Null(BotActivityGate.Validate(events));
        Assert.All(events, e => Assert.True(e.Id.Length <= BotActivityFeedRoute.MaxId));
    }

    private static Dictionary<string, JsonElement> Args(string key, string value) =>
        new() { [key] = JsonDocument.Parse(JsonSerializer.Serialize(value)).RootElement };

    [Fact]
    public void Task_code_comes_only_from_task_argument()
    {
        Assert.Equal("TEST-5", BotPresenceReporter.TaskCodeOf("get_task", Args("task", " test-5 "), null));
        var id = Guid.NewGuid().ToString();
        Assert.Equal("TEST-5", BotPresenceReporter.TaskCodeOf("get_task", Args("task", id), "TEST-5 · Sửa lỗi"));
        Assert.Null(BotPresenceReporter.TaskCodeOf("get_task", Args("task", id), "Việc"));
        Assert.Null(BotPresenceReporter.TaskCodeOf("get_task", Args("task", id), null));
        Assert.Null(BotPresenceReporter.TaskCodeOf("get_project", Args("project", "TEST"), null));
        Assert.Null(BotPresenceReporter.TaskCodeOf("list_my_tasks", null, "TEST-5 · Sửa lỗi"));
    }
}
