# Kinh doanh: khách hàng, cơ hội, hợp đồng bán, công nợ (module Sales)

> Nguồn sự thật là code (`backend/src/Modules/Sales/OfficeHub.Modules.Sales/` — đường dẫn `Domain/…`, `Features/…` dưới đây tính từ đó; `frontend/src/features/sales/`); nếu code khác tài liệu, tin code và sửa tài liệu. Kế hoạch: [docs/BUSINESS_PLAN.md](../../docs/BUSINESS_PLAN.md) giai đoạn 1. Sổ thu chi: [finance.md](finance.md). Về [README.md](README.md).

Dùng cho mảng **Outsource** và **Xây kênh MXH thuê** (có khách, hợp đồng, đợt thu). Chỉ VND. **Báo giá** (mẫu Word, duyệt chiết khấu): [sales-quotes.md](sales-quotes.md). Chưa có: gắn file hợp đồng đã ký, tool MCP **ghi** (tool đọc nhóm Kinh doanh đã có — TEST-77). **Phụ lục** tăng / giảm giá trị (từ yêu cầu thay đổi của dự án): [projects-changes.md](projects-changes.md).

## Ai thấy gì (`Infrastructure/SalesServices.cs` → `SalesAccess` / `SalesViewer`)

Theo **người phụ trách** (`OwnerEmployeeId`) — không theo vai trò admin / hr (chủ dự án chốt 2026-11-08):

| Người xem | Thấy | Sửa |
| --- | --- | --- |
| Nhân viên | khách / cơ hội / hợp đồng / công nợ **mình phụ trách** (kể cả số tiền) | của mình |
| Quản lý | của mình + **cấp dưới** (trực tiếp / gián tiếp, `GetSubordinateIdsAsync`) | như thấy |
| Quyền tài chính **Xem** (chức vụ) | tất cả | không (trừ khi có **Quản trị**) |
| Quyền **Quản trị** tài chính | tất cả | tất cả |
| Tài khoản không có hồ sơ (admin seed) | không gì (không tạo được khách → 403) | — |

Nghiệm thu mốc dự án gắn đợt thu → `ISalesContractsLookup.MarkAcceptedAsync` (Sales.Contracts) kéo hạn đợt về ngày nghiệm thu + báo — [projects.md](projects.md); huỷ nghiệm thu → `UnmarkAcceptedAsync` trả hạn cũ (nếu chưa ai sửa), chặn khi đợt đã có tiền thu — [projects-milestone-unaccept.md](projects-milestone-unaccept.md). Một dự án có nhiều HĐ, một HĐ chỉ một dự án; `ISalesRevenueLookup` (có tiền, chỉ sau kiểm tra quyền) cho lãi / lỗ dự án — [projects-finance.md](projects-finance.md).

Không thấy → **404** (không lộ sự tồn tại). Thấy nhưng không sửa → 403. **Ghi nhận thu** chỉ người có quyền **Ghi sổ**. Giao người phụ trách: chỉ cho chính mình / cấp dưới (hoặc Quản trị tài chính) — sai → 400 `ownerEmployeeId`. Token AI (TEST-77): chỉ GET đọc (khách, việc hẹn, cơ hội, báo giá, HĐ bán, công nợ — tool MCP nhóm Kinh doanh, [mcp.md](mcp.md)); mọi POST / PUT / DELETE, `export.docx`, `/settings*` → 403.

## Quy tắc (`Domain/SalesRules.cs`, test `tests/OfficeHub.Modules.Sales.Tests`)

