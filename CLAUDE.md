@AGENTS.md

# Dành riêng cho Claude Code

Luật ở AGENTS.md (import bên trên) là bắt buộc; phần dưới chỉ là công cụ của Claude Code (CLI khác chỉ đọc AGENTS.md).

- **Tài liệu agent**: `.claude/architecture/` (kỹ thuật, vận hành, e2e, tiến độ) + `.claude/business/` (nghiệp vụ), mục lục `README.md` mỗi thư mục. Claude Code coi `.claude/` là thư mục bảo vệ; `settings.json` cho phép sẵn Edit / Write trong `.claude/architecture/**` và `.claude/business/**`, chỗ khác trong `.claude/` vẫn hỏi xác nhận (bot chạy `--setting-sources user` không nhận allow này — chỉ có `bypassPermissions`).
- **Luật theo phía** (`.claude/rules/`, tự nạp khi chạm file khớp `paths`): `backend.md`, `frontend.md`, `agent-runner.md`, `mcp.md`; `officehub.md` (làm việc với bảng / sổ tay `TEST` qua MCP) luôn nạp.
- **Lệnh** (`.claude/commands/`): `/task TEST-n` (đọc việc → kế hoạch → làm → kiểm), `/commit`, `/officehub-update TEST-n` (checklist + bình luận + trạng thái, hỏi trước), `/business <module>` (tra nghiệp vụ), `/dev-up` (dựng dev + kiểm sống).
- **`/verify`** (`.claude/skills/verify/`): chạy kiểm tra bắt buộc của luật 8 theo phía có thay đổi + kích thước tài liệu. Không báo "xong" khi chưa chạy.
- **Skill quy trình** (`.claude/skills/<tên>/SKILL.md`, tự gọi khi khớp việc hoặc `/<tên>`): `new-feature` (tính năng end-to-end trong module có sẵn) · `new-module` (module BE mới) · `new-page` (màn hình FE mới) · `add-migration` (đổi schema + migration EF) · `add-env-var` (biến `.env` / `VITE_*`) · `add-mcp-tool` (tool MCP, luật 9) · `add-notification-event` (sự kiện thông báo).
- **Subagent `wiki-docs`** (`.claude/agents/`): cập nhật SRS + API trong Sổ tay `TEST` sau mọi task có sửa `.claude/architecture/` / `.claude/business/` (kể cả `agent-runner/`) — đề xuất ngay khi xong, gọi khi người dùng đã đồng ý.
- **Subagent `docs-audit`** (`.claude/agents/`): rà soát **chỉ đọc** độ lệch code ↔ `.claude/architecture` / `.claude/business` ↔ Sổ tay `TEST` (SRS + API); phạm vi = module, dải commit / `TEST-n` hoặc `all` (chỉ kiểm cơ học). Trả bảng lệch + đề xuất; sửa tài liệu / sổ tay sau khi người dùng đồng ý (sổ tay giao `wiki-docs`).
- **Subagent `comment-sicko`** (`.claude/agents/`): xoá comment thừa trong file / diff được giao (mặc định diff so với `main`), không sửa code; trả số comment đã xoá + cờ `MUST KILL` (chỗ code cần đổi tên / tách để tự rõ nghĩa). Danh sách giữ lại của nó khác luật 11 → xong vẫn chạy `bun scripts/check-comments.ts`, luật 11 quyết định.
- **Viết / sửa skill, subagent**: skill theo chuẩn Agent Skills (<https://agentskills.io/specification>) — thư mục `.claude/skills/<tên>/` trùng `name`, bắt buộc có `SKILL.md` (frontmatter `name` + `description`); thư mục không có `SKILL.md` không phải skill, đừng đặt tài liệu ở đó. Subagent: một file `.claude/agents/<tên>.md`, frontmatter `name`, `description`, `tools`, `model` theo định dạng subagent của Claude Code.
- **Quyền + hook** (`.claude/settings.json`): hỏi trước khi đọc / sửa `.env`, push, cài gói, đụng DB; chặn `.keys/`, force push. Hook `check-doc-size.mjs` báo tài liệu agent vượt 8 KB.
- Bot chạy qua agent-runner dùng `--setting-sources user` → không nhận settings / hook ở đây; luật cho bot phải nằm trong AGENTS.md.
