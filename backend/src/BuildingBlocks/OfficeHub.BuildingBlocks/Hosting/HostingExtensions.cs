using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Email;
using OfficeHub.BuildingBlocks.Health;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Office;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.BuildingBlocks.Storage;
using Serilog;

namespace OfficeHub.BuildingBlocks.Hosting;

public static class HostingExtensions
{
    public static readonly string[] TrustedProxyNetworks = ["127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"];

    public static WebApplicationBuilder AddOfficeHubDefaults(this WebApplicationBuilder builder, string serviceName)
    {
        var cfg = builder.Configuration;

        builder.Host.UseSerilog((ctx, log) =>
        {
            log.ReadFrom.Configuration(ctx.Configuration)
               .Enrich.FromLogContext()
               .Enrich.WithProperty("service", serviceName)
               .WriteTo.Console();
            var seqUrl = ctx.Configuration["Seq:Url"];
            if (!string.IsNullOrWhiteSpace(seqUrl))
                log.WriteTo.Seq(seqUrl, apiKey: ctx.Configuration["Seq:ApiKey"]);
        });

        if (!string.IsNullOrWhiteSpace(cfg["Sentry:Dsn"]))
            builder.WebHost.UseSentry(o => o.Environment = builder.Environment.EnvironmentName);

        builder.Services.AddValidatedOptions<AppSettings>(cfg, AppSettings.Section);
        builder.Services.AddValidatedOptions<OfficeSettings>(cfg, OfficeSettings.Section);
        builder.Services.AddValidatedOptions<DataProtectionSettings>(cfg, DataProtectionSettings.Section);

        var keysPath = EnvLoader.ResolvePath(cfg["DataProtection:KeysPath"] ?? ".keys", builder.Environment.ContentRootPath);
        builder.Services.AddDataProtection()
            .SetApplicationName("OfficeHub")
            .PersistKeysToFileSystem(new DirectoryInfo(keysPath));

        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<JobMonitor>();
        builder.Services.AddSingleton<RuntimeConfig>();
        builder.Services.AddSingleton<OfficeNetwork>();
        builder.Services.Configure<Microsoft.AspNetCore.Routing.RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
        builder.Services.Configure<ExceptionHandlerOptions>(o =>
            o.StatusCodeSelector = ex => ex is Microsoft.AspNetCore.Http.BadHttpRequestException bad ? bad.StatusCode : 500);
        builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
        {
            if (ctx.Exception is not Microsoft.AspNetCore.Http.BadHttpRequestException bad) return;
            ctx.ProblemDetails.Status = bad.StatusCode;
            ctx.ProblemDetails.Title = "Dữ liệu gửi lên không hợp lệ";
            ctx.ProblemDetails.Detail = bad.InnerException is System.Text.Json.JsonException { Message: Instants.MissingZoneMessage }
                ? Instants.MissingZoneMessage
                : "Dữ liệu gửi lên không đúng định dạng";
        });
        builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new UtcInstantJsonConverter()));
        builder.Services.AddHealthChecks().AddCheck<PostgresCheck>("postgres", tags: ["ready"]);
        builder.Services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
            o.KnownIPNetworks.Clear();
            o.KnownProxies.Clear();
            foreach (var net in TrustedProxyNetworks) o.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(net));
        });
        if (!builder.Environment.IsDevelopment())
            builder.Services.PostConfigureAll<Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationOptions>(o =>
                o.Cookie.SecurePolicy = Microsoft.AspNetCore.Http.CookieSecurePolicy.Always);
        return builder;
    }

    public static IServiceCollection AddOfficeHubFileStorage(this IServiceCollection services, Microsoft.Extensions.Configuration.IConfiguration cfg)
    {
        services.AddValidatedOptions<S3Settings>(cfg, S3Settings.Section);
        services.AddSingleton<S3ClientProvider>();
        services.AddSingleton<IFileStorage, S3FileStorage>();
        services.AddHealthChecks().AddCheck<S3Check>("s3", tags: ["ready"]);
        return services;
    }

    public static IServiceCollection AddOfficeHubEmail(this IServiceCollection services, Microsoft.Extensions.Configuration.IConfiguration cfg)
    {
        services.AddValidatedOptions<SmtpSettings>(cfg, SmtpSettings.Section);
        services.AddSingleton<IEmailSender, SmtpEmailSender>();
        services.AddHealthChecks().AddCheck<SmtpCheck>("smtp", tags: ["ready"]);
        return services;
    }

    public static WebApplication UseOfficeHubDefaults(this WebApplication app)
    {
        app.UseForwardedHeaders();
        app.UseExceptionHandler();
        app.UseStatusCodePages();
        var diag = DiagnosticsSettings.From(app.Configuration);
        app.UseDbQueryStats(diag, app.Environment);
        app.UseSerilogRequestLogging(o =>
        {
            o.EnrichDiagnosticContext = DbQueryStatsExtensions.EnrichDbQueryStats;
            if (diag.DbQueryStats) o.MessageTemplate = "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000} ms · {DbQueries} db / {DbMs} ms";
            o.GetLevel = (ctx, _, ex) =>
                IsTemporaryUnavailable(ctx, ex) ? Serilog.Events.LogEventLevel.Warning
                : ex is not null || ctx.Response.StatusCode > 499 ? Serilog.Events.LogEventLevel.Error
                : ctx.Request.Path.StartsWithSegments(Office.AgentMeetingLiveRoute.Path) ? Serilog.Events.LogEventLevel.Verbose
                : diag.DbQueryWarnAt > 0 && ctx.GetDbQueryStats()?.Count >= diag.DbQueryWarnAt ? Serilog.Events.LogEventLevel.Warning
                : Serilog.Events.LogEventLevel.Information;
        });
        app.MapOfficeHubHealth();
        return app;
    }

    public static bool IsTemporaryUnavailable(HttpContext ctx, Exception? ex) =>
        ex is null && ctx.Response.StatusCode == StatusCodes.Status503ServiceUnavailable && ctx.Response.Headers.ContainsKey(HeaderNames.RetryAfter);
}
