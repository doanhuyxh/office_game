# Nhật ký đã xong (phần 4/4)

> Lịch sử, chỉ tra khi cần (commit, migration, quyết định cũ). Về [progress.md](../progress.md). Liên kết `business/…` trỏ tới `.claude/business/`.
>
> **2026-11-17 (TEST-135)** — agent-runner gửi chi phí / token mỗi phiên (việc / chat / họp, cả lỗi) lên `/mcp/usage`: token cache tách riêng, `runner.db` thêm cột + hàng chờ gửi lại 5 phút, 400 → tách lô, 401/403 → ngừng, 404 → thử lại; `usage push [--since] [--agent] [--dry-run]` gửi bù lịch sử. `bun run typecheck` + `bun test` 117/117. Chưa chạy với OfficeHub thật — [business/agent-runner-usage.md](../../business/agent-runner-usage.md).
