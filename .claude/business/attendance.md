# Chấm công (module Attendance)

> Nguồn sự thật là code (`backend/src/Modules/Attendance/`, `frontend/src/features/attendance/`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Route dưới `/api/attendance` (đăng nhập). Schema: [database.md](../architecture/database-hr.md#schema-attendance--attendancedbcontext-migration-initialattendance). Nhân viên tra qua `IEmployeeDirectory` ([organization.md](organization.md)).

## Nguyên tắc

1. **Sự kiện thô chỉ thêm** (`attendance.events`). Không sửa / xoá. Sửa công = giải trình được duyệt → thêm sự kiện `Manual` ([attendance-corrections.md](attendance-corrections.md)).
2. **Bảng công không lưu**: mỗi lần đọc, `AttendanceService.ComputeAsync(employees, from, to)` lấy events + schedules + holidays + ngày nghỉ đã duyệt (`ILeaveCalendar`) rồi gọi `TimesheetCalculator.Compute` (hàm thuần, test ở `tests/OfficeHub.Modules.Attendance.Tests`). Sửa quy tắc tính → sửa calculator **và** test.
3. **Server quyết định thời gian**: `TimeProvider` + `Office__TimeZone`. `WorkDate` = ngày địa phương lúc chấm.
4. Tài khoản không gắn hồ sơ nhân viên (vd admin seed) → **409**, `title: "no_employee_profile"`, `"Tài khoản chưa gắn hồ sơ nhân viên nên chưa chấm công được. Liên hệ HR."`.

## Chấm công (`Features/Check/CheckEndpoints.cs`)

| Method | Path | Kết quả |
| --- | --- | --- |
| GET | `/today` | `TodayDto { employee, checkedIn, nextAction "in"\|"out", day, shift, serverTime, currentWorkMode, reminder }` |
| POST | `/check` | `{ source: "web" \| "office3d" }` → `TodayDto` sau khi ghi (gọi bằng token AI: luôn `Mcp` + `Remote`, [mcp.md](mcp.md)) |

Bước của `/check` (giữ thứ tự):

1. Tìm nhân viên theo user; `IsActive=false` → 403 `"Nhân viên đã nghỉ việc"`.
2. Lấy sự kiện mới nhất **trong `WorkDate` hôm nay**. Cách < 1 phút → 409 `"Bạn vừa chấm công lúc HH:mm. Đợi 1 phút rồi thử lại."`.
3. `Type` = `Out` nếu sự kiện cuối là `In`, ngược lại `In` (sang ngày mới luôn bắt đầu `In`).
4. `Source`: token AI (`IsAccessToken()`) → `Mcp`; `office3d` → `Office3D`; còn lại → `Web`. `WorkMode` = token AI → luôn `Remote`; ngược lại `OfficeNetwork.IsOnsite(RemoteIpAddress)` ? `Onsite` : `Remote` (so với `Office__IpRanges`; trống → luôn Remote). Lưu `Ip`, `UserAgent` (≤512).

Không cần đăng ký làm từ xa. Không giới hạn số lần vào/ra trong ngày.

## Khung nhắc trên header (`Domain/HeaderReminderRules.cs`, TEST-334)

`TodayDto.reminder` = `{ action: "in" | "out", at }` hoặc `null`. Back-end quyết định lúc nào nhắc, FE chỉ hiển thị ([attendance-shifts.md](attendance-shifts.md)). Không nhắc khi không có ca, ngày lễ, nghỉ phép cả ngày, chưa vào làm / đã nghỉ việc.

| | Ca `Fixed` | Ca `Flexible` |
| --- | --- | --- |
| Chấm vào (`NotYet`) | từ `StartTime` − 30 phút tới hết ca; `at` = `StartTime` | từ `EarliestIn` (trống → `LatestIn`) − 30 phút tới hết ca; `at` = `LatestIn` (trống → không nhắc) |
| Chấm ra (`Working`) | từ `EndTime`; `at` = `EndTime`. Vào lại sau giờ hết ca → không nhắc | khi `WorkedMinutes ≥ RequiredMinutes`; `at` = null |

Nghỉ buổi sáng → mốc vào = `BreakEnd`; nghỉ buổi chiều (ca cố định) → mốc hết ca = `BreakStart`. Chuông nhắc chấm ra độc lập với khung này: [attendance-corrections.md](attendance-corrections.md).

## Quy tắc tính một ngày (`Domain/TimesheetCalculator.cs`)

- Ghép cặp: `In` khi đang mở phiên → bỏ qua; `Out` khi chưa vào → bỏ qua.
- Phiên mở: hôm nay → tính tới `now` (`Working`); ngày đã qua → `MissingCheckout`, **phiên đó không tính giờ**.
- `WorkedMinutes` = tổng các phiên − phần giao với giờ nghỉ (`BreakStart–BreakEnd`), làm tròn xuống phút.
- `WorkMode` ngày: một loại → `Onsite`/`Remote`; nhiều loại → `Mixed`.

| | Ca `Fixed` | Ca `Flexible` |
| --- | --- | --- |
| Phải làm (`RequiredMinutes`) | `EndTime − StartTime − nghỉ` | `RequiredMinutes` |
| Đi muộn | `FirstIn > StartTime + GraceMinutes` → tính từ `StartTime` | `FirstIn > LatestIn` → tính từ `LatestIn` |
| `ShortMinutes` (chỉ khi `Present`) | về sớm: `EndTime − LastOut` | thiếu giờ: `Required − Worked` |

| Trạng thái (`DayStatus`) | Khi |
| --- | --- |
| `NotEmployed` | trước `JoinedAt` / sau `LeftAt` (gán ở `AttendanceService`, required = 0) |
| `Holiday` | ngày lễ, không chấm (required = 0) |
| `DayOff` | không có ca, không chấm |
| `NotYet` | không chấm, ngày tương lai hoặc hôm nay chưa hết ca |
| `Absent` | có ca, không chấm, đã qua / đã hết ca |
| `Working` / `Present` / `MissingCheckout` | như trên |

Làm ngày nghỉ / ngày lễ vẫn ghi `Present` với required = 0. **Chưa có**: giờ lõi ca linh hoạt (`EarliestIn` không dùng khi tính), ca qua đêm.

**Tăng ca đã duyệt**: tham số `overtimeMinutes` → `OvertimeMinutes` + `OvertimeKind` (150 / 200 / 300%), không phụ thuộc chấm công — xem [attendance-overtime.md](attendance-overtime.md).

**Nghỉ phép đã duyệt** (`DayLeave`; sáng + chiều cùng ngày cộng thành cả ngày):

| | Nghỉ cả ngày | Nghỉ nửa ngày |
| --- | --- | --- |
| Phải làm | 0 | một nửa |
| Không chấm công | `Leave` | `Absent` / `NotYet` (buổi còn lại) |
| Đi muộn / về sớm | không xét | nghỉ sáng → không xét muộn; nghỉ chiều → không xét về sớm (ca cố định) |

`Scheduled` = có ca và không phải ngày lễ. `DayDto` thêm `leaveFraction`, `leaveName`.

## Lịch làm việc (`AttendanceService.ShiftIdFor`)

Ca của nhân viên ngày D: bộ lịch **riêng** của nhân viên có `EffectiveFrom` lớn nhất ≤ D; nếu không có → bộ lịch **công ty** (`EmployeeId = null`). Lấy dòng theo `DayOfWeek`; `ShiftId` null = nghỉ.

## Bảng công (`Features/Timesheets/TimesheetEndpoints.cs`)

| Method | Path | Quyền | Phạm vi |
| --- | --- | --- | --- |
| GET | `/my?month=yyyy-MM` | nhân viên | cả tháng; `summary` chỉ tính tới hôm nay |
| GET | `/employees/{id}?month=` | `AuthPolicies.Manager` + `CanViewAsync` | HR: mọi người; manager: bản thân + cấp dưới; khác → 403 `"Bạn không có quyền xem bảng công của nhân viên này"`; nhân viên không có → 404 |
| GET | `/board?date=&page=&pageSize=` | Manager | 1 ngày (mặc định hôm nay), nhân viên đang làm trong phạm vi. Có `page` → `BoardPage`: sắp theo trạng thái (đang làm → đã xong → thiếu giờ ra → chưa chấm → phép → vắng → lễ / nghỉ → chưa vào làm / đã nghỉ việc `NotEmployed`) rồi mã, kèm `counts` theo trạng thái trên toàn bộ |
| GET | `/report?month=&page=&pageSize=` | Manager | tổng hợp tháng, tới hôm nay. Có `page` → chỉ tính bảng công cho nhân viên của trang |

Tháng sai → 400 `"Tháng không hợp lệ (định dạng yyyy-MM)"`. `SummaryDto` (`DtoMap.Summary`): `WorkDays` = số ngày `Scheduled`; `PresentDays` = Present + Working + MissingCheckout; `LeaveDays` = tổng `LeaveFraction` ngày `Scheduled`; `RequiredMinutes` bỏ ngày `NotYet`.

## Ca, lịch, ngày lễ · UI

→ [attendance-shifts.md](attendance-shifts.md).
