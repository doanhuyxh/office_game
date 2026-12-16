namespace OfficeHub.Modules.Assets.Contracts;

/// <summary>
/// Nút "Kiểm tra" của nhóm cấu hình YouTube (TEST-298, trang Hệ thống → Cấu hình): gọi thử YouTube Data API MỘT lần bằng khoá đang có hiệu lực
/// (DB trước, rồi .env) — <c>channels.list</c> (1 đơn vị quota), không dùng <c>search.list</c>. Trả (thành công, thông điệp tiếng Việt: khoá sai /
/// chưa bật API / hết quota…). Không bao giờ ném lỗi; thông điệp không chứa khoá. Module Assets cài đặt, module Settings gọi.
/// </summary>
public interface IYouTubeKeyCheck
{
    Task<(bool Ok, string Message)> CheckAsync(CancellationToken ct = default);
}
