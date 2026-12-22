namespace OfficeHub.BuildingBlocks.Http;

// EF.Functions.ILike (Postgres): ký tự thoát mặc định là \ → phải thoát \ % _ trong từ khoá người dùng nhập
public static class Like
{
    public static string Escape(string term) => term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    public static string Contains(string term) => $"%{Escape(term.Trim())}%";
}
