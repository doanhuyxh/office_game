# Agent-runner: giao diện web cục bộ (TEST-296)

> Phần của [agent-runner.md](agent-runner.md). Thiết kế: `docs/design/agent-runner-ui.md` + bản demo đã duyệt `docs/design/agent-runner-demo.html`.

## Mở

| Lệnh | Chế độ |
| --- | --- |
| `start --ui [--port 7420]` | `live`: runner chạy bình thường + giao diện — thêm tạm dừng nhận job, dừng / huỷ job, chạy ngay một việc, dòng sự kiện trực tiếp, áp dụng cấu hình (khởi động lại) |
| `ui [--port 7420]` | `config`: runner KHÔNG chạy trong tiến trình này — sửa `agents.yaml`, doctor, lịch sử job, chi phí, gửi mức dùng AI, dọn dẹp. Lưu cấu hình → đọc lại ngay |

Chỉ nghe `127.0.0.1:<port>` (mặc định 7420). Máy chủ từ xa: `ssh -L 7420:127.0.0.1:7420 <máy>` rồi mở `http://127.0.0.1:7420`.
`ui` đọc chung `runner.db` với dịch vụ đang chạy (nếu có): job / chi phí là dữ liệu thật; sửa cấu hình ở `ui` thì dịch vụ phải khởi động lại mới áp dụng.

## Bảo vệ

- `Host` phải là `127.0.0.1:<port>` / `localhost:<port>` (chặn DNS rebinding) → khác thì 403.
- Request ghi (khác GET) phải có header `X-Runner-UI: 1` và `Origin` (nếu có) đúng địa chỉ trên — trang web lạ không gửi được (không có CORS).
- Không API nào trả token: chỉ `hasToken` / `hasTelegramToken`; form để trống = giữ token cũ, nhập = thay. Log / sự kiện đã che bí mật (`redact` + `mask`).
- Trang: CSP chỉ cho script / style nội tuyến + font Google, `frame-ancestors 'none'`.

## Tab

| Tab | Dữ liệu |
| --- | --- |
| Tổng quan | Phiên đang chạy / tối đa, job chờ, xong hôm nay, chi phí hôm nay (ngày giờ VN); thẻ agent (chạy / rảnh / tắt + lý do / chưa chạy); 10 job gần nhất |
| Job | `runner.db` lọc agent / trạng thái / loại / mã việc, phân trang 20; Dừng (job đang chạy → huỷ phiên CLI, job `skipped` "dừng từ giao diện web"), Huỷ (job chờ → `skipped`); chi tiết: phiên (nhánh, thư mục chạy), `activity.log`, sự kiện còn trong bộ nhớ; Chạy ngay = hỏi `get_task` rồi `accept` như tin đánh thức; agent hết hạn mức AI → thẻ Tổng quan có nút Chạy lại ngay (`POST /api/lift-limit`, [agent-runner-usage-limit.md](agent-runner-usage-limit.md)); Đồng bộ việc (`POST /api/sync-tasks`, chỉ `live`) = hỏi lại `list_my_tasks` của mọi agent đang bật, xếp việc cần làm / làm dở như [bắt bù lúc khởi động](agent-runner-startup.md) |
| Trực tiếp | Sự kiện phiên CLI (cùng dữ liệu đã che gửi văn phòng 3D, có cả khi `activity_stream: false`) + log runner qua SSE `/api/live/stream`; vòng đệm 400 sự kiện / 300 dòng log, mất khi tắt runner |
| Nhân sự / Dự án / Runner | Sửa `agents.yaml` (xem dưới) |
| Doctor | Chạy `checkAgents` trên runner TẠM dựng từ file đang lưu (không bật / tắt agent của runner đang chạy); hỏi tiến độ mỗi 0,7 giây |
| Chi phí | 1 / 7 / 30 ngày: tổng, số phiên, token, tỉ lệ đọc cache; cột theo ngày (giờ VN) × agent; bảng theo agent / loại / model; "Gửi" = `usage push` mọi agent |
| Dọn dẹp | `cleanup --dry-run` (xem trước) rồi xác nhận mới dọn thật |

## Sửa `agents.yaml`

- Sửa trên bản YAML thô: khoá giao diện không biết (`executor.args`, `workspace.builtin_tools`, `light`…) giữ nguyên. Giá trị mặc định → bỏ khoá.
- Kiểm bằng `parseConfig` trước khi ghi; lỗi → 400 + danh sách lỗi, không ghi gì.
- Ghi: sao lưu `agents.yaml.bak-YYYYMMDD-HHMMSS` (chmod 600) → ghi file tạm → đổi tên; file mới chmod 600. Ghi bằng `Bun.YAML.stringify` nên **mất chú thích** — bản sao lưu còn.
- Thêm agent có repo phải khai dự án đầu tiên (`projects` bắt buộc); mode `none` thì không. Dự án: một repo (`repo`) hoặc nhiều repo (`repos`), mode trống = theo agent.
- "Kiểm tra" trên form Nhân sự: đọc bản nháp (chưa lưu) rồi chạy doctor riêng agent đó (Telegram, không chạy thử model).
- Áp dụng (chế độ `live`, dải vàng khi file đổi sau lúc khởi động): `idle` = ngừng nhận job, chờ phiên đang chạy xong; `now` = dừng phiên (job về hàng đợi). Rồi khởi động lại: dưới systemd (`INVOCATION_ID`) thoát mã 75 → `Restart=on-failure` chạy lại; chạy tay → chạy lại chính lệnh trong cùng terminal.

## Mã

`src/ui/server.ts` (`UiServer`: định tuyến, bảo vệ, SSE) · `src/ui/config-file.ts` (xem / sửa / kiểm / ghi YAML) · `src/ui/views.ts` (đổi Store / Runner sang dữ liệu trang, giờ VN) · `src/ui/page.html` (một file, không thư viện; `import … with { type: 'text' }` → nhúng vào bản build) · `src/core/live.ts` (`LiveFeed`) · `log.ts` `addLogSink` · `commands/ui.ts`. Test: `tests/ui.test.ts`.

## Chọn model (form Nhân sự → CLI)

Ô Model là danh sách theo adapter + file chạy, nạp lại khi đổi adapter / đường dẫn / HOME / env_file: `POST /api/models { kind, bin, home?, envFile? }` chạy CLI với đúng env của agent (`executor/models.ts`, hạn 30 giây). Codex `debug models` (chỉ model `visibility = list`), Cursor `models`, Antigravity `models`; Claude Code không có lệnh liệt kê → danh sách cố định trong adapter (thêm model mới phải sửa ở đó); `custom` không liệt kê. Lỗi (chưa đăng nhập, sai đường dẫn) hiện dưới ô; luôn chọn được "mặc định của CLI" hoặc nhập tên khác, model đang lưu không bị mất.
