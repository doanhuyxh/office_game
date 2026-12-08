# Nghiệp vụ — điểm cần lưu ý / nợ kỹ thuật đã biết

> Về [README.md](README.md).

1. **SMTP Gmail trên macOS**: MailKit kiểm tra thu hồi chứng chỉ (CRL/OCSP); trên macOS dev báo "incomplete certificate revocation check". Có tuỳ chọn `Smtp__CheckCertificateRevocation` (mặc định `true`); chỉ chủ dự án tự đặt `false` trong `.env` dev. Agent **không** tự đổi giá trị này.
2. Realtime phụ thuộc Api để kiểm tra phiên; Api không phản hồi thì **cho qua** (fail-open) — người bị khoá có thể vào văn phòng 3D trong lúc Api sập. Người đang online bị đẩy ra trễ tối đa `Realtime__SessionCheckSeconds`.
3. Không có transaction trải nhiều module (xem [database.md](../architecture/database.md#không-có)).
4. 2FA (TOTP, bắt buộc admin / HR — [auth-2fa.md](auth-2fa.md)): không có "ghi nhớ thiết bị", không chống dùng lại mã TOTP trong cùng cửa sổ ±60 giây (giới hạn của Identity); admin seed không có hồ sơ nhân viên → mất điện thoại + hết mã dự phòng thì chưa có màn đặt lại (phải sửa DB). Script e2e cũ đăng nhập bằng admin / HR phải bật 2FA trước (dùng `scripts/dev/totp.ts`).
5. Chống CSRF bằng kiểm tra `Sec-Fetch-Site` / `Origin` (không dùng token antiforgery) — [architecture.md](../architecture/architecture.md). Trang con khác **cùng origin** (vd. công cụ nhúng cùng tên miền và cổng) vẫn được coi là cùng nguồn.
6. Khai báo nhưng chưa dùng: `Office__InactiveMinutes` (chỉ có trong `Settings.cs`), FE `ENV` (`config/env.ts`, gồm `VITE_SENTRY_DSN`), `src/assets/icons|images` trống. (`REALTIME.voiceToken` **đang dùng** — `features/office/api/voiceClient.ts` lấy token voice.)
7. Registry shadcn `new-york-v4` viết sẵn `import { cn } from "cn"` và CLI cài gói npm rác `cn` → luôn thêm component bằng `bun run ui:add` (`frontend/scripts/ui-add.ts` tự sửa import + gỡ gói). CLI hỏi ghi đè file đã có (vd. `button.tsx` khi thêm `sidebar`) → trả lời `n` trừ khi muốn cập nhật.
8. Dev chạy qua Vite proxy → IP là localhost → chấm công luôn `Remote` trừ khi `Office__IpRanges` chứa `127.0.0.1/32`.
9. Bảng công và quỹ phép tính lại mỗi lần đọc (đủ nhanh cho ~12 người). Đã có: quy ra tiền tăng ca / phép năm ([reports.md](reports.md)), chốt kỳ lương ([payroll.md](payroll.md) — phiếu lưu lúc tính, chốt rồi không tự đổi; bảng công **không** bị khoá theo kỳ, sửa chấm công sau chốt phải mở chốt + tính lại), tắt email ở `/profile` ([notifications.md](notifications.md)). Chưa có: khoá bảng công riêng, giờ làm đêm, giờ lõi ca linh hoạt, ca / tăng ca qua đêm, tắt email theo từng nhóm.
10. `reactivate` không khôi phục `ManagerId` / `HeadEmployeeId` đã bị gỡ khi nghỉ việc. `departments.HeadEmployeeId` không có FK.
11. Văn phòng 3D: engine ở `features/office/engine` (bản đồ v2, lưới va chạm, nội thất, nhân vật tuỳ chỉnh, chỗ ngồi, voice) — [office-engine.md](office-engine.md); code game MVP cũ đã xoá có chủ ý.
12. FE không có lint và test tự động; BE chỉ có test kiến trúc + test hàm thuần theo module (`tests/OfficeHub.Modules.*.Tests`).
13. DB dev là Postgres dùng chung của công ty; admin seed đang dùng giá trị mẫu của `.env.example` (đã biết, chủ dự án chấp nhận khi dev).
