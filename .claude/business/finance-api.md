# Tài chính — API

> Phần của [finance.md](finance.md) — endpoint `/api/finance`.

## API (`/api/finance`, đăng nhập)

| Method | Path | Quyền | Ghi chú |
| --- | --- | --- | --- |
| GET | `/overview` | Xem | Tổng số dư quỹ đang dùng, thu / chi **tháng này** theo mảng (không tính chuyển quỹ), số + tiền đề nghị chờ duyệt / chờ chi, `lockedThrough` |
| GET | `/dashboard?months` | Xem | Tổng quan giám đốc: thu / chi / lãi nhiều tháng × mảng + công nợ + pipeline (token AI 403) — [finance-dashboard.md](finance-dashboard.md) |
| GET/POST/PUT | `/accounts[/{id}]` | Xem / Quản trị | Số dư tính khi đọc. Tên duy nhất; `last4` đúng 4 số. **Đổi số dư / ngày đầu kỳ khi quỹ đã có giao dịch → 409** |
| GET/POST/PUT | `/lines`, `/categories` | ai cũng đọc / Quản trị | Mã mảng viết hoa, duy nhất. Danh mục (`Kind` Thu / Chi) duy nhất theo loại; đã có giao dịch thì không đổi loại (409) |
| GET/PUT | `/lock` | Xem / Quản trị | `{ lockedThrough }` — khoá đến hết ngày đó (không ở tương lai); `null` = mở khoá |
| GET | `/entries?from&to&kind&accountId&lineId&categoryId&voided&search&page&pageSize` | Xem | Luôn phân trang; mặc định chỉ dòng còn hiệu lực, `voided=true` = dòng đã huỷ; `search` ILIKE diễn giải / đối tác / số HĐ |
| POST | `/entries` | Ghi sổ | `{ kind: Income/Expense/Transfer, date, amount, accountId, toAccountId?, categoryId?, businessLineId?, counterparty?, description?, invoiceNumber? }` |
| POST | `/entries/{id}/void` | Ghi sổ | `{ reason }` bắt buộc. Đã huỷ → 409; trong kỳ khoá → 409 |
| GET | `/expenses?scope=mine\|all&status&page` | đăng nhập / Xem (all) | |
| POST | `/expenses` | có hồ sơ nhân viên | `{ amount, reason, payee?, categoryId? (loại Chi), businessLineId?, neededBy? (≥ hôm nay) }` → gửi duyệt |
| POST | `/expenses/{id}/pay` | Ghi sổ | `{ accountId, date, invoiceNumber? }` → sinh dòng chi |

Endpoint khác: `/entries/export.xlsx`, `/attachments*` (chứng từ S3) — [finance-docs.md](finance-docs.md); `/forecast`, `/forecast/settings`, `/recurring` — [finance-forecast.md](finance-forecast.md); `GET /projects` (chọn dự án khi ghi sổ) — [projects-finance.md](projects-finance.md).

Token AI (TEST-78, chủ dự án chốt 2026-11-13 — giai đoạn đầu **chỉ đọc**): chỉ `GET /overview`, `/accounts`, `/lines`, `/categories`, `/lock`, `/entries`, `/expenses` (tool MCP nhóm Tài chính — [mcp.md](mcp.md)); quyền vẫn theo chức vụ như trên web (không Xem → 403). Mọi POST / PUT (ghi / huỷ dòng, tạo / chi đề nghị, quỹ, mảng, danh mục, khoá sổ), `entries/export.xlsx`, `/attachments*`, `/projects` → 403. **Tài khoản bot kế toán**: HR chỉ gán chức vụ có quyền **Xem** (không Ghi sổ / Duyệt chi / Quản trị) — dù có bit ghi, token vẫn không gọi được route ghi.

**Cho module khác** (`OfficeHub.Modules.Finance.Contracts`): `IFinanceLedger.RecordIncomeAsync(LedgerIncome)` ghi một dòng THU (cùng `ValidateAsync` với màn ghi sổ; lỗi trả theo field, không ném; một nguồn chỉ một dòng hiệu lực) và `ActiveSourcesAsync(sourceType, ids)` cho biết dòng nào còn hiệu lực. Đang dùng: Sales ghi nhận thu (`sales_collection`) — [sales.md](sales.md). `ProjectTotalsAsync` (thu / chi gắn dự án theo tháng × danh mục) cho lãi / lỗ dự án. **Gắn dự án** (`ProjectId` trên dòng sổ + đề nghị chi, `GET /projects`, `/entries?projectId=`): [projects-finance.md](projects-finance.md).
