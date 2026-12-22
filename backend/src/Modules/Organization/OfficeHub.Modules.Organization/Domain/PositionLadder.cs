namespace OfficeHub.Modules.Organization.Domain;

public static class PositionLadder
{
    public sealed record Rank(string Name, int Level);

    public const int MaxLevel = 99;
    public const int StaffLevel = 7;
    public const int SpecialistLevel = 6;

    public static bool CanSelfPublish(int level) => level is >= 1 and <= SpecialistLevel;

    public static readonly Rank[] Defaults =
    [
        new("Giám đốc", 1), new("Phó giám đốc", 2), new("Trưởng phòng", 3), new("Phó phòng", 4),
        new("Trưởng nhóm", 5), new("Chuyên viên", 6), new("Nhân viên", StaffLevel), new("Thực tập sinh", 8),
    ];

    public static readonly string[] JobFunctionNames = ["Lễ tân"];

    public static int? LevelOf(string name) =>
        Defaults.FirstOrDefault(r => EmployeeImportSheet.Normalize(r.Name) == EmployeeImportSheet.Normalize(name))?.Level;

    public static string? AsJobTitle(string name) =>
        JobFunctionNames.FirstOrDefault(j => EmployeeImportSheet.Normalize(j) == EmployeeImportSheet.Normalize(name));

    public enum Action { SetLevel, ToJobTitle }

    public static (Action Action, int Level, string? JobTitle) Plan(string name) =>
        LevelOf(name) is { } l ? (Action.SetLevel, l, null)
        : AsJobTitle(name) is { } j ? (Action.ToJobTitle, StaffLevel, j)
        : (Action.SetLevel, StaffLevel, null);
}
