# Kinh doanh — webhook nhận khách hàng

> Phần của [sales.md](sales.md). Code: `backend/src/Modules/Sales/OfficeHub.Modules.Sales/Features/InboundWebhookEndpoints.cs`,
> `Domain/InboundWebhooks.cs` (`InboundWebhookRules`, test `InboundWebhookRulesTests`); FE `features/sales/components/webhooks-page`,
> `webhook-form-dialog`, `webhook-secret-dialog`, `webhook-calls-sheet`, `utils/webhook.ts`.

Nhân viên tự tạo **kết nối webhook** để hệ thống ngoài (form website, Zapier, Make, CRM khác…) đẩy khách vào danh sách Khách hàng.
Chưa làm phần riêng cho Facebook Lead Ads / Google Ads (chữ ký, App Review) và hộp lead tách riêng — vẫn ở TEST-323.

## Kết nối (`sales.inbound_webhooks`)

- Tên (≤ 100), **người phụ trách khách mới** (mặc định người tạo; giao người khác → chỉ chính mình / cấp dưới, hoặc Quản trị tài chính —
  `CustomerEndpoints.CheckOwnerAsync`), nguồn mặc định: **kênh (bắt buộc)**, nền tảng, nguồn (`utm_source`), chiến dịch (lưu chữ thường).
- **Khoá** `whk_` + 43 ký tự base64url; DB giữ SHA-256 + 4 ký tự cuối (`SecretHint`). Chỉ trả **một lần** khi tạo / cấp lại; cấp lại → khoá cũ ngừng ngay.
- Bộ đếm: khách mới, trùng, lỗi; lần gọi cuối. Tạm dừng (`isActive = false`) → gọi nhận 409. Xoá → xoá nhật ký, khách đã nhận giữ nguyên.
- Thấy: người tạo + người thấy được khách của người phụ trách (`SalesViewer.CanSee`). Sửa / cấp khoá / xoá: người tạo + `CanEdit` người phụ trách.
  Tạo cần hồ sơ nhân viên; tối đa **20 kết nối / người tạo**. Token AI không tạo / sửa (không nằm trong allowlist, BE chặn thêm `IsAccessToken`).

## Nhận dữ liệu — `POST /api/sales/public/webhooks/{id}`

- `AllowAnonymous`, khoá trong header **`X-Webhook-Key`** (không dùng `Authorization` — sẽ đi vào bộ xác thực token AI). So hash thời gian cố định.
- Body JSON camelCase ≤ 32 KB, **60 request / phút / (IP + đường dẫn)**, không CORS (gọi từ máy chủ; gọi thẳng từ trình duyệt bị CSRF guard chặn + lộ khoá).
- Trường: `name` (trống → email / SĐT), `phone` / `email` (**cần ít nhất một**), `externalId` (≤ 200), `kind` (mặc định `Individual`),
  `taxCode`, `address`, `note`, `attribution` (như form — [sales-attribution.md](sales-attribution.md)). Ô nguồn trống lấy mặc định của kết nối;
  `capturedBy = webhook`. Trường lạ ở cấp gốc (giá trị đơn, ≤ 30) nối vào ghi chú dạng `khoá: giá trị` (ghi chú ≤ 2000).
- Kiểm hợp lệ đúng như form tạo khách (`CustomerEndpoints.Validate`, MST trùng, `AttributionRules.Validate`).

| Kết quả | HTTP | Xử lý |
| --- | --- | --- |
| `created` | 201 | Tạo khách (người phụ trách của kết nối, `source = "Webhook: <tên>"`) + lượt đến đầu; báo người phụ trách `customer_inbound` |
| `duplicate` | 200 | SĐT / email trùng ([sales-duplicates.md](sales-duplicates.md)) → ghi lượt quay lại vào khách trùng đầu tiên (gộp 24 giờ), báo người phụ trách khách đó `customer_returned` |
| `replayed` | 200 | Cùng `externalId` đã `created` / `duplicate` qua kết nối này → bỏ qua |
| Dữ liệu sai | 400 | ProblemDetails / ValidationProblem (key như form) |
| Sai khoá | 401 | Không lưu body |
| Body > 32 KB | 413 | Kiểm `Content-Length` trước khi đọc, body chunked bắt khi đọc; ghi nhật ký `Invalid` |
| Không có kết nối | 404 | Không ghi nhật ký |
| Tạm dừng / người phụ trách đã nghỉ | 409 | |

Phản hồi thành công `{ status, reference }` (`reference` = id dòng nhật ký).

## Nhật ký (`sales.inbound_webhook_calls`)

Mỗi lần gọi (trừ 404): thời điểm, kết quả, mã HTTP, khách, `externalId`, IP, thông điệp lỗi, body (cắt 4000 ký tự). Giữ **30 ngày** (dọn khi có lần gọi mới
của kết nối). `GET /webhooks/{id}/calls` trả 50 dòng mới nhất; mã khách chỉ hiện khi người xem thấy khách đó.

## API quản lý (`/api/sales`, đăng nhập, chỉ web)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `/webhooks` | Kết nối tôi thấy, kèm `canEdit`, `secretHint`, bộ đếm |
| POST | `/webhooks` | `{ name, channel, ownerEmployeeId?, platform?, source?, campaign? }` → `{ webhook, secret }` |
| PUT | `/webhooks/{id}` | Như POST + `isActive` → kết nối |
| POST | `/webhooks/{id}/secret` | Cấp khoá mới → `{ webhook, secret }` |
| DELETE | `/webhooks/{id}` | 204 |
| GET | `/webhooks/{id}/calls` | 50 lần gọi gần nhất |

## Giao diện

`/sales/webhooks` "Webhook khách hàng" — menu **Chung** ngay dưới "Công cụ AI (MCP)", mọi nhân viên (không PAGE_ROLES). Trang: hướng dẫn
(trường nhận, body mẫu, mã phản hồi), thẻ từng kết nối (URL chép được, khoá `whk_…xxxx`, bộ đếm, Nhật ký / Sửa / Cấp khoá mới / Xoá),
hộp "Thông tin kết nối" (URL + khoá + lệnh curl gửi thử) sau khi tạo / cấp lại. Trang Khách hàng có nút **Webhook** cạnh "Thêm khách".
Danh mục kỹ thuật mọi endpoint nhận dữ liệu (admin) vẫn ở `/webhooks` — [webhooks.md](webhooks.md).
