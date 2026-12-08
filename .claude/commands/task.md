---
description: Làm một việc trên bảng OfficeHub dự án TEST (vd. /task TEST-280) — đọc việc, lập kế hoạch, làm, kiểm, báo.
argument-hint: "[mã việc, vd. TEST-280]"
---

Việc: $ARGUMENTS (dự án `TEST` trên OfficeHub).

1. `get_task` đọc mô tả, checklist, tiêu chí nghiệm thu, bình luận, ảnh đính kèm (`view_attachment`), `dependsOn`. Việc còn chờ việc khác (`waitingOn > 0`) → nói rõ; vẫn làm phần code nếu người dùng muốn. `get_project TEST` → `workGuide` + cột trạng thái.
2. Đầu phiên: [progress.md](../architecture/progress.md) + [pitfalls.md](../architecture/pitfalls.md). Nghiệp vụ: `.claude/business/README.md` → `index-*.md` → CHỈ file module; kỹ thuật: `.claude/architecture/README.md`. Cần chi tiết hơn → Sổ tay `TEST` (`search_wiki` / `get_wiki_page`).
3. Luật từng phía ở `.claude/rules/` (tự nạp khi sửa file). Nhớ: quyền kiểm ở BE, ranh giới module, `attendance.events` chỉ thêm, giờ do server, FE chỉ hiển thị.
4. Chỗ chưa chốt (giới hạn, hành vi, thư viện) → hỏi người dùng bằng câu hỏi có lựa chọn. Thêm package NuGet / bun → phải hỏi.
5. Đưa kế hoạch ngắn (file, thay đổi, migration, test) và **chờ duyệt** trước khi viết code.
6. Làm xong:
   - cập nhật tài liệu `.claude/` theo "Giữ tài liệu đúng" (mỗi file ≤ 8 KB, vượt thì tách + thêm dòng mục lục); đổi tool MCP → catalog FE + số tool (luật 9);
   - đối chiếu kế hoạch `docs/` ([docs-rules.md](../architecture/docs-rules.md));
   - chạy `/verify`; có giao diện → kiểm bằng trình duyệt thật; luồng xuyên Api / Realtime / Mcp → script e2e trên DB dev / DB tạm ([e2e.md](../architecture/e2e.md)), không bao giờ DB production.
7. Báo kết quả theo checklist của việc. KHÔNG tự commit hay cập nhật OfficeHub — hỏi người dùng (`/commit`, `/officehub-update`).
8. Hỏi luôn: có cập nhật Sổ tay (SRS + API) không? Đồng ý → chạy subagent `wiki-docs` với mã việc + commit + tóm tắt, rồi chuyển lại báo cáo của nó. Chỉ refactor / UI không đổi nghiệp vụ, API → bỏ qua.
