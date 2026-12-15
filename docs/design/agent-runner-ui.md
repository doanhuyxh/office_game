# Design spec: giao diện agent-runner (bảng điều khiển cục bộ)

Spec để vẽ preview trên Stitch. Trang web tĩnh, nhiều tab, chạy ở `http://127.0.0.1:7420`, mở bằng `start --ui` hoặc `ui`.
Người dùng: quản trị viên / dev vận hành runner (1–5 người), dùng trên laptop màn hình rộng. Ngôn ngữ giao diện: **tiếng Việt**.

## 1. Phong cách

- Giống OfficeHub (shadcn/ui + Tailwind): gọn, nhiều thông tin, kiểu bảng điều khiển kỹ thuật, không trang trí.
- Font: **Be Vietnam Pro** (dự phòng Inter); số / mã / log: **JetBrains Mono**.
- Bo góc 10 px (thẻ), 8 px (nút, ô nhập). Viền 1 px, bóng rất nhẹ. Mật độ vừa: hàng bảng cao 40 px.
- Có sáng / tối (nút chuyển ở thanh trên). Preview vẽ **chế độ sáng**, thêm 1 màn tối cho tab Trực tiếp.

| Token | Sáng | Tối |
| --- | --- | --- |
| Nền | `#ffffff` | `#171717` |
| Thẻ | `#ffffff` | `#1f1f1f` |
| Nền phụ (muted) | `#f5f5f5` | `#262626` |
| Chữ | `#0a0a0a` | `#f5f5f5` |
| Chữ phụ | `#404040` | `#c4c4c4` |
| Viền | `#d4d4d4` | `#3a3a3a` |
| Chính (primary) | `#1f3a68` (xanh navy) | `#9db8e8` |
| Thành công | `#007a55` | `#34d399` |
| Cảnh báo | `#bb4d00` | `#facc15` |
| Lỗi | `#e7000b` | `#f87171` |

Trạng thái job (badge bo tròn, chữ nhỏ): `Đang chạy` xanh navy có chấm nhấp nháy · `Đang chờ` xám · `Xong` xanh lá · `Lỗi` đỏ · `Bỏ qua` vàng cam.

## 2. Khung chung

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◆ OfficeHub Runner   ● Đang chạy · 2/2 phiên · máy runner-01   [Tạm dừng] ☾  │ ← thanh trên, cao 56
├──────────────────────────────────────────────────────────────────────────────┤
│ Tổng quan  Job  Trực tiếp  Nhân sự  Dự án  Runner  Doctor  Chi phí  Dọn dẹp  │ ← tab gạch chân
├──────────────────────────────────────────────────────────────────────────────┤
│ ⚠ Có thay đổi cấu hình chưa áp dụng   [Áp dụng khi rảnh]  [Áp dụng ngay]     │ ← dải vàng, chỉ hiện khi có
│                                                                              │
│                         nội dung tab (rộng tối đa 1440)                      │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Thanh trên: logo + tên, chấm trạng thái runner (xanh = chạy, xám = tạm dừng, đỏ = mất kết nối), số phiên / `max_parallel`,
  tên máy, nút **Tạm dừng / Chạy tiếp** (nhận job mới), nút sáng / tối.
- Mất kết nối API → dải đỏ "Mất kết nối tới runner — đang thử lại…".

## 3. Các màn hình

Dữ liệu mẫu dùng trong preview: agent `NV018` (claude · claude-sonnet-5-5), `NV120` (codex · gpt-5.5), `NV130` (claude, bị tắt),
`NV140` (agent nghiệp vụ, mode none); dự án `TEST`, `SHOP`, `STORE`.

### 3.1 Tổng quan

- Hàng 4 thẻ số: **Phiên đang chạy** `2/2` · **Job đang chờ** `3` · **Xong hôm nay** `14` · **Chi phí hôm nay** `$6.82`.
- Lưới thẻ agent (3 cột). Mỗi thẻ: mã NV + họ tên, chip CLI · model, chấm trạng thái, dòng việc đang làm
  ("TEST-295 · Hiện con trỏ pointer… — 12 phút · 34 lượt · $0.41") hoặc "Rảnh · 1 việc chờ", danh sách chip dự án.
  Thẻ bị tắt: viền đỏ, dòng lý do ("Token không đúng nhân viên NV130"), nút **Chạy doctor**.
