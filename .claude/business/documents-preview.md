# Kho tài liệu: xem trước chữ, làm mờ tài liệu Mật, xem trước HTML

> Phần mở rộng của [documents-security.md](documents-security.md). Code: `Features/AssetEndpoints.cs` (FileAsync, TextAsync, HtmlAsync), `Domain/DocumentRules.cs`; FE `features/documents/components/asset-sheet/`.

## Xem trước chữ + làm mờ (TEST-346)

- `GET /assets/{id}/file` với `.properties .txt .md .json .csv .xml .log` ≤ 2 MB, không `download` / `present`, phiên cookie → `url = /api/documents/assets/{id}/text?version=`; lớn hơn → `inline: false` (chỉ tải về).
- `GET /assets/{id}/text` (cookie; token AI 403; ngoài quyền / đuôi khác 404; > 2 MB 413; đã huỷ 410): `text/plain; charset=utf-8`, `nosniff`, `private, no-store`, ghi `access_logs` (Xem). `.jks` / `.keystore` không xem trước.
- Tài liệu **Mật**: FE làm mờ mọi loại xem trước, nút "Hiện nội dung"; đóng rồi mở lại thì mờ như cũ. Chỉ để người đứng cạnh không nhìn thấy, **không phải lớp bảo mật**.

## Xem trước HTML (trang dựng thật)

- `GET /assets/{id}/file` với file `.html` / `.htm` ≤ 20 MB, không `download` / `present`, phiên cookie → `url = /api/documents/assets/{id}/html?version=` (xin link không ghi nhật ký). Token AI, chiếu TV, tải về, file > 20 MB → link S3 như cũ (`text/plain; charset=utf-8` = mã nguồn).
- `GET /assets/{id}/html` (cookie; token AI 403; ngoài quyền / không phải HTML 404; > 20 MB 413; đã huỷ 410): trả `text/html; charset=utf-8` + CSP `DocumentRules.HtmlPreviewCsp` — `sandbox allow-scripts allow-popups allow-modals` (origin rỗng kể cả mở tab mới: không đọc cookie / dữ liệu app, request ghi bị `CsrfGuard` chặn), `connect-src` + `frame-src` chỉ `data:` / `blob:` (prototype đóng gói tự giải nén ra `blob:` rồi nhúng frame con — kế thừa sandbox), `form-action 'none'`, `frame-ancestors 'self'`; **mỗi lần gọi ghi `access_logs`** (Xem). Áp dụng cả mức Hạn chế / Mật (HTML không đóng dấu).
- FE nhúng `<iframe sandbox>` (lớp hai) + nút Mở tab mới. nginx có location riêng `…/html` chỉ gắn HSTS + `X-Frame-Options: SAMEORIGIN` (không kèm CSP của app — `script-src 'self'` sẽ chặn script trang xem).
