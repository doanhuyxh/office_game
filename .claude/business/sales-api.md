# Kinh doanh — API

> Phần của [sales.md](sales.md) — endpoint `/api/sales`.

## API (`/api/sales`, đăng nhập)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `/customers?search&ownerId&includeInactive&channel&platform&campaign&page` | Luôn phân trang. `channel` / `platform` / `campaign` (TEST-321) lọc nguồn khách bằng jsonb `@>` (giá trị chữ thường, khớp chính xác). `search` ILIKE tên / MST / điện thoại / email / tên + điện thoại người liên hệ. Kèm số cơ hội mở, HĐ hiệu lực |
| GET | `/customers/{id}` | Khách + liên hệ + 100 chăm sóc gần nhất + cơ hội + hợp đồng (có số đã thu) + `canEdit` + `touches` (50 lượt đến mới nhất) + `duplicateReason` + `mergedInto` + `canMerge`; khách có `possibleDuplicate` |
| POST / PUT | `/customers[/{id}]` | `{ name, kind: Company/Individual, taxCode?, address?, phone?, email?, source?, note?, ownerEmployeeId?, isActive, attribution?, forceCreate?, forceReason? }`. **Tạo trùng SĐT / email** (khách hoặc người liên hệ, TEST-322 — [sales-duplicates.md](sales-duplicates.md)) → **409** `duplicate_customer` + `duplicates[]` (chỉ khách được xem) + `hidden`; `forceCreate` + `forceReason` (bắt buộc) → vẫn tạo, gắn `possibleDuplicate`. **`attribution`** (TEST-321, nguồn khách — [sales-attribution.md](sales-attribution.md)): **bắt buộc `channel` khi tạo** (thiếu → 400 `attribution.channel`); PUT không gửi → giữ nguyên. Mã `KH-00001` (identity). **MST trùng → 400** kèm mã khách cũ. Email lưu chữ thường. **`phone` lưu E.164** (`+84912345678`, TEST-320): BE chuẩn hoá bằng `PhoneFormat` (BuildingBlocks, libphonenumber) — nhận `0912 345 678`, `84…`, `0084…`, `+65 …`; số `0…` hiểu là VN; sai → 400 `phone`. Tìm `search` dạng số bỏ tiền tố `0` / `00` / `84` nên `0912…` khớp `+84912…` Không xoá — `isActive = false` |
| POST | `/customers/{id}/merge` | `{ targetId, reason? }` gộp khách `{id}` vào khách giữ lại (TEST-324, chỉ Quản trị tài chính, xem được cả hai) — chuyển liên hệ / chăm sóc / lượt đến / cơ hội / báo giá / hợp đồng; khách bị gộp ngừng, chỉ đọc (ghi → 409). Trả `{ targetId, targetCode, moved }` — [sales-duplicates.md](sales-duplicates.md) |
| POST | `/customers/{id}/touches` | `{ attribution, note? }` ghi lượt quay lại (quyền như sửa khách). Cùng kênh + nguồn + chiến dịch trong 24 giờ → gộp. Trả `{ id, merged }`; lượt mới do người khác ghi → báo người phụ trách `customer_returned` |
| POST / PUT / DELETE | `/customers/{id}/contacts`, `/contacts/{id}` | `phone` chuẩn hoá E.164 như khách, email chữ thường. Liên hệ đầu tiên tự là chính; đặt `isPrimary` → bỏ chính ở người khác |
| POST | `/customers/{id}/activities` | `{ kind: Call/Meeting/Email/Message/Note, content, at?, opportunityId?, nextAction?, nextActionOn? }` — hẹn ngày phải có việc |
| GET / POST / PUT / DELETE | `/webhooks[/{id}]`, `/webhooks/{id}/secret`, `/webhooks/{id}/calls` | Kết nối webhook nhận khách + nhận công khai `POST /api/sales/public/webhooks/{id}` — [sales-webhooks.md](sales-webhooks.md) |
| GET | `/activities/upcoming` | Việc tôi đã hẹn (từ 30 ngày trước) |
| GET / POST / PUT | `/opportunities[/{id}]` | Tối đa 500, không phân trang. `probability` null = mặc định theo giai đoạn (Tiềm năng 10 · Đã liên hệ 20 · Đã báo giá 40 · Đàm phán 70 · Thắng 100 · Thua 0). **Thua cần `lostReason`**. Không đổi khách của cơ hội |
| GET | `/contracts?customerId&status&search&page` | Kèm `scheduled` / `collected` / `outstanding` / `overdue` |
| GET | `/contracts/{id}` | Đợt thu + lịch sử thu (`active` = dòng sổ còn hiệu lực) + `canEdit`, `canCollect` |
| POST | `/contracts` | `{ code (duy nhất), customerId, title, valueBeforeTax, vatRate ∈ 0/5/8/10, signedOn (≤ hôm nay), billing: Milestone/Monthly/OneTime, installments[{title, dueOn, amount}], endOn?, opportunityId?, businessLineId?, note? }`. Từ cơ hội → cơ hội **Thắng** |
| PUT | `/contracts/{id}` | `{ title, status: Active/Completed/Cancelled, endOn?, note? }` — **không** đổi giá trị (dùng phụ lục). Trạng thái theo `SalesRules.CanChangeStatus`: Active → Completed / Cancelled, Completed → Active; **Cancelled là cuối** (→ 400 `errors.status`) |
| POST | `/contracts/{id}/installments` | Chỉ HĐ Active; tổng đợt (không huỷ) ≤ giá trị sau thuế |
| POST | `/contracts/{id}/appendices` | Lập phụ lục (`Features/AppendixEndpoints.cs`, quyền như sửa HĐ, chỉ HĐ Active) — chi tiết [projects-changes.md](projects-changes.md) |
| POST | `/appendices/{id}/cancel` | Huỷ phụ lục `{ reason }`; đợt của nó đã có tiền thu → 409 |
| POST | `/installments/{id}/cancel` | `{ reason }` bắt buộc; đợt đã có tiền thu (dòng sổ hiệu lực) → 409 |
| POST | `/installments/{id}/collect` | **Ghi sổ**. `{ amount (≤ còn lại), date, accountId, categoryId?, invoiceNumber? }` → dòng THU ở Finance |
| GET | `/receivables?state&ownerId&customerId` | Đợt chưa thu đủ của HĐ Active (tối đa 1000) + tổng còn phải thu / quá hạn / sắp đến hạn + tuổi nợ 1-30 / 31-60 / 61-90 / >90. Số toàn công ty cho Tổng quan giám đốc: `ISalesOutlook` (Contracts, có tiền — chỉ sau khi kiểm tra Xem tài chính) — [finance-dashboard.md](finance-dashboard.md) |
