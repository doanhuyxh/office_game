# Agent-runner: bước của người theo dõi khi việc vào cột (job `follow`, TEST-180)

> Về [agent-runner.md](agent-runner.md) · loại tin: [agent-runner-events.md](agent-runner-events.md) · người theo dõi + cột "Đánh thức bot theo dõi" phía OfficeHub: [projects-task-followers.md](projects-task-followers.md) · lệnh ép SSH cho bot DevOps: `scripts/deploy-remote.sh` ([commands.md](../architecture/commands.md))

Chủ dự án chốt 2026-11-19: việc chỉ có **người làm** + **người theo dõi** (người review, DevOps… đều là người theo dõi). Việc vào cột có tick **"Đánh thức bot theo dõi"** → OfficeHub gửi tin `column_entered` cho mọi bot theo dõi (trừ người chuyển). Runner **không biết** bot phải làm gì ở cột đó: agent tự đọc hướng dẫn của cột (`columnGuide`, không có thì workGuide) + hướng dẫn chức vụ; cột không phải bước của vai trò mình thì dừng, không bình luận. Thay job `review` (TEST-167) + `deploy` (TEST-168) cũ — hai job đó viết cứng việc của từng vai trò.

Code: `src/jobs/follow.ts`, `src/prompt/follow.ts`, `checkFollow` / `actedOnTask` / `commitRefs` ở `src/validator.ts`, `prepareFollowWorktree` / `commitsMissingOnOrigin` ở `src/workspace/git.ts`.

## Nhận tin

- `parseWake`: `event` = `column_entered` → `kind: 'follow'`, cùng 4 trường như tin việc (`column_id`, `assignee_code` bị bỏ qua — runner hỏi lại `get_task`). Tin cũ `review_requested` / `task_done` (OfficeHub trước TEST-178) cũng thành `follow` → runner và máy chủ không phải nâng cấp cùng lúc.
- Khoá job **riêng từng agent** `<mã NV>:<id việc>` — không đụng job việc của người làm; nhiều bot cùng theo dõi một việc mỗi bot một job. Mức dùng AI / transcript báo lên OfficeHub loại `task` + id việc thật (`reportKind` / `taskIdOf` ở `store.ts`), hồ sơ tool MCP `task`.
- Job loại cũ `review` / `deploy` còn trong DB lúc nâng cấp → chạy bằng handler `follow` (`currentKind` ở `store.ts`); `report` vẫn hiện nhãn cũ cho lịch sử.
- Đang dự họp thì job chờ; tới lượt họp khi đang chạy `follow` → bỏ lượt như job việc.

## Kiểm tra lại (`checkFollow`, lúc nhận tin và ngay trước khi chạy)

`get_task`: đúng id / dự án, agent nằm trong `followers`, cột hiện tại của việc có `wakeFollowers` (máy chủ bỏ trường `false`). Bị bỏ theo dõi / việc đã sang cột khác → bỏ, chỉ log. Cột có chọn bot (`columns[].wakeBotIds` không rỗng, TEST-184) mà Id nhân viên của agent không nằm trong đó → bỏ, lý do "agent không nằm trong danh sách bot được đánh thức của cột" (TEST-185: tin tới trễ, hoặc danh sách bị đổi sau khi tin đã gửi); thiếu trường / mảng rỗng / sai kiểu = mọi bot theo dõi. Việc đã xong vẫn chạy được (cột hoàn thành có thể bật đánh thức). OfficeHub trước TEST-178 (không cột nào có trường `wakeFollowers`): `reviewerEmployeeId` tính như người theo dõi, cột `isReview` hoặc việc đã xong tính như cột đánh thức.

## Công cụ theo cấu hình agent (`toolsOf`, không theo loại việc)

| Agent | Nơi chạy | Phiên |
| --- | --- | --- |
| `worktree` | `{worktrees_dir}/{mã NV}/FOLLOW-{mã việc}` ở `origin/{base}` detached; đã có thì `checkout --force --detach origin/{base}` (bỏ thay đổi cũ) | `OFFICEHUB_READONLY=1` → hook pre-push chặn mọi push; agent tự lấy code người làm (`gh pr checkout <số> --detach`, hoặc `git fetch origin <nhánh>` + checkout `FETCH_HEAD`). Hợp với review code |
| `review` | thư mục review riêng (bản clone, dùng lại cho mọi việc): runner fetch, `reset --hard`, `clean` (giữ cache build), checkout commit mới nhất trong bình luận | như `worktree`, không tạo worktree theo việc — [agent-runner-follow-review.md](agent-runner-follow-review.md) |
| `none` + `builtin_tools` | thư mục trống của việc (`workspaces.none`) | có shell, không repo. Hợp với deploy (ssh / gh theo hướng dẫn) |
| `none` | như trên | chỉ tool MCP (`--tools ""`). Hợp với bot nghiệp vụ (xem tệp, tài liệu, số liệu) |
| `in_place` | — | bỏ job + bình luận "KHÔNG chạy bước theo dõi" (workspace thật của máy) |

Nối phiên theo quy tắc chung (≤ 10 phút + còn transcript, cùng thư mục). Runner không publish (không push / PR). Văn phòng 3D: đang làm → rảnh / lỗi như việc.

## Chờ commit của người làm có trên origin (TEST-225)

Agent `worktree`: trước khi tạo worktree, runner chờ các commit ghi trong bình luận của việc có trên origin (tối đa 180 giây) — [agent-runner-follow-commits.md](agent-runner-follow-commits.md).

## Prompt và sau phiên

Chi tiết (prompt `prompt/follow.ts`, bình luận chi phí `actedOnTask`): [agent-runner-follow-prompt.md](agent-runner-follow-prompt.md).

## Lệnh cần có trên máy (`executor.required_bins`)

Danh sách tên lệnh (hoặc đường dẫn tuyệt đối) mà hướng dẫn bảo agent chạy, vd `[ssh, gh, curl]` cho bot DevOps. `doctor` / lúc khởi động tìm trong **PATH của agent** (env riêng, không phải PATH runner) — thiếu → ✘, agent tắt. Không khai báo = không kiểm tra.

## Dự án nhiều repo

Worktree theo dõi cho mọi repo dưới `FOLLOW-<việc>/`, chờ commit theo mọi repo — [agent-runner-multi-repo.md](agent-runner-multi-repo.md) (TEST-271).

## Test

`tests/flow.test.ts`: worktree (không theo dõi / cột không đánh thức / cột chọn bot khác → bỏ; worktree `FOLLOW-`, không push / PR, hook chặn push khi `OFFICEHUB_READONLY`, lần sau đưa về origin/main; agent có bình luận mới → bình luận chi phí, không có → không bình luận nhưng vẫn ghi chi phí), none + builtin_tools (cột hoàn thành không tick → bỏ; prompt có shell), none chỉ MCP (chạy được), in_place (bình luận lý do, không chạy CLI), job `deploy` cũ trong hàng đợi → handler follow, commit trong bình luận chưa có trên origin → chưa chạy CLI, push lên thì chạy, hết trần vẫn chạy (TEST-225), `required_bins` thiếu → agent tắt. `validator.test.ts` (`parseWake` column_entered + tin cũ, `checkFollow` cả máy chủ cũ + `wakeBotIds`, `actedOnTask`, `commitRefs`), `prompt.test.ts` (thứ tự đọc `get_task` → `columnGuide` trước `get_project`, prompt theo 3 loại công cụ, phiên nối tiếp).
