# Prompt Stitch: các màn agent-runner còn lại

Dán vào Stitch web (project "OfficeHub Runner — giao diện agent-runner", design system "OfficeHub Runner"), mỗi lần **đoạn chung + đoạn của một màn**.
Đã có trên Stitch: Tổng quan, Job, Trực tiếp (sáng + tối). Spec gốc: [agent-runner-ui.md](agent-runner-ui.md).

## Đoạn chung

```text
Desktop admin dashboard 1440×900, Vietnamese labels, shadcn/ui style, clean and dense, no decoration.
Font Be Vietnam Pro; JetBrains Mono for numbers, codes, paths, logs. Tailwind primary = #1f3a68 (navy).
White background, muted #f5f5f5, borders #d4d4d4, text #0a0a0a, secondary text #404040,
success #007a55, warning #bb4d00, error #e7000b. Cards radius 10px, buttons/inputs 8px, 1px borders,
very subtle shadows, table rows 40px. LIGHT mode.
Top bar 56px: "◆ OfficeHub Runner", GREEN #007a55 dot + "Đang chạy · 2/2 phiên · máy runner-01",
outline button "Tạm dừng", moon icon. Underlined tabs: Tổng quan, Job, Trực tiếp, Nhân sự, Dự án,
Runner, Doctor, Chi phí, Dọn dẹp — active tab: <TAB>, navy underline.
```

Thay `<TAB>` bằng tên tab của màn.

## Nhân sự

```text
Screen "Nhân sự", two panes.
LEFT (440px): title "Nhân sự (4)", primary button "+ Thêm nhân sự". Table: Mã NV · Bot · CLI · Mode · Dự án · Trạng thái.
Rows: NV018 @agent_dev01_bot claude worktree 2 "Bật" (selected, navy tint); NV120 @agent_codex_bot codex worktree 1 "Bật";
NV130 @agent_qa_bot claude review 1 "Tắt" (red); NV140 @agent_ba_bot claude none 3 "Bật".
RIGHT: form "NV018 · Bot DEV Nguyễn An", small gray note on top
"Nhân viên, token AI và bot tạo trên OfficeHub / BotFather; ở đây chỉ gắn vào runner." Section cards:
- "Tài khoản": Mã NV, Bot Telegram, Token bot (••••• + button "Thay"), Token AI (ohk_••••• + "Thay",
  red border, red helper "Token phải bắt đầu bằng ohk_"), File env thử nghiệm (mono path).
- "CLI": adapter claude / codex / cursor / antigravity / custom (claude selected), file chạy "/usr/local/bin/claude",
  Model "claude-sonnet-5-5", Effort "medium", Thời gian tối đa "45 phút".
- "Workspace mặc định": radio cards worktree (selected) / in_place / none / review, one short description each;
  switches "Cho chạy trên nhánh gốc" and "Cho repo có .env" with red warning text.
- "Dự án của agent": mini table TEST · ~/code/office_game · developer · Theo agent; STORE · ~/code/store-web · main · in_place;
  outline button "+ Thêm dự án".
Sticky footer: "Kiểm tra" (outline) left; "Huỷ" and "Lưu" (navy) right. Above footer, check result list:
"✓ Bot Telegram phản hồi" green, "⚠ Model chưa chạy thử" orange, "✘ Token AI sai định dạng" red.
```

## Dự án

```text
Screen "Dự án". Table: Dự án · Agent tham gia · Repo · Nhánh gốc · Mode · Trạng thái.
- TEST · letter avatars NV018 NV130 NV140 · ~/code/office_game · developer · worktree · green "✓ Ổn" (selected, navy tint)
- SHOP · NV120 NV140 · "3 repo" · main · Theo agent · green "✓ Ổn"
- STORE · NV018 NV140 · ~/code/store-web · main · in_place · red "Tắt — thiếu origin"
Below: card "Sửa dự án TEST · NV018": Agent select, Mã dự án "TEST", segmented "Một repo / Nhiều repo" (Nhiều repo selected),
editable table name + path ("web · ~/code/office_game/frontend", "api · ~/code/office_game/backend"), delete icon per row,
"+ Thêm repo"; each path input has small button "Chọn…". Under paths a green mono line
"origin ✓ · nhánh developer ✓ · thư mục worktree đã gitignore ✓". Nhánh gốc "developer", Mode select "Theo agent".
Buttons "Huỷ" and "Lưu" (navy).
```

