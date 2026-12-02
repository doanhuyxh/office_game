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

## Mode in_place (TEST-270)

Chủ dự án chốt 2026-12-01: **chủ dự án tự giữ mọi repo sạch và cùng tên nhánh** — runner chỉ kiểm tra rồi từ chối, không tự đổi nhánh / dọn.

- **Nơi làm:** CLI chạy ở **thư mục cha chung** của các repo (prompt liệt kê thư mục con = tên thư mục của `path`). Các `path` không chung thư mục cha → lỗi cấu hình (không gom bằng symlink). Dự án một repo: CLI chạy ngay trong repo như cũ.
- `doctor`: thư mục cha không được là / nằm trong repo git; `.env*` ở thư mục cha và ở gốc **từng repo** → dự án tắt (trừ `allow_env_files: true`). Mỗi repo vẫn gỡ hook cũ của runner, cảnh báo nhánh / bẩn như một repo.
- **Trước phiên** (`prepareInPlace` từng repo, ghi `startHead` từng repo) — từ chối cả việc (job `skipped`, bình luận "KHÔNG chạy: repo <tên>: …") khi một repo còn thay đổi chưa commit (kể cả file mới), detached HEAD, đang ở main / master / nhánh base (trừ `allow_base_branch`); hoặc **các repo không cùng tên nhánh** ("các repo không cùng tên nhánh (be: x, fe: y)").
- **Sau phiên:** từng repo có commit mới → `git push origin <nhánh>` (không `--force`); không push khi repo đó bị đổi nhánh / chạm `agent-runner/` / push lỗi — repo khác vẫn push.
- **Bình luận:** `be: 2 commit mới trên nhánh \`feat-x\` (đã push lên origin): … · fe: 1 commit mới … (⚠ CHƯA push — git push lỗi: …) · app: không đổi`.
- Bot theo dõi vẫn không dùng được in_place (cần worktree / none) như một repo.

## Bot theo dõi, chờ commit, dọn dẹp (TEST-271)

- **Job theo dõi** (agent mode worktree): worktree TẠM chỉ đọc `FOLLOW-<việc>/{tên repo}/` cho MỌI repo (detached ở `origin/<base>`), CLI chạy ở thư mục cha; hook chặn push cài cho từng repo. Thư mục `FOLLOW-<việc>` đang là worktree cũ (từng khai một repo) → "KHÔNG chạy bước theo dõi: không tạo được worktree" kèm cách gỡ. Prompt (`followPrompt` `repos`): liệt kê thư mục con, tìm PR / commit ở mọi repo, lấy code trong đúng thư mục con, đọc `AGENTS.md` / `CLAUDE.md` từng repo, build / test theo repo có thay đổi.
- **Chờ commit có trên origin** (TEST-225, `commitsMissingInRepos`): fetch từng repo; hash có trên origin của **bất kỳ** repo nào là đủ — chỉ chờ khi còn hash chưa thấy ở repo nào. Nhịp 10 giây, trần 180 giây như cũ; fetch lỗi ở một repo → không chờ.
- **Dọn dẹp** (`core/cleanup.ts`, TEST-247): thư mục việc chứa worktree con (`childWorktrees`) → xét từng repo (`worktreeLeftovers`): một repo còn thay đổi chưa commit / commit chưa có trên origin → **giữ cả việc** (`GIỮ … repo fe: 1 commit chưa có trên origin`). Đạt → gỡ từng worktree con + nhánh local của việc ở từng repo, rồi xoá thư mục cha. `cleanup --dry-run` in `(repo: app, be, fe)` sau thư mục.
- Dự án một repo: theo dõi / chờ commit / dọn dẹp giữ nguyên như trước.

## Test

`config.test.ts` "TEST-268" (repos hợp lệ / sai, in_place theo path, `repo` đơn quy đổi) · `multi-repo.test.ts` (origin bare cho từng repo, CLI giả commit theo file `plans/<mã việc>`): doctor 3 repo, worktree (chỉ FE / BE + FE / máy mới), in_place (chỉ BE push, FE bẩn, APP khác nhánh, push FE lỗi, `.env` repo con / thư mục cha), theo dõi (worktree chỉ đọc 3 repo, chờ FE push, push bị chặn) + dọn dẹp (FE chưa push → giữ cả việc, push xong → gỡ hết) · `config.test.ts` "TEST-270" (in_place khác thư mục cha).