- Giá trị sau thuế = trước thuế + làm tròn(trước thuế × VAT %).
- Lịch thu: theo mốc / một lần → **tổng = giá trị sau thuế** (một lần → đúng 1 đợt); hằng tháng → tổng **≤** giá trị. Mỗi đợt có tên, tiền > 0, hạn ≥ ngày ký; ≤ 120 đợt. FE "Tạo lịch" hằng tháng: cùng ngày mỗi tháng, tháng ngắn → ngày cuối tháng (`MonthlySchedule`).
- Trạng thái đợt (tính khi đọc): Huỷ → Đã thu (đủ) → **Quá hạn** (hạn < hôm nay, kể cả đã thu một phần) → Thu một phần → Sắp đến hạn (≤ 7 ngày) → Chưa đến hạn.
- **Số đã thu = tổng các lần thu mà dòng sổ Finance còn hiệu lực** (`CollectedCalculator` → `IFinanceLedger.ActiveSourcesAsync("sales_collection", …)`). Kế toán huỷ dòng ở sổ → đợt tự về chưa thu, không cần sự kiện.
- Ghi nhận thu: lưu `Collection` trước → `IFinanceLedger.RecordIncomeAsync` (SourceId = Id lần thu, cùng kiểm tra với màn ghi sổ: quỹ đóng, kỳ khoá, ngày tương lai…) → gắn `LedgerEntryId`. Ghi sổ lỗi → xoá lần thu, trả lỗi theo field của sổ (`date`, `accountId`…). Dòng THU: đối tác = tên khách, diễn giải `Thu HĐ {số} – {đợt}`, mảng = mảng của HĐ.

## Nhắc (`SalesReminderJob`, mỗi giờ, sau 40 s khởi động)

Đợt chưa thu đủ của HĐ Active → người phụ trách HĐ + người có quyền Ghi sổ, category `receivable_due`, link `/sales/receivables`: **sắp đến hạn** (≤ 7 ngày, một lần, chỉ chuông) · **đến hạn hôm nay** (một lần, + email) · **quá hạn** (lần đầu phát hiện, sau đó mỗi thứ Hai; + email). Mốc đã nhắc lưu trên đợt (`RemindedSoonAt`, `RemindedDueAt`, `LastOverdueRemindOn`). Việc chăm sóc đến hẹn → người ghi, `customer_follow_up`, chỉ chuông, một lần.

## Schema `sales` (`SalesDbContext`, migration `InitialSales`)

`customers` (`Number` identity unique, `TaxCode` unique khi có, index owner), `contacts` (cascade theo khách), `activities` (index khách + thời điểm, ngày hẹn), `opportunities`, `contracts` (`Code` unique, index khách / owner), `installments` (index hạn), `collections` (`LedgerEntryId` = Id dòng sổ ở schema `finance` — không FK chéo schema). Không `[Audited]` trên số tiền (màn "Lịch sử thay đổi" HR cũng xem); chỉ `Customer` có audit.

## UI (nhóm menu "Kinh doanh", mỗi màn một trang — TEST-319)

`/sales/customers` Khách hàng (việc hẹn sắp tới / quá hẹn, tìm, sheet chi tiết: liên hệ, chăm sóc, cơ hội, hợp đồng) · `/sales/opportunities` Cơ hội (4 cột giai đoạn mở + tổng có trọng số, đã đóng gần đây) · `/sales/quotes` Báo giá · `/sales/contracts` Hợp đồng bán (sheet: thẻ giá trị / đã thu / còn nợ, đợt thu + lịch sử thu, Thu tiền, huỷ / thêm đợt, đổi trạng thái) · `/sales/receivables` Công nợ (tổng + tuổi nợ, lọc). SĐT (khách, người liên hệ) lưu E.164 — ô nhập chọn mã quốc gia (mặc định +84), hiển thị `+84 912 345 678` bấm gọi + link Zalo (số VN); số cũ chưa chuẩn có nhãn "SĐT chưa chuẩn" (`components/common/phone-field`, `phone-text`, `utils/phone.ts`; TEST-320). `?customer=<id>` mở thẳng khách ở mọi trang con (link thông báo). Link cũ `/sales?tab=x` → `/sales/x`, `/sales?customer=` → `/sales/customers?customer=` (redirect trong `routes/router.tsx`).

## Chi tiết

- [sales-attribution.md](sales-attribution.md) — nguồn khách hàng (kênh, nền tảng, UTM, chiến dịch) dạng bản ghi JSON (TEST-321).
- [sales-duplicates.md](sales-duplicates.md) — chống trùng khách theo SĐT / email + lượt khách quay lại (TEST-322).
- [sales-api.md](sales-api.md) — endpoint `/api/sales`.
