using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace OfficeHub.BuildingBlocks.Configuration;

public static class OptionsExtensions
{
    public static OptionsBuilder<T> AddValidatedOptions<T>(this IServiceCollection services, IConfiguration config, string section)
        where T : class =>
        services.AddOptions<T>()
            .Bind(config.GetSection(section))
            .ValidateDataAnnotations()
            .ValidateOnStart();
}
