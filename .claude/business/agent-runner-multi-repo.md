# Agent-runner: dự án nhiều repo (`repos` — BE / FE / APP, TEST-268..271)

> Về [agent-runner-projects.md](agent-runner-projects.md) (một agent nhiều dự án) · mode workspace: [agent-runner-workspace.md](agent-runner-workspace.md)

Một dự án code có thể gồm nhiều repo git riêng (BE, FE, APP). Chủ dự án chốt 2026-12-01: **một việc dùng cả các repo của dự án**, agent tự xem việc cần sửa repo nào; repo nào có commit thì runner push repo đó. Áp dụng cho cả `worktree` lẫn `in_place`.

## Cấu hình (TEST-268)

```yaml
projects:
  - project: SHOP
    base_branch: develop          # dùng chung MỌI repo của dự án
    repos:                        # thay cho `repo`
      - { name: be,  path: /srv/agents/NV120/shop/be }
      - { name: fe,  path: /srv/agents/NV120/shop/fe }
      - { name: app, path: /srv/agents/NV120/shop/app }
```

- `name`: chữ thường, số, `-`, không trùng trong mục. `path`: tuyệt đối, không trùng trong mục, ngoài `worktrees_dir`.
- **Một tên nhánh gốc cho mọi repo** — không có `base_branch` riêng từng repo.
- Khai cả `repo` lẫn `repos`, `repos` rỗng / không phải danh sách → lỗi cấu hình.
- **Tương thích:** `repo` đơn = `repos: [{ name: <tên thư mục>, path: repo }]`. Dự án **một repo** (khai kiểu nào cũng vậy) chạy y như trước: đường dẫn worktree, prompt, bình luận, phạm vi dòng `doctor`. `multiRepo(place)` (`config.ts`) = khai > 1 repo.
- `ProjectWorkspace.repos: ProjectRepo[]` (`{ name, path }`) thay `repo`; mode none → `[]`.
- in_place không dùng chung repo: xét trên **từng path** của mọi cặp (agent, dự án).
- Hook pre-push: `repoBaseBranches(config, path)` gom nhánh gốc của mọi nơi có repo ở path đó.

## `doctor` / khởi động

- `checkRepoWorkspace` chạy cho **từng repo** (origin, nhánh gốc, danh tính commit, gitignore, hook, `.env` với in_place, cảnh báo đang ở main). Phạm vi dòng: `(dự án <mã> · <tên repo>)` khi nhiều repo, `(dự án <mã>)` khi một repo.
- **Một repo lỗi → cả dự án tắt** (⚠, `problem` = `repo <tên>: <lý do>`) vì việc có thể cần đúng repo đó; các repo sau của dự án không kiểm nữa. Dự án khác vẫn chạy.
- `gh auth status` chạy ở repo đầu tiên của dự án worktree đầu tiên còn bật.

## Mode worktree (TEST-269)

- **Nơi làm:** `{worktrees_dir}/{NV}/{việc}/` là thư mục cha (KHÔNG phải repo), mỗi repo một worktree con `{tên repo}/`, cùng nhánh `agent/<nv>/<việc>` tách từ `origin/<base_branch>`. CLI chạy ở thư mục cha → đường dẫn transcript / nối phiên ổn định theo việc; activity "File đã sửa" tự có tiền tố `be/…`. Dự án một repo giữ đường dẫn cũ (`{NV}/{việc}` là worktree).
- `prepareWorktree(…, sub)` theo từng repo: worktree có sẵn → dùng lại; nhánh có ở local / origin → lấy lại (máy mới chỉ lấy ở repo đã push); chưa có → nhánh mới từ base. `hasHistory` = repo nào có dấu việc cũ → prompt "ĐÃ TỪNG LÀM".
- Thư mục việc đang là worktree cũ (dự án từng khai một repo) → `WorkspaceRefused` (bình luận "KHÔNG chạy", gỡ worktree rồi giao lại).
- Hook pre-push / commit-msg cài + kiểm tra cho từng repo trước job.
- **Prompt** (`prompt/worktree.ts` `multiRepoStep`): liệt kê thư mục con; đọc `AGENTS.md` / `CLAUDE.md` của từng repo trước khi sửa repo đó; chỉ commit trong repo cần đổi, mỗi repo commit riêng; build / test theo từng repo; làm tiếp thì xem `git log` / `git diff` từng repo.
- **Sau phiên:** từng repo có commit hơn base → push + PR (thân PR ghi thứ tự merge theo thứ tự khai: `be → fe → app`, backend trước); ≥ 2 PR → sửa thân PR dẫn link các PR khác (`gh pr edit`, lỗi chỉ log). Repo không commit → không push / PR. Repo chạm `agent-runner/` → không push repo đó. Một repo lỗi không chặn repo khác.
- **Bình luận kết quả:** không có dòng `PR:` riêng; một dòng `be: PR <link> (3 commit) · fe: ⚠ Không push / tạo được PR (1 commit): <lỗi> · app: không đổi`. `Published.prUrls` = mọi PR (ghi vào `jobs.pr_url`, cách nhau dấu cách).

## Mode in_place, bot theo dõi, dọn dẹp (TEST-270, TEST-271)

Chi tiết: [agent-runner-multi-repo-inplace.md](agent-runner-multi-repo-inplace.md).

## Test

`config.test.ts` "TEST-268" (repos hợp lệ / sai, in_place theo path, `repo` đơn quy đổi) · `multi-repo.test.ts` (origin bare cho từng repo, CLI giả commit theo file `plans/<mã việc>`): doctor 3 repo, worktree (chỉ FE / BE + FE / máy mới), in_place (chỉ BE push, FE bẩn, APP khác nhánh, push FE lỗi, `.env` repo con / thư mục cha), theo dõi (worktree chỉ đọc 3 repo, chờ FE push, push bị chặn) + dọn dẹp (FE chưa push → giữ cả việc, push xong → gỡ hết) · `config.test.ts` "TEST-270" (in_place khác thư mục cha).
