# Agent-runner: skill + subagent riêng của dự án (TEST-288)

> Phần của [agent-runner-executor.md](agent-runner-executor.md) — phiên `claude` nạp `.claude/skills` + `.claude/agents` của repo dự án qua plugin dựng theo job.

## Vì sao

Phiên `claude` chạy với `--setting-sources user` → CLI không nạp `.claude/` của repo (settings.json có hook / luật "hỏi" làm bot chạy không người bị chặn, bot tự sửa được file đó). Không dùng `--plugin-dir` cố định trong `extra_args` vì một bot làm nhiều dự án, mỗi dự án bộ skill riêng.

## Cách làm

- Mỗi phiên **có công cụ của CLI** (việc worktree / in_place, theo dõi / review) của adapter có `caps.plugins` (chỉ `claude`): với **từng repo của dự án của job** (mọi dự án trong `agents[].projects`, không riêng TEST), runner lấy `.claude/skills` + `.claude/agents` (+ `.claude/commands` nếu bật) ở **`origin/<base_branch>`** bằng `git archive` — không lấy thư mục bot đang sửa (skill / agent khai được `hooks`; commit local chưa lên origin không có tác dụng).
- Ghi vào `{data_dir}/jobs/{id}/plugins/<tên repo>/` + `.claude-plugin/plugin.json` (`name` = tên repo trong cấu hình) do runner tự viết; không bao giờ chép `settings.json`, `hooks/`, `.mcp.json` của repo. Thư mục `plugins/` xoá khi job xong (cùng `prompt.md`, `mcp.json`).
- Adapter thêm `--plugin-dir <thư mục>` cho từng plugin, vẫn `--setting-sources user` (skill chung ở HOME vẫn nạp). CLI gắn tiền tố tên repo: `office_game:wiki-docs`, `office_game:new-feature`; dự án nhiều repo → `be:…`, `fe:…` — không đè nhau.
- Repo không có thư mục nào cần lấy / chưa có `origin/<base>` / git lỗi → bỏ repo đó (log `không nạp skill dự án của repo`), phiên vẫn chạy.
- **Không nạp**: chat, họp, mode `none` (phiên `noBuiltinTools`); adapter khác `claude`.

## Cấu hình (`workspace`, cấp agent hoặc từng mục `projects[]`)

| Cờ | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `project_skills` | `true` | Nạp skill + subagent của dự án |
| `project_commands` | `false` | Nạp cả `.claude/commands` — tắt để `/commit`, `/officehub-update` không chồng luồng commit / chuyển trạng thái của runner |

Hai cờ chỉ dùng với mode worktree / in_place / review (mode `none` → lỗi cấu hình).

## `doctor`

Agent `claude`, mỗi dự án còn bật: dựng thử vào thư mục tạm (cùng code lúc chạy job) rồi in `✔ (dự án X): nạp từ origin/main của repo office_game — skill (8): … · subagent (2): …`; repo không có gì để nạp → `⚠` (không tắt dự án). `project_skills: false` → dòng ✔ ghi không nạp.

## Mã

`workspace/plugins.ts` (`buildProjectPlugins`, `pluginNames`) · `core/session.ts` (`Sessions.projectPlugins` → `ExecContext.pluginDirs`) · `executor/adapters/claude/index.ts` (`--plugin-dir`) · `doctor/agent.ts` (`checkProjectPlugins`) · test `tests/plugins.test.ts`.
