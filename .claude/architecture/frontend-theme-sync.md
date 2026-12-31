# Front-end: theme — đồng bộ theo tài khoản (TEST-317, TEST-332)

> Về [frontend-theme.md](frontend-theme.md).

- BE: `GET` / `PUT /api/me/preferences` (module Identity, `PreferenceEndpoints`) — chỉ của chính mình, token AI bị chặn (không có trong
  allowlist). Body / kết quả `{ theme: { mode, palette, customs: [{ id, name, seeds }] } | null, display: { toastPosition,
  sheetCloseOutside } | null }`. PUT: khoá `theme` / `display` có mặt → ghi đè phần đó (`null` = xoá), vắng → giữ nguyên; cả hai null → xoá
  dòng. Trong `theme`, vắng `customs` → giữ thư viện đã lưu, `[]` → xoá hết. Client cũ / dữ liệu cũ gửi `custom` + `palette: "custom"` →
  thành bộ `legacy` (đầu danh sách) + `custom:legacy`; kết quả không còn trường `custom`. Dữ liệu lưu hỏng → phần đó trả null. Bảng
  `identity.user_preferences` ([database-identity.md](database-identity.md)).
- Kiểm ở BE (`Domain/PreferenceRules.cs`, y như `parseSeeds` / `parseThemeFile`): `mode` ∈ light/dark/system; `palette` ∈ id có sẵn
  (`PreferenceRules.Palettes` — **thêm bảng màu ở `PALETTE_PRESETS` phải sửa cả danh sách này**) hoặc `custom:<id>` có trong danh sách;
  `customs` ≤ 10, `id` `^[a-z0-9]{6,16}$` không trùng; hex `#rrggbb` (lưu chữ thường); `tint` 0..5, `radius` 0..1.25 bước 0.125 (kẹp +
  làm tròn nửa lên);
  `darkDepth` 0..3 (kẹp), `darkButton` `auto` / `solid`, thiếu / null → `0` / `auto`; tên ≤ 60, bỏ ký tự điều khiển; thân ≤ 8 KB; khoá lạ bỏ qua. Sai → 400 key `theme.mode` / `theme.palette` /
  `theme.customs` / `theme.custom` / `body`. Không lưu / trả CSS thô.
- `display` (`NormalizeDisplay`): `toastPosition` ∈ `top-left|top-center|top-right|bottom-left|bottom-center|bottom-right`
  (`PreferenceRules.ToastPositions` = `TOAST_POSITIONS` ở `utils/toast-preference.ts`), thiếu → `top-right`; `sheetCloseOutside` bool, thiếu →
  `false`. Sai → 400 `display.toastPosition` / `display.sheetCloseOutside` / `display`.
- FE: `ThemeAccountSync` (`features/appearance`) gắn ở route `protected` (`routes/router.tsx`) — trang công khai và đăng nhập không gọi
  API. Lần đầu: server có → `useTheme().replace` (ghi đè localStorage); chưa có → đẩy bản localStorage lên. Sau đó mỗi lần đổi:
  localStorage ngay + `PUT` sau ~1 giây (so chuỗi JSON chuẩn, `utils/themeSnapshot.ts`). Lỗi → giữ bản local, không toast. Query
  `['preferences']` bị xoá khi đăng xuất (không lọt sang tài khoản khác cùng trình duyệt). Theme và display đồng bộ riêng (`useSyncPart`,
  PUT chỉ khoá vừa đổi); lưu xong ghi kết quả vào cache query và áp nếu server trả khác bản đã gửi. PUT theme chỉ kèm `customs` khi danh
  sách đổi (máy mở lâu đổi chế độ không xoá bộ thêm ở máy khác; thêm / xoá trên máy đó vẫn ghi đè cả danh sách).
- Vị trí toast (TEST-332): `utils/toast-preference.ts` (localStorage `officehub.toast-position`, đồng bộ tab) → `AppToaster` (`App.tsx`)
  truyền `position` cho `<Toaster>`. Ở `/office` vị trí `bottom-*` đổi thành `top-*` (nút chat / chấm công / giọng nói / joystick ở cạnh
  dưới). Hộp thoại "Màu giao diện": lưới 3×2 + nút "Thử".
- "Đồng bộ" là đăng nhập máy khác thì nhận theme đã lưu (máy đang mở không tự đổi cho tới khi tải lại); e2e
  `scripts/dev/preferences-e2e.ts` ([e2e/hr-system-2.md](e2e/hr-system-2.md)), `appearance-library-ui-e2e.ts`.
