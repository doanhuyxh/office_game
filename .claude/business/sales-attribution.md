# Kinh doanh — nguồn khách hàng (attribution)

> Phần của [sales.md](sales.md) — TEST-321. Code: `backend/src/Modules/Sales/OfficeHub.Modules.Sales/Domain/Attribution.cs` (`AttributionRules`, test `AttributionRulesTests`), `Features/CustomerEndpoints.cs`; FE `features/sales/components/attribution-fields`, `attribution-summary`.

Mỗi khách có **một bản ghi JSON nguồn lần đầu** (first-touch) ở cột jsonb `sales.customers.Attribution` — khách đến từ kênh nào, nền tảng nào, chiến dịch nào. Nhân viên nhập tay → `capturedBy = manual`; khách nhận qua webhook ([sales-webhooks.md](sales-webhooks.md)) → `capturedBy = webhook`. Chưa có kết nối riêng Facebook Lead Ads / Google Ads. Mở rộng sau (hộp lead, kết nối, báo cáo chi phí): TEST-323; nhiều lần đến của cùng một khách: TEST-322.

## Bản ghi (`CustomerAttribution`)

| Trường | Ghi chú |
| --- | --- |
| `v` | Phiên bản cấu trúc (hiện 1) — đổi cấu trúc vẫn đọc được bản cũ |
| `channel` | Enum `AcquisitionChannel`: `Organic` Website tự nhiên · `PaidAds` Quảng cáo trả phí · `Social` Mạng xã hội · `Referral` Giới thiệu · `Event` Sự kiện / hội chợ · `Outbound` Chủ động tìm · `Other` Khác |
| `platform` | `facebook` / `google` / `tiktok` / `zalo` / `youtube` / `linkedin` / `website` / `other` (`AttributionRules.Platforms`) |
| `source` · `medium` · `campaign` · `term` · `content` | Tương ứng `utm_*`, lưu **chữ thường**, gộp khoảng trắng thừa |
| `campaignId` · `adGroup` · `ad` | Mã chiến dịch (`utm_id`), nhóm quảng cáo, quảng cáo |
| `landingUrl` · `referrerUrl` | Chỉ `http(s)` tuyệt đối, ≤ 1000 ký tự |
| `referredBy` | Người giới thiệu (kênh Giới thiệu) |
| `clickIds` | `{ gclid, fbclid, ttclid }` — giữ nguyên hoa thường |
| `capturedAt` · `capturedBy` | Thời điểm ghi nhận **lần đầu** (sửa nguồn không đổi) · `manual` |
| `extra` | Khoá tự do để mở rộng, ≤ 20 khoá (khoá ≤ 50, giá trị ≤ 500 ký tự) |

JSON camelCase, bỏ trường null. Cả bản ghi ≤ 8 KB.

## Quy tắc

- **Tạo khách bắt buộc `channel`** (thiếu → 400 `attribution.channel`). Khách tạo trước TEST-321 để trống; sửa khách **không gửi** `attribution` → giữ nguyên, gửi → thay (giữ `capturedAt`).
- **Dán link landing → tự tách** `utm_source` / `utm_medium` / `utm_campaign` / `utm_term` / `utm_content` / `utm_id` / `gclid` / `fbclid` / `ttclid` vào ô còn trống (ô đã gõ thắng link) — ở BE (`AttributionRules.Build`).
- Lỗi theo field `attribution.<trường>`; quá 8 KB → `attribution`.
- Lưu **chuỗi** jsonb (không map owned / complex type của EF) để `[Audited]` của `Customer` ghi được cũ / mới — "Lịch sử thay đổi" thấy mọi lần sửa nguồn.
- Lọc danh sách: `channel` / `platform` / `campaign` → `EF.Functions.JsonContains` (`@>`), index GIN `ix_customers_attribution`; `campaign` khớp chính xác sau khi hạ chữ thường.
- Quyền như khách hàng (`SalesAccess`). Trường `Source` cũ giữ, nhãn đổi thành "Chi tiết nguồn".
- MCP: `search_customers` / `get_customer` trả `attribution`; `search_customers` có thêm `channel`, `platform`, `campaign`.

## UI

Form khách: mục **Nguồn khách** (kênh — bắt buộc với khách mới, nền tảng, nguồn, chiến dịch, link landing; người giới thiệu khi kênh Giới thiệu; "Nâng cao": phương tiện, từ khoá, nội dung, mã chiến dịch, nhóm QC, QC, mã nhấp, referrer). Sheet khách: mục "Nguồn khách". Danh sách: lọc kênh / nền tảng / chiến dịch, dòng phụ hiện kênh / chiến dịch.
