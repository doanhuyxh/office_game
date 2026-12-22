---
name: add-env-var
description: Thêm (hoặc đổi tên / bỏ) một biến môi trường OfficeHub — back-end `Section__Key` hoặc front-end `VITE_*` — đúng luật 6 AGENTS.md (Settings + ErrorMessage, .env.example, env*.md, compose, báo giá trị production). Dùng khi code mới cần cấu hình, khoá, URL dịch vụ ngoài.
argument-hint: "[Section__Key hoặc VITE_TEN — kèm mục đích]"
---

Biến: $ARGUMENTS

## 0. Chốt trước khi sửa

- Bí mật (khoá, mật khẩu, token)? → chỉ được là biến **back-end**. `VITE_*` lộ ra trình duyệt → cấm bí mật.
- Bắt buộc hay tuỳ chọn (có mặc định trong code)? Ưu tiên tuỳ chọn có mặc định an toàn để bản deploy cũ không chết khi thiếu biến.
- Admin cần sửa lúc chạy không (như S3 / SMTP ở Hệ thống → Cấu hình)? Có → hỏi người dùng, đó là cấu hình lưu DB, không chỉ `.env`.
- Chưa rõ → hỏi người dùng bằng câu hỏi có lựa chọn.
- **Không đọc / sửa `.env`** (và `frontend/.env`) khi người dùng chưa cho phép.

## 1. Back-end (`Section__Key` ↔ `Section:Key`)

1. Settings class: nhóm chung ở `backend/src/BuildingBlocks/OfficeHub.BuildingBlocks/Configuration/Settings.cs`; nhóm riêng một module đặt trong `Infrastructure/` của module đó. Mẫu:

   ```csharp
   public sealed class FooSettings
   {
       public const string Section = "Foo";
       [Required(ErrorMessage = "Thiếu Foo__ApiKey trong .env")] public string ApiKey { get; set; } = "";
       public int TimeoutSeconds { get; set; } = 30; // tuỳ chọn → có mặc định
   }
   ```

2. Đăng ký `services.AddValidatedOptions<FooSettings>(config, FooSettings.Section)` (ValidateOnStart) trong `Register()` của module hoặc host cần dùng; inject `IOptions<FooSettings>`. Không đọc `config["Foo:ApiKey"]` rải rác.
3. Biến dùng ở nhiều host (Api / Realtime / Mcp) → đăng ký ở từng host; giá trị phải giống nhau thì ghi rõ trong tài liệu.

## 2. Front-end (`VITE_*`)

- Khai báo trong `frontend/src/config/env.ts` (có mặc định `?? ''`, không comment — luật 11); code khác chỉ đọc qua `ENV` / hằng ở đó, không gọi `import.meta.env` trực tiếp.
- Thêm vào `frontend/.env.example`. Giá trị build production truyền qua build arg của `frontend/Dockerfile` / `infra/docker-compose.yml` → kiểm và thêm nếu cần.

## 3. Tài liệu + mẫu cấu hình (cùng commit)

- `.env.example` (gốc repo): đặt đúng nhóm `# ---------- … ----------`, dòng comment `[BẮT BUỘC]` / `[Tuỳ chọn]` + ý nghĩa + cách sinh giá trị (vd `openssl rand -base64 32`). Giá trị mẫu, **không** giá trị thật.
- Bảng biến: [env.md](../../architecture/env.md) (chung) · [env-services.md](../../architecture/env-services.md) (S3, SMTP, LiveKit, log, Chat…) · [env-internal.md](../../architecture/env-internal.md) (Facebook, Firebase, Realtime, MCP, token AI, biến compose) — chọn đúng file, giữ ≤ 8 KB.
- [commands.md](../../architecture/commands.md) nếu biến cần cho chạy dev.

## 4. Production / compose

- Api / Realtime / Mcp đọc `../.env` qua `env_file` trong `infra/docker-compose.yml` → biến thường **không** cần sửa compose. Chỉ sửa khi biến ghép từ biến khác (vd `ConnectionStrings__Default`) hoặc service không có `env_file` (backup, livekit).
- Biến **bắt buộc** mới → bản deploy sẽ không khởi động nếu server thiếu. Ghi trong bình luận việc: tên biến, giá trị gợi ý / cách sinh, phải thêm vào `.env` server **trước** khi deploy. Không tự sửa `.env` server.

## 5. Kiểm

- `/verify` (BE và / hoặc FE theo phía đã đổi).
- Chạy thử thiếu biến bắt buộc → app dừng với `Thiếu Foo__ApiKey trong .env` (nếu người dùng cho chạy dev).
- `grep -rn "Foo__\|Foo:" backend/src` → không còn chỗ đọc cấu hình ngoài Settings class.
