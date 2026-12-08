# Tiến độ & bàn giao phiên

> **Tiến độ / việc còn lại nằm trên bảng dự án TEST** (mục "Việc tiếp theo"). File này chỉ giữ quyết định đã chốt, dữ liệu / cách chạy dev và con trỏ — đọc đầu phiên.

Nhật ký các hạng mục đã xong (2026-11-06 → 2026-11-17, commit / migration / số test) đã chuyển sang [history/done-1.md](history/done-1.md) · [history/done-2.md](history/done-2.md) · [history/done-3.md](history/done-3.md) · [history/done-4.md](history/done-4.md) — chỉ mở khi cần tra lịch sử; việc mới không ghi nhật ký vào đây (kết quả ghi ở bình luận việc trên bảng `TEST`).

## Quyết định đã chốt gần đây (đừng hỏi / đề xuất lại)

- Nhân vật 3D: chưa chọn = **một mẫu chung**; model miễn phí (Quaternius CC0); HR **không** khoá trang phục.
- Văn phòng 3D: mặt bằng **50 × 30 m** đã duyệt 2026-11-06 (Giám đốc 2 bàn, Kỹ thuật 1 cụm 6 xoay dọc cạnh Kinh doanh sát tường tây, phòng gọi 2 ghế đối diện, dải tiện ích z 20–22); giả định cũ vẫn giữ (camera chéo low-poly, laptop trước, voice ở giai đoạn 3). **Giai đoạn 2 bị bỏ**: không làm gán chỗ ngồi, trạng thái (chấm công / nghỉ phép / vắng) trên avatar, "tìm đồng nghiệp", người offline hiện mờ.
- Hợp đồng: HR quản lý tất cả, nhân viên xem của mình, quản lý **không** xem của cấp dưới; lương mã hoá; nhắc HR + quản lý trực tiếp.
- Thông báo: email + chuông. Tăng ca / nghỉ phép: xem §11 `ARCHITECTURE_V2.md`.
- Lương: đầy đủ luật VN, HR sửa thông số; ký điện tử = nội bộ + OTP email (không CA); **chưa làm** máy chấm công; PWA **không** push.
- Tổ chức: phòng ban mở rộng tự do, chức vụ = cấp bậc bắt buộc có cấp (HR thêm / sửa / xoá); "Lễ tân" là chức danh. Danh bạ: nhân viên thấy liên lạc, không thấy trạng thái / ngày vào làm / người đã nghỉ.
- Hồ sơ cá nhân: liên hệ + ảnh hiệu lực ngay; ngày sinh / CCCD / ngân hàng cần HR duyệt; **email chỉ HR đổi**.
- Giao diện: **không** hiện tiêu đề / mô tả đầu trang; nút hành động ngang hàng thanh tab.
- Thông báo realtime: dùng **FCM** thay thế (chủ dự án chốt 2026-11-08); xem mục "Việc tiếp theo".

## Việc tiếp theo

Việc còn lại, việc để sau và việc chờ chủ dự án **không ghi ở file này nữa** (chủ dự án chốt 2026-11-12): theo dõi trên bảng dự án **TEST — "Rà soát bảo mật nội bộ – office.lokid.me"** (OfficeHub → Dự án; MCP `list_project_tasks` project `TEST`).

- Cột **Lưu trữ** = việc để sau / chưa làm, không giao ai (TEST-26, TEST-49 → TEST-57: kế hoạch kinh doanh giai đoạn 3–5, chấm công, chat / tin / tài liệu, MXH / MCP / agent-runner, vận hành, việc chờ chủ dự án).
- Chủ dự án chuyển việc sang **Cần làm** khi muốn làm; agent không tự lấy việc ở Lưu trữ. Quy trình và cách viết việc: xem workGuide của dự án.
- Việc mới phát sinh → tạo việc trên bảng, đừng thêm danh sách vào đây. File này chỉ giữ lịch sử "Đã xong", quyết định đã chốt và ghi chú dữ liệu dev.

## Chạy & dữ liệu dev

- Lệnh: [commands.md](commands.md). Dev chạy 3 tiến trình: Api :5080, Realtime :5090, FE :5173 (Vite proxy). Postgres / S3 / SMTP trong `.env` là **dịch vụ thật** (DB công ty ở xa → mỗi API ~1 s).
- **`Encryption__Key`** đã được tạo trong `.env` (lương hợp đồng mã hoá bằng khoá này) — mất khoá = mất lương đã lưu; nhắc chủ dự án sao lưu.
- **2026-11-18: dev có DB riêng** — `.env` gốc trỏ DB dev `office` trên `100.103.27.5` (tạo mới, trống, Api tự migrate); production là DB `office_game` ở máy khác (`.env.pro`). Test / e2e chạy thẳng DB dev — [e2e/setup.md](e2e/setup.md#db-dev-riêng-từ-2026-11-18--không-cần-postgres-docker-tạm). Phần dưới là lịch sử lúc dev còn dùng chung DB với production.
- **Dữ liệu thật / thử (2026-11-06)**: DB dùng chung cho dev và production lúc đó — ghi từ máy dev là ghi vào production. Chủ dự án yêu cầu xoá hẳn mọi nhân sự trừ NV009 (`doanhuyxh@gmail.com`): đã xoá NV001 + 12 tài khoản thử NV010–NV021 cùng tài khoản đăng nhập và mọi dữ liệu liên quan (giữ phòng ban, chức vụ, ca, mẫu hợp đồng, loại phép, admin seed `Seed__*`). Bản sao lưu trước khi xoá: `../office_game_backups/office-20261106-220422-truoc-xoa-nhan-su.dump` (ngoài repo). **2026-11-06 tối: nhập 93 hồ sơ NV010–NV102** từ danh sách Google của chủ dự án (file `nhap-nhan-su-20261106.xlsx` ở gốc repo, không commit): 5 phòng BGD-trừ, trưởng phòng đã gán, mọi người đã có tài khoản + lời mời qua email (TP / PP / trưởng nhóm có vai trò `manager`; ~40 tên tạm đặt theo email, ghi chú trên hồ sơ; 40 tài khoản alias của chủ dự án). Không ai ở Ban Giám đốc. `account.txt` (gitignore) liệt kê 93 tài khoản này, mật khẩu chung đã đặt 2026-11-07 (xem file), lời mời đã nhận; không chạy `seed-org.ts` / `seed-contracts.ts` vào DB này nếu chủ dự án không yêu cầu — test luồng bằng script e2e trên DB tạm ([e2e.md](e2e.md)). **NV009 là dữ liệu thật — không sửa.**
- Dọn dữ liệu do test tạo (đơn, thông báo…): không có `psql` cục bộ → `docker run --rm --env-file <pg.env> postgres:18-alpine psql …` với thông tin từ `ConnectionStrings__Default`.

Script e2e + cách test trên DB tạm: [e2e.md](e2e.md).

## Bẫy đã gặp

Xem [pitfalls.md](pitfalls.md) — đọc trước khi debug lỗi lạ (Api cũ chưa khởi động lại, route lazy, SMTP / S3 thật, migration…).
