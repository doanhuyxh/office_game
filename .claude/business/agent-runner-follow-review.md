# Agent-runner: workspace `review` — một thư mục review riêng cho bot review

> Về [agent-runner-follow.md](agent-runner-follow.md) · mode workspace khác: [agent-runner-workspace.md](agent-runner-workspace.md) · dọn dẹp: [agent-runner-cleanup.md](agent-runner-cleanup.md)

Vấn đề: bot review chạy mode `worktree` tạo `{worktrees_dir}/{mã NV}/FOLLOW-{mã việc}` cho **mỗi** việc. Mỗi worktree có `node_modules`, `bin/obj`, file e2e riêng (vài trăm MB tới vài GB) và chỉ được dọn khi việc sang Xong, nên nhiều việc chờ Deploy là ổ đầy. Chủ dự án chốt 2026-12-10: bot review dùng **một thư mục review riêng** (bản clone độc lập, không dùng chung kho git với thư mục code), chuyển commit bằng hash.

Code: `src/workspace/review.ts` (strategy), `prepareReviewDir` / `newestCommit` / `REVIEW_KEEP` ở `src/workspace/git.ts`, nhánh `review` trong `src/jobs/follow.ts`, `reviewLine` + `REVIEW_DIR_RULE` ở `src/prompt/follow.ts`, `checkReviewDir` ở `src/doctor/agent.ts`.

## Cấu hình

```yaml
- employee_code: NV011
  projects:
    - project: TEST
      repo: /srv/agents/NV011/office_game_review   # git clone <origin> — KHÔNG phải git worktree
  workspace:
    mode: review
    # allow_env_files: true                       # chỉ khi thư mục review có .env (CLI đọc được)
```

- `mode: review` khai ở cấp agent hoặc từng mục `projects`. `builtin_tools` không dùng được (lỗi cấu hình).
- Repo của workspace review **không được** dùng chung với agent / dự án khác (như `in_place`) — runner `reset --hard` + `clean` nó trước mỗi phiên.
- Dự án nhiều repo: mọi repo nằm chung một thư mục cha (CLI chạy ở thư mục cha, như `in_place`).
- Việc **giao làm** cho agent mode `review` → bỏ job, bình luận "KHÔNG chạy: agent dùng workspace review…".

## `doctor`

- Đường dẫn là gốc repo, có remote `origin`, `.git` là **thư mục** (git worktree → ✘, cần bản clone riêng).
- `.env*` ở gốc mà không bật `allow_env_files` → ✘ (giống `in_place`).
- Nhánh gốc có trên origin; cài hook pre-push + commit-msg. Không đòi danh tính git (bot review không commit).

## Mỗi phiên theo dõi

1. Như mode `worktree`: kiểm tra việc (`checkFollow`), cài hook, chờ commit trong bình luận có trên origin (TEST-225).
2. `prepareReviewDir` cho từng repo: `fetch --prune origin` → `reset --hard` → `clean -ffdx` **giữ** `node_modules`, `bin`, `obj`, `.env`, `.env.*` (cache build dùng lại; khớp mọi cấp thư mục) → `checkout --force --detach` commit **mới nhất** (theo ngày commit) trong các hash bình luận của việc (`commitRefs`) có trong repo; không hash nào dùng được → `origin/{base}`.
3. Prompt ghi thư mục review riêng, ref đã checkout (hash ngắn hoặc `origin/main`; nhiều repo `be: abc1234, fe: def5678 (origin/main)`), cách đổi commit (`git checkout --detach <hash>`, `gh pr checkout --detach`), quy tắc không xoá cache / không tự `git clean` / dọn docker tạm.
4. Phiên chạy `OFFICEHUB_READONLY=1` (hook chặn push), không publish.

Không chạy chồng: store chỉ cho mỗi agent một job `running` một lúc (`claimNext`), và cấu hình cấm dùng chung repo → không cần khoá riêng.

## Bước 7 của prompt (mọi mode theo dõi)

Ngay trước `update_task_status`, agent phải `get_task` lại; việc đã rời trạng thái lúc bắt đầu (người làm kéo về sửa…) → không chuyển, bình luận ghi kết quả ứng với commit nào. Lý do: TEST-284 — phiên review cũ chuyển việc từ "Đang làm" sang Deploy sau khi người làm đã kéo việc về.

## Dọn dẹp

Thư mục review nằm ngoài `worktrees_dir` → bộ dọn coi là thư mục dùng chung: **không xoá thư mục**, chỉ xoá transcript của đúng phiên (`sessionPaths`). Các `FOLLOW-*` cũ của agent trước khi đổi mode vẫn dọn theo luật cũ (`bun src/cli.ts cleanup --agent <mã>`).

## Test

`tests/flow.test.ts` "workspace review": doctor không ✘; checkout đúng hash ngắn trong bình luận, không tạo `FOLLOW-`; lần sau rác + file sửa tay bị xoá, `node_modules` / `bin` còn, không hash → `origin/main`; hai job theo dõi không chạy chồng; việc giao làm → `skipped` + bình luận. `tests/config.test.ts`: dùng chung repo, `builtin_tools`, nhiều repo khác thư mục cha, mode sai.
