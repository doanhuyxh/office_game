using Livekit.Server.Sdk.Dotnet;
using Microsoft.Extensions.Options;
using OfficeHub.Realtime.Simulation;

namespace OfficeHub.Realtime.Voice;

public sealed class VoiceGuard(Presence presence, OfficeMap map, IOptions<LiveKitSettings> options, TimeProvider clock, ILogger<VoiceGuard> log) : BackgroundService
{
    public static readonly TimeSpan Grace = TimeSpan.FromSeconds(3);
    private readonly RoomServiceClient? _rooms = options.Value.Enabled
        ? new RoomServiceClient(options.Value.ApiHttpUrl, options.Value.ApiKey!, options.Value.ApiSecret!)
        : null;

    public void Kick(string room, string identity)
    {
        if (_rooms is null) return;
        _ = Task.Run(async () =>
        {
            try
            {
                await _rooms.RemoveParticipant(new RoomParticipantIdentity { Room = room, Identity = identity });
                log.LogInformation("Đẩy {User} khỏi voice {Room}", identity, room);
            }
            catch (Exception ex)
            {
                log.LogDebug(ex, "Không đẩy được {User} khỏi voice {Room}", identity, room);
            }
        });
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (_rooms is null) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            var now = clock.GetUtcNow();
            foreach (var p in presence.All)
            {
                string? kick = null;
                lock (p)
                {
                    if (p.VoiceRoom is null) continue;
                    if (map.VoiceAt(p.X, p.Z).LiveKitRoom == p.VoiceRoom) { p.VoiceMismatchSince = null; continue; }
                    p.VoiceMismatchSince ??= now;
                    if (now - p.VoiceMismatchSince < Grace) continue;
                    kick = p.VoiceRoom;
                    p.VoiceRoom = null;
                    p.VoiceMismatchSince = null;
                }
                Kick(kick, p.UserId);
            }
        }
    }
}
