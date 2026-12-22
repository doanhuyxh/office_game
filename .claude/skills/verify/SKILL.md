---
name: verify
description: Chạy toàn bộ kiểm tra bắt buộc của OfficeHub (luật 8 AGENTS.md) cho back-end, front-end, agent-runner và tài liệu agent, rồi sửa lỗi tới khi pass. Dùng trước khi báo xong việc hoặc trước khi commit.
argument-hint: "[be | fe | runner | docs | all — mặc định: phía có thay đổi]"
---

Phạm vi: $ARGUMENTS (trống = theo `git status` / `git diff --stat`: chỉ chạy phía có file đổi, cộng bước tài liệu nếu có `.md` đổi).

Chạy tuần tự từ gốc repo, dừng ở bước lỗi đầu tiên, sửa nguyên nhân gốc rồi chạy lại từ bước đó:

| # | Phía | Lệnh | Khi nào |
| --- | --- | --- | --- |
| 1 | BE | `cd backend && dotnet build -warnaserror` | đổi `backend/` |
| 2 | BE | `cd backend && dotnet test` | đổi `backend/` |
| 3 | FE | `cd frontend && bun run build` (kiểm nút `loading` + `tsc -b` + `vite build`) | đổi `frontend/` hoặc `shared/` |
| 4 | Runner | `cd agent-runner && bun run typecheck && bun test && bun run format:check` | đổi `agent-runner/` |
| 5 | Comment | `bun scripts/check-comments.ts` (luật 11; `--fix` xoá comment không được phép, `--kept` liệt kê comment còn giữ) | đổi code bất kỳ phía nào |
| 6 | Tài liệu | `node .claude/hooks/check-doc-size.mjs --all` | luôn chạy (nhanh) |
| 7 | Markdown | `bunx markdownlint-cli2@0.24.2` (mọi `.md`, cấu hình `.markdownlint-cli2.jsonc`) | luôn chạy (nhanh) |

Kiểm thêm theo loại thay đổi (đọc diff, không chạy lệnh):

- Đổi tool MCP (`backend/src/OfficeHub.Mcp/Tools/*.cs`) → catalog `frontend/src/features/mcp-tools/utils/catalog.ts` + số tool trong `.claude/business/mcp.md` + bảng `mcp-tools.md` đã khớp.
- Đổi DTO BE → interface `I*` ở FE khớp (camelCase, nullable, thời điểm là chuỗi `…Z`).
- Đổi business rule / endpoint → `.claude/business/*.md` đã cập nhật; nhắc người dùng cập nhật Sổ tay `TEST` (subagent `wiki-docs`).
- Thêm biến cấu hình → `.env.example` + `commands.md` có dòng mới.

Quy tắc:

- Không sửa / skip / xoá test để cho pass. Test kiến trúc fail = code vi phạm luật AGENTS.md.
- Không thêm `#pragma warning disable` / `// @ts-ignore` / `biome-ignore` trừ khi người dùng đồng ý.
- Người dùng muốn nhanh và chỉ đổi một phía → chạy riêng phía đó, nói rõ phía nào chưa kiểm.
- `dotnet test` chỉ gồm test kiến trúc + hàm thuần (không cần DB). Kiểm luồng xuyên Api / Realtime / Mcp → script e2e ([.claude/architecture/e2e.md](../../architecture/e2e.md)), chỉ chạy khi task yêu cầu.

Kết thúc bằng bảng ngắn: bước — pass / fail / bỏ qua (lý do) — ghi chú (số test pass).
