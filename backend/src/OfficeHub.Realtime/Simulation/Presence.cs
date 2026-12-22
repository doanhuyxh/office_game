using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace OfficeHub.Realtime.Simulation;

public sealed class Player
{
    public required string UserId { get; init; }
    public required string Name { get; set; }
    public required string ConnectionId { get; init; }
    public required HubCallerContext Context { get; init; }
    public string? AuthCookie { get; init; }
    public float X, Z, R;
    public byte Anim;
    public string? Look;
    public DateTimeOffset LastLookAt;
    public bool Dirty = true;
    public long LastMoveTicks;
    public DateTimeOffset LastActiveAt;
    public DateTimeOffset LastChatAt;
    public DateTimeOffset LastScreenAt;
    public string? VoiceRoom;
    public DateTimeOffset? VoiceMismatchSince;
    public readonly HashSet<string> JoinedRooms = [];
}

public sealed class Presence
{
    private readonly ConcurrentDictionary<string, Player> _byUser = new();

    public IEnumerable<Player> All => _byUser.Values;
    public int Count => _byUser.Count;

    public Player? Add(Player p)
    {
        Player? old = null;
        _byUser.AddOrUpdate(p.UserId, p, (_, existing) => { old = existing; return p; });
        return old;
    }

    public bool TryGet(string userId, out Player p) => _byUser.TryGetValue(userId, out p!);

    public bool Remove(string userId, string connectionId) =>
        _byUser.TryGetValue(userId, out var p) && p.ConnectionId == connectionId && _byUser.TryRemove(new(userId, p));
}
