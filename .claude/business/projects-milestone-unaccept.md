# Huỷ nghiệm thu mốc (TEST-278)

> Về [projects.md](projects.md) · API [projects-api.md](projects-api.md) · đợt thu [sales.md](sales.md) · e2e `milestone-unaccept-e2e.ts` ([../architecture/e2e/projects-5.md](../architecture/e2e/projects-5.md))

Bấm nhầm nghiệm thu thì huỷ được trên web, không phải sửa DB. Chủ dự án xác nhận các mặc định dưới đây ngày 2026-12-08.

## Quy tắc

- `POST /api/projects/milestones/{mid}/unaccept` `{ reason }`: chỉ **quản lý dự án + HR** (thành viên 403, người ngoài 404). **Lý do bắt buộc**, ≤ 500 ký tự (400).
- Thứ tự kiểm: quyền → lý do → dự án đóng **409** "Dự án đã đóng" → mốc chưa nghiệm thu **409** "Mốc chưa nghiệm thu" → module Sales.
- Đợt thu gắn mốc **đã có tiền thu** (lần thu còn hiệu lực ở sổ Finance, một phần hoặc đủ) → **409** "Đợt thu đã có tiền thu, liên hệ kế toán", không đổi gì. Dòng thu bị huỷ ở sổ thì không tính.
- Huỷ được → mốc về `Open`, xoá `AcceptedOn` / `AcceptedByName`, nối dòng "(Huỷ nghiệm thu dd/MM/yyyy: lý do)" vào `Note` (≤ 1000, cắt ghi chú cũ để dòng này còn — `MilestoneRules.UnacceptNote`). Lưu lần huỷ gần nhất: `UnacceptedAt`, `UnacceptedByName`, `UnacceptReason`.
- **Trả lại hạn đợt thu**: nghiệm thu lưu hạn cũ vào `milestones.InstallmentDueBefore` khi kéo hạn về ngày nghiệm thu (`MarkAcceptedAsync` trả hạn cũ). Huỷ → `ISalesContractsLookup.UnmarkAcceptedAsync`: hạn hiện tại vẫn bằng ngày nghiệm thu thì trả hạn cũ + đặt lại mốc nhắc; kế toán đã sửa hạn khác thì giữ (`SalesRules.DueAfterUnaccept`).
- Báo kế toán (quyền Ghi sổ) + người phụ trách HĐ, category `receivable_due` (không thêm sự kiện mới): "Đã huỷ nghiệm thu: {mốc} — HĐ {mã}", thân có hạn đợt + lý do. Đợt đã huỷ / không còn → bỏ qua phần Sales, vẫn huỷ mốc.
- Tệp biên bản (TEST-277) **giữ nguyên**. Không giới hạn thời gian được huỷ. Nghiệm thu lại như bình thường.
- `Milestone` có `[Audited]` → nghiệm thu / huỷ có trong nhật ký hệ thống (`/api/audit/changes`, loại "Mốc nghiệm thu").
- Không có tool MCP (bot không nghiệm thu / huỷ nghiệm thu).

## Giao diện

`milestones-panel`: mốc đã nghiệm thu có nút "Huỷ nghiệm thu" (người có quyền, dự án đang chạy) → `promptDialog` nhập lý do (bắt buộc), nói rõ hạn đợt thu được trả lại và kế toán được báo. Lỗi (409…) → toast thông điệp server, hộp vẫn mở.
