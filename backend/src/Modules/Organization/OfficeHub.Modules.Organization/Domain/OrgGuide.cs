namespace OfficeHub.Modules.Organization.Domain;

public static class OrgGuide
{
    public const int DescriptionMax = 2_000;
    public const int GuideMax = 40_000;

    public const string DepartmentTemplate = """
        ## Trách nhiệm chính
        - 

        ## Quy trình / cách làm việc
        - 

        ## Đầu mối liên hệ
        - Việc … → liên hệ …

        ## Quy định riêng của phòng
        - 
        """;

    public const string PositionTemplate = """
        ## Trách nhiệm
        - 

        ## Quyền hạn
        - 

        ## Kết quả kỳ vọng (KPI)
        - 

        ## Kỹ năng cần có
        - 
        """;

    public static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Replace("\r\n", "\n").Trim();

    public static List<T> Chain<T>(IReadOnlyDictionary<Guid, T> byId, Guid? start, Func<T, Guid?> parentOf)
    {
        var chain = new List<T>();
        var seen = new HashSet<Guid>();
        for (var id = start; id is { } cur && seen.Add(cur) && byId.TryGetValue(cur, out var d); id = parentOf(d))
            chain.Add(d);
        return chain;
    }
}
