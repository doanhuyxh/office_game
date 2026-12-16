using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Assets.Contracts;

/// <summary>
/// Nút "Kiểm tra" của nhóm cấu hình YouTube (TEST-298, trang Hệ thống → Cấu hình): gọi thử YouTube Data API MỘT lần bằng khoá đang có hiệu lực
/// (DB trước, rồi .env) — <c>channels.list</c> (1 đơn vị quota), không dùng <c>search.list</c>. Đạt → TEST-299 dò tiếp quyền hạn của khoá
/// (<see cref="YouTubeKeyCheckResult.Scope"/>). Không bao giờ ném lỗi; thông điệp không chứa khoá. Module Assets cài đặt, module Settings gọi.
/// </summary>
public interface IYouTubeKeyCheck
{
    Task<YouTubeKeyCheckResult> CheckAsync(CancellationToken ct = default);
}

/// <param name="Scope">Kết quả dò quyền hạn của khoá; null = bước kiểm tra YouTube không đạt (không dò tiếp).</param>
public sealed record YouTubeKeyCheckResult(bool Ok, string Message, YouTubeKeyScope? Scope = null);

/// <summary>Trạng thái một API sau khi gọi thử bằng khoá (theo <c>error.details[].reason</c> của Google).</summary>
[JsonConverter(typeof(JsonStringEnumConverter<YouTubeKeyProbeStatus>))]
public enum YouTubeKeyProbeStatus { Allowed, KeyBlocked, ServiceDisabled, IpBlocked, RefererBlocked, AppBlocked, Unknown }

/// <param name="Api">Mã API trong danh sách dò (vd <c>youtube</c>, <c>gemini</c>).</param>
/// <param name="Call">Lời gọi dùng để thử (chỉ đọc, không tính phí).</param>
/// <param name="Label">Trạng thái bằng chữ (tiếng Việt).</param>
public sealed record YouTubeKeyApiProbe(string Api, string Name, string Call, YouTubeKeyProbeStatus Status, string Label, string? Note);

/// <summary>Kết quả dò quyền hạn của khoá (TEST-299) — chỉ là kết quả gọi thử các API trong danh sách, không phải cấu hình đầy đủ của khoá.</summary>
/// <param name="Verdict"><c>warning</c> = gọi được API ngoài YouTube; <c>ok</c> = mọi API khác bị khoá chặn; <c>info</c> = chưa kết luận được.</param>
/// <param name="Notes">Ghi chú thêm (API chưa bật, không xác định được, giới hạn IP / website).</param>
/// <param name="ConsoleUrl">Google Cloud Console → Credentials để tự xem giới hạn của khoá.</param>
public sealed record YouTubeKeyScope(IReadOnlyList<YouTubeKeyApiProbe> Apis, string Verdict, string Summary, IReadOnlyList<string> Notes, string ConsoleUrl);
