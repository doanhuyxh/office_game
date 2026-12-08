# Tài liệu cho agent — mục lục

> Về [AGENTS.md](../AGENTS.md). Nghiệp vụ theo module: [business/README.md](business/README.md). Chỉ mở file cần cho task.

## Đầu phiên

| Khi bạn cần… | Đọc |
|---|---|
| Quyết định đã chốt, dữ liệu / tài khoản thử, cách chạy dev | [progress.md](progress.md) |
| Bẫy đã gặp | [pitfalls.md](pitfalls.md) |
| Nhật ký hạng mục đã xong 2026-11-06 → 11-17 (commit, migration) — chỉ khi cần tra lịch sử | [history/](history/done-1.md) |
| Việc còn lại / để sau / chờ chủ dự án | bảng dự án `TEST` trên OfficeHub (không ghi vào file local) |

## Chạy, cấu hình, vận hành

| Khi bạn cần… | Đọc |
|---|---|
| Chạy dev, build, test, migration, CI, deploy | [commands.md](commands.md) |
| Biến `.env` (S3 / SMTP / FCM / IP văn phòng sửa được ở Hệ thống → Cấu hình, ưu tiên hơn `.env`) | [env.md](env.md) |
| Trang Hệ thống → Vận hành: phiên bản, sao lưu, email, job nền | [ops.md](ops.md) |
| Script e2e (mục lục theo nhóm → `e2e/<nhóm>.md`) · dựng DB dev / DB tạm / Mailpit | [e2e.md](e2e.md) · [e2e/setup.md](e2e/setup.md) |

## Kiến trúc, back-end, dữ liệu

| Khi bạn cần… | Đọc |
|---|---|
| Viết code đúng chuẩn: module BE, validation, đặt tên | [conventions.md](conventions.md) |
| Luồng request, cookie Api ↔ Realtime, cache | [architecture.md](architecture.md) |
| Tiền tố `/api/*` → module, danh sách trang FE + guard | [routes.md](routes.md) |
| Thêm / sửa bảng, index, migration, quy tắc ghi dữ liệu | [database.md](database.md) |
| Schema approval / leave / notifications / contracts / documents | [database-workflow.md](database-workflow.md) |
| Quy trình giữ tài liệu đúng: SRS + API trên Sổ tay `TEST`, danh mục thông báo, đối chiếu kế hoạch | [docs-rules.md](docs-rules.md) |

## Front-end

| Khi bạn cần… | Đọc |
|---|---|
| Cây thư mục, cấu trúc feature, quy tắc import / API / ngày giờ | [frontend.md](frontend.md) |
| Form, bảng (nút "Cột"), modal, xác nhận, màu token, shadcn/ui | [frontend-ui.md](frontend-ui.md) |
| Biểu đồ vẽ bằng CSS + thẻ nổi (không thêm thư viện biểu đồ) | [frontend-charts.md](frontend-charts.md) |
| Layout sidebar / header, theme sáng / tối, PWA, mobile | [frontend-layout.md](frontend-layout.md) |
| Trang lỗi, lỗi tải chunk sau deploy, trang bảo trì khi API tắt | [frontend-errors.md](frontend-errors.md) |
| Nút gửi dữ liệu có `loading` (vòng xoay, `onConfirm`, kiểm tra trong build) | [frontend-buttons.md](frontend-buttons.md) |
| Ảnh / video ngoài, trình xem ảnh toàn màn hình `ImageViewer` | [frontend-media.md](frontend-media.md) |

## Kế hoạch

[docs/BUSINESS_PLAN.md](../docs/BUSINESS_PLAN.md) · [docs/ARCHITECTURE_V2.md](../docs/ARCHITECTURE_V2.md) (kế hoạch, có phần chưa làm) · mặt bằng văn phòng 3D + lộ trình: [design/README.md](../design/README.md).
