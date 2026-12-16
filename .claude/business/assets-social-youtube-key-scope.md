# YouTube: quyền hạn của khoá API (TEST-299)

Nút **Kiểm tra** ở Hệ thống → Cấu hình → YouTube ([assets-social-youtube.md](assets-social-youtube.md)) báo thêm khối "Quyền hạn của khoá":
khoá có gọi được API Google khác ngoài YouTube không. Lộ khoá có quyền rộng thì thiệt hại rộng hơn (có thể phát sinh phí).

## Giới hạn

- Cấu hình giới hạn của khoá (API restrictions, IP / referrer) chỉ đọc được qua API Keys API (`keys.lookupKey` + `keys.get`), cần OAuth /
  service account có quyền IAM. API key không tự đọc được quyền của nó → **dò bằng cách gọi thử**. Giao diện ghi rõ "Chỉ thử các API trong
  danh sách này", không phải danh sách đầy đủ.
- Không làm: OAuth / service account, tự sửa giới hạn khoá, quét định kỳ, dò cho nhóm cấu hình khác.

## Luồng

- Cùng nút Kiểm tra, trên khoá đang có hiệu lực (web trước, rồi `.env`). Bước `channels.list` không đạt (khoá sai, hết quota, mạng…) → **không dò
  tiếp**, `keyScope = null`. Không tự chạy khi mở trang, không lưu DB. FE: lưu khoá mới / "Dùng lại .env" → xoá kết quả cũ.
- `YouTubeApi.CheckAsync` → `YouTubeKeyScopeProbe` (Assets/Infrastructure): gọi **song song** danh sách cố định trong
  `YouTubeKeyScopeRules.Probes` (Domain), timeout 6 giây mỗi lời gọi; một API lỗi không làm hỏng kết quả chung.
- Settings chỉ dùng `IYouTubeKeyCheck` (Assets.Contracts) → `YouTubeKeyCheckResult(Ok, Message, Scope)`; `SettingsTestResult.KeyScope` (nhóm khác luôn null).

## Danh sách API dò (chỉ đọc, không tính phí kể cả khi thành công)

| API | Lời gọi | Căn cứ không tính phí |
| --- | --- | --- |
| YouTube Data API v3 | `channels.list` của bước Kiểm tra | Dòng "Gọi được" sẵn, không gọi thêm |
| Gemini API (Generative Language) | `GET generativelanguage…/v1beta/models?pageSize=1` | Liệt kê model, không sinh nội dung (không tính token) |
| Cloud Translation API | `GET translation…/language/translate/v2/languages` | Không gửi ký tự nào; phí tính theo ký tự |
| Places API (New) | `GET places…/v1/places/{id}`, `X-Goog-FieldMask: id` | SKU Place Details Essentials (IDs Only), miễn phí |

Đã bỏ: Custom Search (mỗi truy vấn tính hạn mức trả phí), Geocoding / Maps Static (mỗi lời gọi tính phí).

## Phân loại (`YouTubeKeyScopeRules.Classify`, hàm thuần có test)

Theo `error.details[]` có `@type` `google.rpc.ErrorInfo` → `reason` (`google.api.ErrorReason`), không theo mã HTTP:

- 2xx → **Gọi được** (`Allowed`)
- `API_KEY_SERVICE_BLOCKED` → **Bị chặn bởi giới hạn của khoá** (`KeyBlocked`)
- `SERVICE_DISABLED` → **Project chưa bật API này** (`ServiceDisabled`) — không phải khoá bị giới hạn
- `API_KEY_IP_ADDRESS_BLOCKED` / `API_KEY_HTTP_REFERRER_BLOCKED` / `API_KEY_ANDROID_APP_BLOCKED`, `API_KEY_IOS_APP_BLOCKED` → bị chặn theo IP / website / ứng dụng
- còn lại (mạng, quá giờ, 5xx, body không phải JSON, hết quota, `API_KEY_INVALID`, reason lạ) → **Không xác định được** (`Unknown`)

Đã thấy trên phản hồi thật (khoá giả, 2026-12-16): `API_KEY_INVALID` ở cả 3 host, đúng dạng ErrorInfo. Các reason khác theo tài liệu Google.

## Nhận xét (`YouTubeKeyScopeRules.Assess`)

- Có API ngoài YouTube gọi được → `warning`, nêu tên API, khuyên đặt API restrictions chỉ còn YouTube Data API v3.
- Mọi API khác `KeyBlocked` → `ok` "Không phát hiện quyền thừa trong các API đã thử".
- Còn lại (có API chưa bật / không xác định) → `info` "chưa kết luận được", ghi chú từng API.
- Luôn ghi: giới hạn IP / website **không xác định được từ đây** + link Google Cloud Console → Credentials.

## Bảo mật

- Chỉ Admin (như nút Kiểm tra). Khoá chỉ gửi qua header `X-Goog-Api-Key` tới host Google cố định trong code; không nằm trong URL, phản hồi, log,
  không trả nguyên văn lỗi Google. `YouTube__ProbeUrl` (chỉ test) trỏ lời gọi dò sang máy chủ giả: `{ProbeUrl}/{mã API}/{đường dẫn}`.
- e2e: `youtube-e2e.ts` (máy chủ Google giả `/probe/*`) — [e2e/business-3.md](../architecture/e2e/business-3.md).
