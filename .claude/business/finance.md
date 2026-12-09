# Tài chính: sổ thu chi + đề nghị chi (module Finance)

> Nguồn sự thật là code (`backend/src/Modules/Finance/`, `frontend/src/features/finance/`); nếu code khác tài liệu, tin code và sửa tài liệu. Kế hoạch tổng (Kinh doanh / Dự án / Affiliate…): [docs/BUSINESS_PLAN.md](../../docs/BUSINESS_PLAN.md). Về [README.md](README.md).

Chủ dự án chốt 2026-11-08: **chỉ giám đốc + kế toán xem tiền, cấu hình theo chức vụ**; công ty **không dùng phần mềm kế toán** → có sổ thu chi nội bộ; **mọi khoản chi đều phải duyệt**; **chỉ VND** (USD tự quy đổi). Đây là **sổ quản trị** — không phát hành hoá đơn điện tử, không thay sổ sách / báo cáo thuế theo luật. **Chứng từ đính kèm + Excel** (sổ thu chi, sổ quỹ, tổng hợp): [finance-docs.md](finance-docs.md).

## Quyền (theo chức vụ, không theo vai trò)

Bit trên `org.positions.FinancePermissions` — cấu hình + ai được đổi: [organization.md](organization.md) (mục Phòng ban & chức vụ). Kiểm tra bằng `IFinanceAccess` (Organization.Contracts) qua endpoint filter `RequireFinance(...)` (`Infrastructure/FinanceServices.cs`). **Vai trò admin / hr không thay thế** — admin seed (không hồ sơ) không xem được tiền.

| Quyền | Được |
| --- | --- |
| Xem (1) | `/overview`, `/accounts`, `/entries`, `/lock`, `/expenses?scope=all` |
| Ghi sổ (2) | ghi / huỷ giao dịch, "Đã chi" đề nghị đã duyệt |
| Duyệt chi (4) | bước `Finance` của luồng duyệt (module Approval) |
| Quản trị (8) | quỹ, mảng, danh mục, khoá sổ; đổi quyền tài chính trên chức vụ |

Ghi / Duyệt / Quản trị **bao hàm Xem**. Mọi người đăng nhập đọc được `/lines`, `/categories` (form đề nghị chi) và gửi / xem đề nghị chi **của mình**.

## Quy tắc (`Domain/LedgerRules.cs`, test `tests/OfficeHub.Modules.Finance.Tests`)

- Tiền `long` VND, 1 … 10 nghìn tỷ. Ngày giao dịch ≤ hôm nay (giờ VN), > ngày khoá sổ, ≥ ngày đầu kỳ của quỹ (gửi và nhận).
- Chuyển quỹ: có quỹ nhận ≠ quỹ gửi, không danh mục. Thu / chi: không quỹ nhận; danh mục cùng loại.
- Số dư = đầu kỳ + thu − chi − chuyển đi + chuyển đến (dòng đã huỷ không tính) — `LedgerRules.Effect` và SQL `FinanceQueries.AccountsAsync` phải khớp.
- **Không xoá** dòng sổ: huỷ kèm lý do (người huỷ, lúc huỷ). Quỹ / mảng / danh mục không xoá — chỉ ngừng (`IsActive`); quỹ đã đóng không ghi thêm.
- Số tiền **không** gắn `[Audited]` (màn "Lịch sử thay đổi" HR cũng xem): chỉ `BusinessLine`, `TxCategory`, `FinanceSettings` có audit. Dấu vết dòng sổ nằm ngay trên dòng (người ghi, người huỷ, lý do).

## Đề nghị chi

1. Nhân viên gửi → `Pending`, mã `CP-00001` (cột identity), gửi Approval loại `expense_request`, bước `[Manager, Finance]` ([approval.md](approval.md)). Không có quản lý → chỉ bước Finance. Lỗi gửi duyệt → xoá đề nghị.
2. Duyệt hết → handler `ExpenseApprovalHandler` (idempotent) → `Approved` + chuông `expense_ready` cho người có quyền Ghi sổ. Từ chối → `Rejected` + `RejectReason`; người gửi huỷ ở Phê duyệt → `Cancelled`.
3. Kế toán "Chi tiền" → dòng chi (`SourceType = "expense_request"`, `SourceId`) + `Paid` + chuông `expense_paid` cho người gửi. Index duy nhất `ux_entries_source` (khi `Status = Active`) → bấm hai lần / hai người cùng bấm chỉ ghi một (409).
4. Huỷ dòng chi đó → đề nghị về `Approved`, chi lại được.

**Không tự duyệt** (luật chung Approval) kể cả khi có quyền Duyệt chi. ⚠ Nếu **chỉ một người** có quyền Duyệt chi mà chính người đó gửi đề nghị (và không có quản lý) → đơn không ai duyệt được: cần ≥ 2 chức vụ có Duyệt chi (hiện Giám đốc + Kế toán trưởng). Đơn có bước Finance **ẩn với token AI** (không duyệt / huỷ qua MCP).

## Schema `finance` (`FinanceDbContext`, migration `InitialFinance`)

`business_lines` (Code unique), `accounts` (Name unique, `Kind` Cash/Bank, `Last4`, `OpeningBalance`, `OpeningDate`), `categories` (unique `Kind`+`Name`), `entries` (FK quỹ / danh mục / mảng Restrict; index `Date`, `AccountId`; `ux_entries_source`), `expense_requests` (`Number` identity unique; index requester, status), `settings` (một dòng Id = 1, `LockedThrough`). `FinanceMigrator` seed **khi bảng trống**: 4 mảng (CHUNG, OUTSOURCE, AFFILIATE, KENH-MXH) + 4 danh mục thu + 10 danh mục chi. Quỹ do Quản trị tài chính tự tạo.

## UI (`/finance`, menu "Tài chính" mọi người thấy)

`FinancePage`: người có quyền Xem → Tổng quan (giám đốc) · Dự báo (`?tab=forecast`, 13 tuần — [finance-dashboard.md](finance-dashboard.md) mục Giao diện) · Sổ thu chi · Đề nghị chi (Của tôi / Tất cả) · Cấu hình (chỉ Quản trị sửa được); người khác chỉ "Đề nghị chi". Nút trên hàng tab: "Ghi giao dịch" (Ghi sổ), "Đề nghị chi". Ô tiền nhập có dấu chấm nghìn (`parseMoney`).

## Chưa làm

Đối soát sao kê, sinh đề nghị chi từ kỳ lương, bắt buộc 2FA cho người có quyền tài chính, thông báo khi đổi quyền. Chứng từ đính kèm + xuất Excel sổ đã có: [finance-docs.md](finance-docs.md). Khách hàng + hợp đồng bán + công nợ: [sales.md](sales.md).

## Chi tiết

- [finance-api.md](finance-api.md) — endpoint `/api/finance`.
