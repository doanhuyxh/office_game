# Script E2E (`scripts/dev/`)

> Chạy từ gốc repo. `TEST_PASSWORD` = mật khẩu trong `account.txt`. Về [progress.md](progress.md) · lệnh chung [commands.md](commands.md).
>
> **S3 thật** (TEST-156): Api tạm của script ghi file lên bucket thật phải chạy với **`S3__KeyPrefix=e2e/`** → file thử nằm dưới `e2e/files/…`, không lẫn `officehub/files/…` của dữ liệu thật, dọn một lần theo prefix. `chat-e2e.ts` / `bot-chat-e2e.ts` dừng ngay nếu link S3 không ở đó (`s3-e2e-guard.ts`). Không cần bucket thật thì dùng S3 tạm RustFS như `agent-image-exchange-e2e.ts`.

**Tìm một script**: `grep -rn "<tên-script>" .claude/architecture/e2e/` — mỗi script một dòng trong file nhóm dưới đây. Script mới → thêm dòng vào file nhóm (file > 8 KB thì mở `<nhóm>-<n+1>.md` và thêm vào bảng này).

| Nhóm | File | Số script |
| --- | --- | --- |
| Dự án, công việc, sổ tay | [e2e/projects.md](e2e/projects.md) | 9 |
| Dự án, công việc, sổ tay (phần 2) | [e2e/projects-2.md](e2e/projects-2.md) | 8 |
| Dự án, công việc, sổ tay (phần 3) | [e2e/projects-3.md](e2e/projects-3.md) | 10 |
| Dự án, công việc, sổ tay (phần 4) | [e2e/projects-4.md](e2e/projects-4.md) | 9 |
| Dự án, công việc, sổ tay (phần 5) | [e2e/projects-5.md](e2e/projects-5.md) | 11 |
| Dự án, công việc, sổ tay (phần 6) | [e2e/projects-6.md](e2e/projects-6.md) | 1 |
| Bot / agent trong 3D, họp agent, đội agent | [e2e/bots.md](e2e/bots.md) | 7 |
| Bot / agent trong 3D, họp agent, đội agent (phần 2) | [e2e/bots-2.md](e2e/bots-2.md) | 6 |
| Bot / agent trong 3D, họp agent, đội agent (phần 3) | [e2e/bots-3.md](e2e/bots-3.md) | 3 |
| Kết nối AI (MCP, OAuth), mức dùng AI, transcript, giám sát, Telegram | [e2e/ai.md](e2e/ai.md) | 10 |
| Kết nối AI (MCP, OAuth), mức dùng AI, transcript, giám sát, Telegram (phần 2) | [e2e/ai-2.md](e2e/ai-2.md) | 7 |
| Văn phòng 3D, voice, chat, bảng tin, @nhắc | [e2e/office-chat.md](e2e/office-chat.md) | 11 |
| Văn phòng 3D, voice, chat, bảng tin, @nhắc (phần 2) | [e2e/office-chat-2.md](e2e/office-chat-2.md) | 6 |
| Tài liệu, tài sản, MXH, kinh doanh, tài chính | [e2e/business.md](e2e/business.md) | 7 |
| Tài liệu, tài sản, MXH, kinh doanh, tài chính (phần 2) | [e2e/business-2.md](e2e/business-2.md) | 7 |
| Tài liệu, tài sản, MXH, kinh doanh, tài chính (phần 3) — YouTube, webhook khách hàng | [e2e/business-3.md](e2e/business-3.md) | 3 |
| Nhân sự, tài khoản / 2FA, hệ thống, bảo mật, hiệu năng, seed | [e2e/hr-system.md](e2e/hr-system.md) | 15 |
| Nhân sự, tài khoản / 2FA, hệ thống, bảo mật, hiệu năng, seed (phần 2) | [e2e/hr-system-2.md](e2e/hr-system-2.md) | 10 |
| Nhân sự, tài khoản / 2FA, hệ thống, bảo mật, hiệu năng, seed (phần 3) | [e2e/hr-system-3.md](e2e/hr-system-3.md) | 8 |
| Nhân sự, tài khoản / 2FA, hệ thống, bảo mật, hiệu năng, seed (phần 4) | [e2e/hr-system-4.md](e2e/hr-system-4.md) | 1 |
| Dựng môi trường: DB dev riêng, DB tạm (Postgres docker), Mailpit, lệnh dựng Api / Mcp / nginx / Vite cho `ai-usage-flow-e2e.ts`, `mcp-profiles-e2e.ts`… · admin / HR bắt buộc 2FA khi đăng nhập trong script | [e2e/setup.md](e2e/setup.md) | — |