- Bên phải (hoặc dưới): danh sách "Hoạt động gần đây" 10 dòng (giờ · agent · sự kiện).

### 3.2 Job

- Thanh lọc: tìm mã việc, chọn agent, trạng thái, loại (`Việc`, `Theo dõi`, `Chat`, `Họp`), khoảng ngày. Nút **Chạy ngay một việc**
  (mở hộp thoại: chọn agent + nhập mã việc).
- Bảng: `#` · Việc (mã + tên, link) · Agent · Loại · Trạng thái · Bắt đầu · Thời lượng · Lượt · Chi phí · PR · thao tác
  (`Huỷ` với job chờ, `Dừng` với job đang chạy, menu ⋯). Phân trang dưới.
- Bấm một dòng → **ngăn trượt phải** (rộng 560): tiêu đề job, lưới thông tin (nhánh, worktree, model thật, token vào / ra / cache,
  lý do kết thúc), tab con **Log** (khối mono, đuôi 200 dòng) và **Sự kiện** (dòng thời gian như 3.3), nút mở PR.
- Hộp thoại xác nhận khi Dừng: "Job về lại hàng đợi, lần sau chạy tiếp."

### 3.3 Trực tiếp

- Trái (260): danh sách agent có chấm trạng thái, chọn để lọc; ô "Tất cả".
- Giữa: dòng thời gian sự kiện tự cuộn, nút **Tạm dừng cuộn**. Mỗi sự kiện là một thẻ nhỏ có biểu tượng theo loại:
  - `Chạy lệnh` — lệnh mono, kết quả gập lại, badge ✓ / ✗;
  - `Sửa file` — đường dẫn + diff dòng xanh / đỏ;
  - `Đọc file`, `Tìm` — một dòng;
  - `Suy nghĩ` — chữ nghiêng xám, gập sau 3 dòng;
  - `Nói` — chữ thường;
  - `Tool` — chip "OfficeHub comment_task";
  - `Bắt đầu phiên` / `Kết thúc phiên` — dải ngang có model, lượt, chi phí.
- Phải (360, gập được): log runner dạng mono, màu theo mức (info / warn / error).
- Vẽ thêm phiên bản **tối** của màn này.

### 3.4 Nhân sự

- Danh sách trái (bảng gọn: mã NV, bot, CLI, mode, số dự án, trạng thái) + nút **Thêm nhân sự**.
- Phải: form của agent đang chọn, chia nhóm có tiêu đề:
  - **Tài khoản**: Mã NV · Bot Telegram (`@agent_dev01_bot`) · Token bot (ô mật khẩu hiện `••••••`, nút **Thay**) · Token AI
    `ohk_…` (như trên) · File env thử nghiệm.
  - **CLI**: chọn adapter (claude / codex / cursor / antigravity / custom) · đường dẫn file chạy · model · effort · thời gian tối đa.
  - **Workspace mặc định**: radio mode (worktree / in_place / none / review) có mô tả ngắn dưới mỗi lựa chọn; công tắc
    "Cho chạy trên nhánh gốc", "Cho repo có .env" (kèm chữ cảnh báo đỏ).
  - **Dự án của agent**: bảng nhỏ (mã dự án, repo, nhánh gốc, mode) + **Thêm dự án** (mở form 3.5).
- Chân form cố định: **Kiểm tra** (chạy doctor riêng agent, kết quả hiện ngay dưới dạng danh sách ✓ / ⚠ / ✘) · **Huỷ** · **Lưu**.
- Lỗi kiểm tra hiện đỏ ngay dưới ô sai (vd "Token phải bắt đầu bằng ohk_").
- Ghi chú nhỏ đầu form: "Nhân viên, token AI và bot tạo trên OfficeHub / BotFather; ở đây chỉ gắn vào runner."

### 3.5 Dự án

