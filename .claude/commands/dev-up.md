---
description: Dựng môi trường dev OfficeHub (hạ tầng phụ + Api / Realtime / Mcp + Vite) và kiểm tra sống.
argument-hint: "[api | rt | mcp | web | all — mặc định all]"
---

Dựng dev: $ARGUMENTS (trống = tất cả). Lệnh gốc: [.claude/architecture/commands.md](../architecture/commands.md) mục "Chạy dev".

1. Cần `.env` ở gốc repo — KHÔNG đọc / in / sửa nội dung (luật 6). Thiếu → báo người dùng `cp .env.example .env` và điền; dừng.
2. Hạ tầng phụ (Postgres dev + S3 thật nằm ngoài, không bật container): `docker compose --env-file .env -f infra/docker-compose.dev.yml up -d mailpit seq livekit`.
3. Mỗi tiến trình chạy nền (`run_in_background`), từ `backend/`:
   - `api`: `dotnet run --project src/OfficeHub.Api` (:5080)
   - `rt`: `dotnet run --project src/OfficeHub.Realtime` (:5090)
   - `mcp`: `dotnet run --project src/OfficeHub.Mcp` (:5100) — chỉ khi chọn `mcp` / `all`
   - `web`: từ `frontend/`: `bun run dev` (:5173; `bun install` trước nếu thiếu `node_modules`)
   Cổng đã có tiến trình nghe (`lsof -iTCP:<cổng> -sTCP:LISTEN`) → coi như đang chạy, không mở trùng.
4. Kiểm sống (chờ tới khi lên, tối đa ~60 s mỗi dịch vụ):
   - `curl -fsS -o /dev/null -w '%{http_code}' http://localhost:5080/scalar` → 200
   - `curl -fsS -o /dev/null -w '%{http_code}' http://localhost:5173/` → 200
   - Realtime / Mcp: cổng đang nghe.
5. Lỗi → đọc log tiến trình nền, tìm nguyên nhân gốc, sửa code / cấu hình (không sửa `.env` thay người dùng; thiếu biến → báo tên biến theo `ErrorMessage`).
6. Báo: dịch vụ nào chạy, URL (web :5173, API :5080/scalar, Mailpit :8025, Seq :5341), tài khoản thử xem [progress.md](../architecture/progress.md). KHÔNG chạy gì trỏ vào DB production.
