# Mẫu hợp đồng Word

> Phần của [contracts.md](contracts.md) — upload mẫu `.docx`, trường điền tự động, xuất hợp đồng.

## Mẫu hợp đồng Word (chủ dự án chốt 2026-11-06: upload .docx, điền tự động)

- HR tải mẫu `.docx` (≤ 5 MB) có trường `{{TenTruong}}` (không phân biệt hoa thường, cho phép `{{ HoTen }}`) → lưu S3 `contract-templates/{id}.docx`, bảng `contracts.templates` (tên, loại HĐ gợi ý, danh sách trường tìm thấy). Trường lạ báo `unknownFields`, khi xuất giữ nguyên.
- Trường hỗ trợ: `Domain/ContractFields.cs` (`GET /api/contracts/templates/fields`): họ tên, mã, ngày sinh, email, SĐT, số / ngày cấp / nơi cấp CCCD, địa chỉ thường trú / hiện tại (trống → thường trú), phòng ban, chức vụ, chức danh HĐ, số / loại / thời hạn / ngày ký / bắt đầu / kết thúc, `Luong`, `LuongBangChu` (`VietnameseNumber`), `PhuCap`, `PhuCapBangChu`, `NgayHienTai`, `Ngay` / `Thang` / `Nam`. Thông tin cố định của công ty gõ thẳng vào mẫu. Lương lấy theo **hợp đồng** (không phải phụ lục). File xuất chứa dữ liệu nhạy cảm (CCCD, địa chỉ, lương) — chỉ HR tải, không lưu lại.
- `BuildingBlocks/OfficeHub.BuildingBlocks/Documents/DocxTemplate.cs` (OpenXML, dùng chung với báo giá): thay ở thân, header, footer; trường bị Word tách nhiều run vẫn thay đúng, chữ xung quanh giữ định dạng.
- `GET /api/contracts/{id}/generate?templateId=` (HR) → tải `.docx` đã điền, **không lưu** — HR in, ký rồi tải bản ký lên mục file của hợp đồng. Hồ sơ đầy đủ lấy qua `IEmployeeDirectory.GetProfileAsync`.
- Endpoint mẫu (HR): `GET/POST /api/contracts/templates`, `GET /templates/{id}/file` (link tải mẫu gốc), `DELETE /templates/{id}`. FE: tab "Mẫu hợp đồng" + menu ⋯ "Xuất từ mẫu…".
- `ISalaryLookup` (project `OfficeHub.Modules.LaborContracts.Contracts`): lương hiệu lực tại ngày D cho Reporting ([reports.md](reports.md)).

**Ký điện tử** (nội bộ + OTP email): [contracts-esign.md](contracts-esign.md). Lịch sử sửa: [audit.md](audit.md). **Chưa có:** tự đổi trạng thái nhân viên thử việc → chính thức.