- Bảng theo **mã dự án**: Dự án · Agent tham gia (avatar chữ) · Repo (một hoặc "3 repo") · Nhánh gốc · Mode · Trạng thái (✓ / tắt + lý do).
- Bấm dòng → form: agent, mã dự án, **Một repo / Nhiều repo** (nhiều repo: bảng name + path, thêm / xoá dòng), nhánh gốc, mode riêng
  (hoặc "Theo agent"). Ô đường dẫn có nút **Chọn…**; dưới ô hiện kết quả kiểm: "origin ✓ · nhánh developer ✓ · thư mục worktree đã
  gitignore ✓".

### 3.6 Runner

Form một cột chia thẻ: **OfficeHub** (MCP URL) · **Telegram** (group chat id, api url) · **Git** (file chạy git) ·
**Chạy** (thư mục dữ liệu, thư mục worktree, số phiên song song — ô số có nút ±, nhánh gốc mặc định, công tắc
"Gửi hoạt động lên văn phòng 3D", "Bắt bù việc lúc khởi động", chọn nhiều "MCP Code Mode: chat / họp", định dạng log) ·
**Dọn dẹp** (bật, sau khi xong N giờ, việc cũ N ngày, giữ log N ngày). Chân: **Lưu** + chữ nhỏ "Lưu tạo bản sao lưu agents.yaml.bak-…".

### 3.7 Doctor

- Nút **Chạy doctor** + chọn agent (hoặc tất cả) + công tắc "Bỏ kiểm Telegram", "Bỏ chạy thử model". Thanh tiến độ khi chạy.
- Kết quả nhóm theo agent → dự án, dạng accordion; mỗi dòng: biểu tượng ✓ xanh / ⚠ cam / ✘ đỏ, nội dung, gợi ý sửa.
  Đầu trang tóm tắt: "12 ổn · 2 cảnh báo · 1 lỗi".

### 3.8 Chi phí

- Chọn khoảng: Hôm nay / 7 ngày / 30 ngày.
- Thẻ số: tổng chi phí, số phiên, token, tỉ lệ đọc cache.
- Biểu đồ cột chồng chi phí theo ngày, màu theo agent.
- 3 bảng: theo agent · theo loại job · theo model (chi phí, phiên, token vào / ra / ghi cache / đọc cache).
- Thẻ "Chưa gửi lên OfficeHub: 5 phiên" + **Thử** / **Gửi**.

### 3.9 Dọn dẹp

- Nút **Xem trước** → bảng: agent · việc · thứ sẽ xoá (worktree, nhánh local, transcript, log) · dung lượng · lý do
  ("Xong 26 giờ trước"). Tổng dung lượng ở cuối. Nút **Dọn** (đỏ, hộp thoại xác nhận).

## 4. Trạng thái cần vẽ

- Trống: chưa có job ("Chưa có job nào — runner sẽ nhận việc khi có tin đánh thức").
- Đang tải: skeleton cho bảng và thẻ.
- Toast góc dưới phải: "Đã lưu cấu hình", "Đã huỷ job #412", lỗi màu đỏ.
- Chế độ `ui` (runner không chạy): thanh trên hiện "○ Chỉ cấu hình — runner đang tắt", ẩn nút Tạm dừng, tab Trực tiếp hiện trống.

## 5. Prompt gợi ý cho Stitch

Vẽ lần lượt từng màn (desktop 1440 × 900), mỗi lần dán đoạn chung + mô tả màn ở mục 3:

> Desktop web dashboard, Vietnamese UI labels, for a local "OfficeHub Runner" service that orchestrates AI coding agents.
> Style like shadcn/ui: clean, dense, technical admin console. Font Be Vietnam Pro, monospace JetBrains Mono for code/logs.
> Primary navy #1f3a68, white background, neutral grays (#f5f5f5, #d4d4d4), success #007a55, warning #bb4d00, error #e7000b,
> 10px radius cards, 1px borders, subtle shadows. Top bar with runner status, horizontal underlined tabs:
> Tổng quan, Job, Trực tiếp, Nhân sự, Dự án, Runner, Doctor, Chi phí, Dọn dẹp. Screen: …
