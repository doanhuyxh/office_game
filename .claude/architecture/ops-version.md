# Phiên bản deploy (TEST-333)

> Phần của [ops.md](ops.md) — số phiên bản tăng theo lần deploy.

Số phiên bản (`BuildInfoDto.Version`, `SystemInfoDto.Version` — ô "Phiên bản" ở Tổng quan + tab Vận hành) tăng 1 mỗi lần deploy có commit mới: 1.0.1, 1.0.2…

- Bộ đếm trên VPS, trong thư mục repo (gitignore): `.deploy/version` (một dòng `x.y.z`) + `.deploy/history` (mỗi lần deploy thành công một dòng `version sha-đầy-đủ giờUTC`).
- `scripts/deploy.sh`: chưa có file = `1.0.0`; sai định dạng → dừng trước `git pull`. HEAD sau pull khác sha dòng cuối `history` (chưa có history: khác HEAD trước pull) → tăng số cuối; không thì giữ số.
  Chỉ ghi `version` (file tạm rồi `mv`) + nối `history` **sau `up -d` thành công** — deploy lỗi rồi chạy lại vẫn ra số mới cho code chưa từng chạy.
- Back-end: `OpsReport.AppVersion` = `OFFICEHUB_VERSION` nếu đúng dạng `x.y.z`, không thì phiên bản assembly bỏ `+sha` (dev: `1.0.0`). `ssh <host> status|deploy` in dòng `Phiên bản: x.y.z`.
- Lên 1.1.0 / 2.0.0: sửa tay `.deploy/version` (vd `1.1.0` → lần deploy có commit mới kế tiếp = `1.1.1`).
- **Dựng lại / chuyển VPS: chép thư mục `.deploy/` sang** (hoặc tạo tay `.deploy/version` với số mới nhất), không thì số quay về 1.0.1.
