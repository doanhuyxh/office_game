using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Realtime.Auth;
using OfficeHub.Realtime.Chat;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Hosting;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Realtime.Hubs;
using OfficeHub.Realtime.Simulation;
using OfficeHub.Realtime.Voice;

EnvLoader.Load();
var builder = WebApplication.CreateBuilder(args);
builder.AddOfficeHubDefaults("officehub-realtime");

builder.Services.AddAuthentication(AuthCookie.Scheme).AddCookie(AuthCookie.Scheme, AuthCookie.Configure);
builder.Services.AddAuthorization();

builder.Services.AddOptions<RealtimeSettings>().Bind(builder.Configuration.GetSection(RealtimeSettings.Section));
var apiBase = builder.Configuration.GetSection(RealtimeSettings.Section).Get<RealtimeSettings>()?.ApiBaseUrl ?? new RealtimeSettings().ApiBaseUrl;
builder.Services.AddHttpClient(SessionValidator.HttpClientName, c => { c.BaseAddress = new Uri(apiBase); c.Timeout = TimeSpan.FromSeconds(5); })
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false });
builder.Services.AddSingleton<SessionValidator>();
builder.Services.AddHttpClient(AgentMeetingWatch.HttpClientName, c => { c.BaseAddress = new Uri(apiBase); c.Timeout = TimeSpan.FromSeconds(5); })
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false }).RemoveAllLoggers();
builder.Services.AddHttpClient(BotWaitingWatch.HttpClientName, c => { c.BaseAddress = new Uri(apiBase); c.Timeout = TimeSpan.FromSeconds(10); })
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false }).RemoveAllLoggers();
builder.Services.AddHostedService<SessionWatch>();

builder.Services.AddOptions<ChatSettings>().Bind(builder.Configuration.GetSection(ChatSettings.Section)).ValidateDataAnnotations().ValidateOnStart();
builder.Services.AddSingleton<ChatConnections>();
builder.Services.AddSingleton<ChatApi>();
builder.Services.AddSingleton<ChatFanout>();
builder.Services.AddHostedService<ChatSessionWatch>();

builder.Services.AddSignalR(o => o.MaximumReceiveMessageSize = 16 * 1024).AddMessagePackProtocol();

var mapPath = EnvLoader.ResolvePath(builder.Configuration["Realtime:MapPath"] ?? "shared/office-map.json", builder.Environment.ContentRootPath);
builder.Services.AddSingleton(OfficeMap.Load(mapPath));
builder.Services.AddSingleton<Presence>();
builder.Services.AddSingleton<BotPresence>();
builder.Services.AddSingleton<BotActivityFeed>();
builder.Services.AddSingleton<BotWatch>();
builder.Services.AddHostedService<BotWatchGuard>();
builder.Services.AddHostedService<BotSweeper>();
builder.Services.AddHostedService<AgentMeetingWatch>();
builder.Services.AddHostedService<BotWaitingWatch>();
builder.Services.AddSingleton<OfficeHub.Realtime.Screens.RoomScreens>();
builder.Services.AddSingleton<OfficeHub.Realtime.Screens.BotScreens>();
builder.Services.AddHostedService<OfficeLoop>();
builder.Services.AddOptions<LiveKitSettings>()
    .Bind(builder.Configuration.GetSection(LiveKitSettings.Section))
    .Validate(s => !s.Enabled || s.ApiSecret!.Length >= 32, "LiveKit__ApiSecret phải dài tối thiểu 32 ký tự (openssl rand -base64 32)")
    .ValidateOnStart();
builder.Services.AddSingleton<VoiceGuard>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<VoiceGuard>());

var app = builder.Build();
app.UseOfficeHubDefaults();
app.UseCsrfGuard();
app.UseInternalRouteGuard();
app.UseAuthentication();
app.UseAuthorization();

app.MapHub<OfficeRoomHub>(OfficeRoomHub.Path);
app.MapHub<ChatHub>(ChatHub.Path);
app.MapVoice();
app.MapBots();
app.MapBotActivityFeed();
app.MapBotScreens();

app.Run();
