# Kinh doanh — chống trùng khách + lượt đến (TEST-322)

Một người / công ty = **một khách**; mỗi lần họ quay lại (điền form, gọi, nhắn lại) = **một lượt đến** (`sales.customer_touches`), không tạo khách mới.
Nguồn lần đầu vẫn ở `customers.Attribution` ([sales-attribution.md](sales-attribution.md)); lượt đến giữ lịch sử mọi nguồn về sau.

## Nhận diện trùng

- Khoá so trùng: **SĐT E.164** ([TEST-320](sales.md)) hoặc **email chữ thường** — so với SĐT / email của khách **và** của người liên hệ của khách,
  gồm cả khách đã ngừng (`isActive = false`). Email người liên hệ lưu chữ thường từ TEST-322 (migration hạ chữ dữ liệu cũ).
- Index thường `ix_customers_phone`, `ix_customers_email`, `ix_contacts_phone`, `ix_contacts_email` (không unique — có khách cố ý tạo trùng, xem dưới).
- Chỉ kiểm khi **tạo** khách (`POST /customers`); sửa khách / thêm người liên hệ không chặn trùng.

## Khi tạo khách bị trùng → 409, không tạo

`ProblemDetails` `title = "duplicate_customer"`, extensions `duplicates: [{ id, code, name }]` + `hidden: bool`.

| Khách trùng | Người tạo thấy | BE làm thêm |
| --- | --- | --- |
| Người tạo **được xem** (của mình / cấp dưới / quyền Xem tài chính) | `detail` "SĐT / email đã có ở khách KH-… (tên)", nút **Ghi lượt quay lại cho KH-…** | — |
| Người khác phụ trách, **không được xem** | Chỉ "Đã có khách trong hệ thống…" — **không lộ** mã / tên / người phụ trách (chủ dự án chốt) | Tự ghi một lượt vào khách đó (nguồn = nguồn vừa nhập, ghi chú "Nhập trùng…") + báo người phụ trách |

- **Vẫn tạo khách mới**: gửi lại với `forceCreate: true` + `forceReason` (bắt buộc, ≤ 500; thiếu → 400 `forceReason`). Khách mới mang
  `possibleDuplicate = true` + `duplicateReason` (nhãn "Có thể trùng" ở danh sách / sheet). Mặc định **ai tạo khách cũng được** (có lý do, có audit) —
  chờ chủ dự án xác nhận trong TEST-322. Gộp khách trùng: xem mục dưới (TEST-324).

## Lượt đến (`customer_touches`)

- Cột: `CustomerId` (FK cascade), `At` (lượt đầu), `LastAt` (lần gộp cuối), `Count`, `Attribution` jsonb (cùng định dạng nguồn khách),
  `CreatedByEmployeeId`, `CreatedByName`, `Note` (≤ 500). Index `(CustomerId, At)`.
- Tạo khách → lượt đầu = nguồn lần đầu (count 1). Migration tạo lượt đầu cho khách cũ đã có `Attribution` (thời điểm = `CreatedAt`).
- `POST /customers/{id}/touches` `{ attribution (bắt buộc channel), note? }` — không thấy khách → 404, không được sửa → 403. Trả `{ id, merged }`.
- **Gộp** (`AttributionRules.SameTouch`, test `AttributionRulesTests`): cùng **kênh + nguồn + chiến dịch** với lượt gần nhất và trong **24 giờ** kể từ
  `LastAt` → `Count++`, `LastAt = now`, không báo lại. Khác nguồn / chiến dịch hoặc quá 24 giờ → lượt mới.
- Chi tiết khách (`GET /customers/{id}`) trả `touches` (50 lượt mới nhất) + `duplicateReason`; danh sách / chi tiết có `possibleDuplicate`.

## Thông báo `customer_returned` (Khách quay lại)

- Gửi **người phụ trách** khi lượt **mới** (không gộp) do người khác ghi, hoặc khi người khác nhập khách mới trùng SĐT / email. Chuông, không email;
  target `sales_customer` (mở sheet khách). Người phụ trách tự ghi → không báo.

## Gộp khách trùng (TEST-324)

- `POST /customers/{id}/merge` `{ targetId, reason? (≤ 500) }` — gộp khách `{id}` vào khách giữ lại. Chỉ **Quản trị tài chính** (gộp chuyển cả hợp đồng / công nợ)
  và phải xem được cả hai khách: không thấy `{id}` → 404, không có quyền → 403, không thấy / khách giữ lại đã gộp / chính nó → 400 `targetId`.
- Trong một giao dịch: chuyển liên hệ (khách giữ lại đã có liên hệ chính → liên hệ chuyển sang bỏ "chính"), chăm sóc, lượt đến, cơ hội, báo giá,
  hợp đồng bán (đợt thu / lần thu / phụ lục đi theo hợp đồng). Người phụ trách từng cơ hội / báo giá / hợp đồng giữ nguyên.
- Khách giữ lại: trường trống (SĐT, email, MST, địa chỉ, chi tiết nguồn) lấy từ khách bị gộp; **nguồn lần đầu** = nguồn của khách đến sớm hơn
  (lượt đến đầu tiên, không có thì ngày tạo). Ghi một dòng chăm sóc "Ghi chú" liệt kê số bản ghi đã chuyển + lý do (`CustomerMergeRules`, test `CustomerMergeRulesTests`).
- Khách bị gộp: `isActive = false`, `MergedIntoId` + `MergedAt` (audit qua `[Audited]`), **chỉ đọc** — sửa khách / thêm liên hệ, chăm sóc, lượt đến,
  cơ hội, báo giá, hợp đồng → 409; chi tiết trả `mergedInto { id, code, name }`, `canEdit = false`. **Không gộp ngược**.
- Tra trùng khi tạo khách đi theo chuỗi gộp về khách giữ lại (`CustomerMergeRules.Resolve`).
- Sổ Finance **không** sửa (dòng thu giữ tên khách lúc thu — ranh giới module). Không gửi thông báo.
- Giao diện: sheet khách có nút **Gộp vào khách khác** (`canMerge`), hộp thoại tìm sẵn theo SĐT / email; khách đã gộp hiện "Đã gộp vào KH-…" (bấm mở khách giữ lại).

## Khách trùng có sẵn (trước TEST-322)

Chỉ báo cáo, gộp bằng màn hình trên — liệt kê bằng tay trên DB khi cần (đọc, không sửa):

```sql
SELECT "Phone" AS key, count(*), string_agg("Number"::text, ', ') FROM sales.customers
WHERE "Phone" IS NOT NULL GROUP BY "Phone" HAVING count(*) > 1
UNION ALL
SELECT "Email", count(*), string_agg("Number"::text, ', ') FROM sales.customers
WHERE "Email" IS NOT NULL GROUP BY "Email" HAVING count(*) > 1;
```

## Giao diện

- Form thêm khách: 409 → khung cảnh báo trong form (nút ghi lượt quay lại / "Vẫn tạo khách mới…" + ô lý do).
- Sheet khách: mục "Lượt đến (n)" (kênh · nền tảng · nguồn · chiến dịch, ×n khi gộp, người ghi, ghi chú) + nút **Ghi lượt quay lại** (người sửa được khách).
