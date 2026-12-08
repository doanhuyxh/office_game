---
description: Kiểm tra rồi commit thay đổi hiện tại theo quy ước OfficeHub (không push).
argument-hint: "[mã việc TEST-n hoặc ghi chú thêm, tuỳ chọn]"
---

Commit thay đổi hiện tại. Ghi chú thêm: $ARGUMENTS

1. `git status` + `git diff --stat`: xem có file lạ không. Không commit `.env*`, `.keys/`, `account.txt`, `server.txt`, `agent-runner/agents.yaml`, `.claude/settings.local.json`, ảnh / script tạm. File không phải do mình tạo → hỏi người dùng có đưa vào không.
2. Chưa chạy `/verify` cho thay đổi này → chạy trước (luật 8). Fail → dừng, báo.
3. Đối chiếu "Giữ tài liệu đúng" (AGENTS.md): business rule / schema / lệnh / env đã sửa tài liệu `.claude/` trong cùng commit; đổi tool MCP → catalog FE + số tool (luật 9); thêm / xoá sự kiện thông báo → `NotificationCatalog`.
4. Tách commit theo chủ đề nếu thay đổi lẫn nhiều việc (vd. cấu hình Claude riêng, tính năng riêng).
5. Message tiếng Việt kiểu conventional: `<loại>(<phạm vi>): <tóm tắt> (TEST-n)` ≤ 72 ký tự (loại: feat / fix / refactor / docs / chore / test; phạm vi = module, vd. `projects`, `attendance`, `runner`); thân liệt kê ý chính (BE, FE, runner, test, tài liệu); cuối có dòng attribution theo hướng dẫn hiện hành.
6. Chỉ commit trên nhánh hiện tại; KHÔNG `git push` (hỏi riêng), không lệnh phá huỷ (`reset --hard`, `checkout --`, force).
7. Báo lại: hash, tiêu đề, số file; nhắc `/officehub-update TEST-n` nếu commit thuộc một việc.