## Runner

```text
Screen "Runner": single-column form (max width 760, centered), section cards:
- "OfficeHub": MCP URL "https://office.example.vn/mcp".
- "Telegram": Group chat id "-1001234567890", API url "https://api.telegram.org".
- "Git": File chạy git "/usr/bin/git".
- "Chạy": Thư mục dữ liệu "~/.agent-runner", Thư mục worktree ".worktrees", Số phiên song song (number input with − / + buttons, value 2),
  Nhánh gốc mặc định "developer", switches "Gửi hoạt động lên văn phòng 3D" (on) and "Bắt bù việc lúc khởi động" (on),
  multi-select chips "MCP Code Mode: chat · họp" (chat selected), select "Định dạng log: text".
- "Dọn dẹp": switch "Bật" (on), "Sau khi xong 24 giờ", "Việc cũ 7 ngày", "Giữ log 14 ngày" (number inputs with suffix).
Footer: primary "Lưu" + small gray text "Lưu tạo bản sao lưu agents.yaml.bak-…".
```

## Doctor

```text
Screen "Doctor". Toolbar: primary button "▶ Chạy doctor", select "Agent: Tất cả", switches "Bỏ kiểm Telegram" (off) and
"Bỏ chạy thử model" (on). Thin navy progress bar (100%, finished).
Summary row: "12 ổn · 2 cảnh báo · 1 lỗi" with green / orange / red counts.
Accordion grouped by agent → project; each line: icon ✓ green / ⚠ orange / ✘ red, message, gray fix hint.
- NV018 (expanded): "Chung": ✓ CLI claude 2.3.1 · ✓ Token AI hợp lệ · ✓ Bot Telegram phản hồi;
  "TEST": ✓ origin · ✓ nhánh developer · ⚠ worktree chưa gitignore — gợi ý "thêm .worktrees/ vào .gitignore";
  "STORE": ✘ repo thiếu origin — gợi ý "git remote add origin …".
- NV120 (collapsed, "5 ổn"), NV130 (collapsed, "⚠ 1" — token không đúng nhân viên), NV140 (collapsed, "3 ổn").
```

## Chi phí

```text
Screen "Chi phí". Segmented control: Hôm nay / 7 ngày (selected) / 30 ngày.
4 stat cards (mono numbers): Tổng chi phí "$41.27" · Số phiên "96" · Token "18.4M" · Tỉ lệ đọc cache "72%".
Stacked bar chart "Chi phí theo ngày" 08/12–15/12, one color per agent (NV018 navy, NV120 teal, NV140 gray), legend.
Three compact tables side by side or stacked: "Theo agent", "Theo loại job" (Việc, Theo dõi, Chat, Họp), "Theo model"
(claude-sonnet-5-5, gpt-5.5) — columns: Chi phí · Phiên · Token vào · Token ra · Ghi cache · Đọc cache.
Small card "Chưa gửi lên OfficeHub: 5 phiên" with buttons "Thử" (outline) and "Gửi" (navy).
```

## Dọn dẹp

```text
Screen "Dọn dẹp". Toolbar: outline button "Xem trước", gray text "Lần dọn gần nhất: 14/12 22:00".
Preview table: Agent · Việc · Sẽ xoá · Dung lượng · Lý do.
- NV018 · TEST-293 · chips worktree, nhánh local, transcript · 412 MB · "Xong 26 giờ trước"
- NV018 · TEST-291 · worktree, nhánh local · 398 MB · "Xong 31 giờ trước"
- NV120 · SHOP-38 · worktree, transcript, log · 1.2 GB · "Xong 3 ngày trước"
- NV140 · — · log · 24 MB · "Log cũ hơn 14 ngày"
Footer row: "Tổng: 2.0 GB" (mono, bold) and red destructive button "Dọn".
Also show the open confirm dialog: title "Dọn 4 mục (2.0 GB)?", text "Worktree và nhánh local sẽ bị xoá, không hoàn tác.",
buttons "Huỷ" and red "Dọn".
```

