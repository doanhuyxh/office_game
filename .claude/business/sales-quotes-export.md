# Báo giá — xuất Word / Excel (module Sales)

> Code: `backend/src/Modules/Sales/OfficeHub.Modules.Sales/Infrastructure/QuoteDocument.cs`, `QuoteWorkbook.cs`; endpoint `GET /api/sales/quotes/{id}/export.docx` · `/export.xlsx` ([sales-quotes.md](sales-quotes.md)). Báo giá không có hạng mục (soạn ở Google Docs / Sheets, TEST-331) → 409, không sinh file. Về [README.md](README.md).

## Mẫu Word

Engine dùng chung `BuildingBlocks/Documents/DocxTemplate` (chuyển từ LaborContracts 2026-11-08, cùng `VietnameseNumber`): `{{Truong}}` + **bảng lặp** — mọi dòng bảng chứa trường tiền tố `HM_` được nhân theo hạng mục. Trường: `SoBaoGia, NgayBaoGia, HieuLucDen, TieuDe, KhachHang, MaSoThue, DiaChiKhach, DienThoaiKhach, EmailKhach, NguoiLienHe, NguoiPhuTrach, TongTien, TyLeChietKhau, ChietKhau, TruocThue, ThueSuat, TienThue, TongCong, TongCongBangChu, DieuKhoan, GhiChu` + dòng `HM_STT, HM_NoiDung, HM_DonVi, HM_SoLuong, HM_DonGia, HM_ThanhTien, HM_Nhom, HM_MoTa`. Mẫu mặc định (A4, Times New Roman) sinh bằng code (`QuoteDocument.DefaultTemplate`).

## Excel (`QuoteWorkbook`, TEST-330)

Bố cục cố định theo mẫu báo giá công ty (không tải mẫu lên), ClosedXML, Arial 10. Sheet "Báo giá chi tiết": tiêu đề, thông tin (số, khách, người liên hệ, MST, địa chỉ, ĐT / email, người phụ trách, ngày, hiệu lực, ghi chú) → bảng STT / Hạng mục / Mô tả chi tiết / ĐVT / SL / Đơn giá / Thành tiền; mỗi nhóm một mục A, B… (`QuoteRules.Sections`, STT đánh lại từng mục) + "Cộng mục X"; không nhóm nào → bảng phẳng, dòng "CỘNG". Thành tiền `ROUND(E*F,0)`, cộng / chiết khấu (chỉ khi > 0) / VAT là công thức làm tròn như `QuoteRules` → khách sửa SL / đơn giá / % là tự tính; lưu kèm giá trị đã tính (`EvaluateFormulasBeforeSaving`) để xem nhanh trên điện thoại vẫn có số. Cố định + lặp hàng tiêu đề khi in, in ngang vừa 1 trang ngang. Sheet "Điều khoản" khi có `terms`: dòng `1. …` / `2) …` là tiêu đề, dòng khác là gạch đầu dòng. **Không** có sheet tiến độ, chi phí duy trì, thời gian hoàn thành (chủ dự án chốt).
