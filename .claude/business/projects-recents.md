# Dự án — thứ tự danh sách theo người (TEST-275)

> Phần của [projects.md](projects.md). API: [projects-api.md](projects-api.md).

## Quy tắc

- `GET /api/projects` (tab "Của tôi" `mine=true` và "Tất cả tôi xem được") xếp **dự án người xem làm việc gần nhất lên đầu**, mỗi người một thứ tự riêng.
- Dự án chưa từng làm giữ thứ tự cũ (`Status`, rồi `Name` — DB sắp) phía sau; sắp ổn định (`ProjectRecentRules.Order`, test `ProjectRecentRulesTests`).
- `ProjectDto.lastWorkedAt` (UTC, null = chưa từng) chỉ có ở danh sách; FE giữ đúng thứ tự server, không sắp lại.

## "Làm việc" là gì

- Tính: tạo / sửa (gồm đổi người làm, hạn, cột) / xoá / chuyển việc (`move`, cả hàng loạt vì gọi lại handler đơn lẻ), sửa việc phải chờ, thêm / xoá bình luận
  (cả bình luận qua link tải lên từ thiết bị khác — đứng tên người tạo link).
- Qua token AI / MCP cũng tính, cho **đúng tài khoản thực hiện** (bot có thứ tự riêng).
- Không tính: theo dõi / bỏ theo dõi, chỉ xem, hệ thống tự chuyển việc (xoá cột dời việc, `BotStreakGuard`), sửa dự án / thành viên / cột / sổ tay.
- Không có hồ sơ nhân viên (admin) → không ghi.

## Lưu trữ

- Bảng `projects.project_recents` (PK `EmployeeId` + `ProjectId`, `LastWorkedAt`, FK cascade → `projects`) — [database-projects.md](../architecture/database-projects.md).
- `ProjectRecents.TouchAsync` (Infrastructure) upsert **sau** khi thao tác đã lưu; `ON CONFLICT … GREATEST` không lùi mốc. Thời gian từ `ProjectClock` (`TimeProvider`).
- Migration `ProjectRecents` backfill mốc từ lịch sử việc + bình luận (việc đã xoá không còn lịch sử → không tính).
- FE: sau khi chuyển việc (`useMoveTask`) invalidate `projectKeys.lists`; các lệnh ghi khác qua `useProjectMutation` đã invalidate cả `['projects']`.
- E2E: `scripts/dev/project-recents-e2e.ts` ([e2e/projects-5.md](../architecture/e2e/projects-5.md)).
