---
paths:
  - "agent-runner/**"
---

# Luật bộ điều phối agent (`agent-runner/`, Bun + TypeScript)

Chi tiết: [.claude/business/agent-runner.md](../business/agent-runner.md) · cấu trúc mã + chỗ thêm cái mới: [.claude/business/agent-runner-code.md](../business/agent-runner-code.md) · adapter CLI mới: [.claude/business/agent-runner-adapters.md](../business/agent-runner-adapters.md).

## Lệnh

- `cd agent-runner && bun run typecheck && bun test && bun run format:check` — bắt buộc pass trước khi commit (Biome: CI chặn; báo thiếu `@biomejs/cli-*` → `bun install --frozen-lockfile --force`, không bỏ qua bước này).
- **Agent chạy qua bộ điều phối không được sửa `agent-runner/`** (runner + hook pre-push chặn) — chỉ người / phiên tương tác sửa.
- `agents.yaml`, `data/` có token: không commit, không in ra.

## Quy tắc mã

- Trả dữ liệu có cấu trúc (`Finding`…), dựng chuỗi ở rìa (`cli.ts` / log); không so chuỗi `✘` / `⚠`.
- Request tới endpoint phụ OfficeHub chỉ qua `HubEndpoint` (không ném lỗi, trả `ok | invalid | denied | missing | error`).
- Rẽ nhánh theo loại job / mode / CLI chỉ ở registry; phiên CLI luôn qua `Sessions`; repo / nhánh / mode lấy từ `workspaceFor(agent, projectId)`.
- `runner.db` chỉ nâng cấp tiến, tương thích lùi (mỗi bước `MIGRATIONS` chỉ thêm cột / điền dữ liệu).
- Dữ liệu từ ngoài có kiểu ở biên (`hub/types.ts`), không `any` (trừ phần đọc stream-json của CLI).
- Hằng số nhịp / ngưỡng ở `policy.ts`; dừng giữa phiên → `RunnerStopped` → `store.requeue`.
- Phiên `claude` chạy với `--setting-sources user`: `.claude/settings.json` + hook của repo không áp cho bot; luật cho bot phải nằm trong AGENTS.md / prompt. Skill / subagent dự án nạp qua plugin theo job từ `origin/<base>` (`workspace/plugins.ts`, TEST-288) — không bật `--setting-sources project`.
- **Comment (luật 11)**: không viết comment (kể cả JSDoc). Chỉ giữ một dòng nêu bẫy / ràng buộc không hiển nhiên của thư viện, nền tảng ngoài (ghi rõ tên) hoặc URL tham chiếu ngoài; chỉ thị `biome-ignore`, `@ts-expect-error` vẫn dùng được. Lý do nghiệp vụ → `.claude/business/`, bẫy đã gặp → `pitfalls.md`, lý do thay đổi → commit. `bun scripts/check-comments.ts` phải pass.