## Trạng thái (mục 4 spec)

Vẽ trên nền một màn đã có. Cách dễ nhất: chọn màn đó trên Stitch, dùng **Edit** với đoạn dưới, hoặc **Variants** nếu muốn giữ bản gốc.
Riêng chế độ `ui` thay hẳn thanh trên, nên **không** dán dòng "Top bar…" của đoạn chung.

### Trống (màn Job)

```text
Screen "Job" in EMPTY state. Keep the filter bar and the "▶ Chạy ngay một việc" button. Replace the table body with a centered
empty state inside the table card (about 320px tall): a simple outline inbox icon in gray, title "Chưa có job nào",
gray text "Runner sẽ nhận việc khi có tin đánh thức.", and an outline button "▶ Chạy ngay một việc". Keep the table header row.
No pagination, no slide-over panel.
```

### Đang tải (màn Tổng quan và Job)

```text
Screen "Tổng quan" in LOADING state with skeleton placeholders (light gray #f5f5f5 blocks, rounded, subtle shimmer):
- 4 stat cards: label skeleton bar (80px) + big number skeleton (60px × 28px).
- Agent grid 2×2: each card has skeleton lines for code, name, a chip, a long line, and 2 small chip skeletons at the bottom.
- "Hoạt động gần đây" card: real title, 10 skeleton rows (time 40px · code 48px · text of varying width).
Top bar, tabs and card borders stay real; only the data is skeleton.
```

```text
Screen "Job" in LOADING state: real filter bar and table header; 8 table rows filled with skeleton bars sized to each column
(# short, Việc long, badge pill-shaped, numbers short); pagination area shows one skeleton bar. No slide-over panel.
```

### Toast (góc dưới phải)

```text
On the "Job" screen, add a stack of 3 toasts in the bottom-right corner (width 360, 16px from edges, 8px gap, white card,
1px border, soft shadow, close × on each):
1. Success: green check icon #007a55, title "Đã lưu cấu hình", gray subtext "agents.yaml đã cập nhật · 10:46".
2. Info: navy icon, title "Đã huỷ job #412", gray subtext "SHOP-40 · NV120", small link button "Hoàn tác".
3. Error: red border-left 3px #e7000b, red alert icon, title "Không lưu được cấu hình", red subtext
   "Token AI của NV130 sai định dạng".
Do not change the rest of the screen.
```

### Chế độ `ui` — runner đang tắt (màn Trực tiếp)

```text
Desktop admin dashboard 1440×900, Vietnamese labels, shadcn/ui style. Font Be Vietnam Pro; JetBrains Mono for codes.
Tailwind primary = #1f3a68. White background, muted #f5f5f5, borders #d4d4d4, secondary text #404040. LIGHT mode.
Top bar 56px in CONFIG-ONLY mode: "◆ OfficeHub Runner", then a hollow gray circle "○" + gray text
"Chỉ cấu hình — runner đang tắt"; NO "Tạm dừng" button; only the moon icon on the right.
Underlined tabs: Tổng quan, Job, Trực tiếp (active), Nhân sự, Dự án, Runner, Doctor, Chi phí, Dọn dẹp.
Screen "Trực tiếp" EMPTY: keep the 3-column layout outline (left 260px "Agent" list with NV018, NV120, NV130, NV140 all with
gray dots; right 360px "Log runner" panel empty). Center column shows a centered empty state: gray outline icon of a paused
stream, title "Runner đang tắt", text "Dòng sự kiện chỉ có khi runner chạy. Bật bằng lệnh", mono code chip
"start --ui". The "Tạm dừng cuộn" button is hidden.
```
