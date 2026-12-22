namespace OfficeHub.BuildingBlocks.Configuration;

public static class EnvLoader
{
    public static string? RootDirectory { get; private set; }

    public static void Load() => Load(Directory.GetCurrentDirectory());

    public static string? Load(string startDirectory)
    {
        var found = Find(startDirectory);
        if (found is null) return null;
        DotNetEnv.Env.NoClobber().Load(found);
        RootDirectory = Path.GetDirectoryName(found);
        return found;
    }

    public static string? Find(string startDirectory)
    {
        var dir = new DirectoryInfo(startDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, ".env");
            if (File.Exists(candidate)) return candidate;
            if (Directory.Exists(Path.Combine(dir.FullName, ".git")) || File.Exists(Path.Combine(dir.FullName, ".git"))) return null;
            dir = dir.Parent;
        }
        return null;
    }

    public static string ResolvePath(string path, string fallbackRoot) =>
        Path.IsPathRooted(path) ? path : Path.GetFullPath(Path.Combine(RootDirectory ?? fallbackRoot, path));
}
