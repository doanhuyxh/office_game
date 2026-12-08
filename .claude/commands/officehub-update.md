---
description: Cập nhật tiến độ một việc dự án TEST trên OfficeHub (tick checklist + bình luận kết quả + chuyển trạng thái theo workGuide), sau khi người dùng đồng ý nội dung.
argument-hint: "[mã việc, vd. TEST-280]"
---

Cập nhật tiến độ việc $ARGUMENTS trên OfficeHub.

1. `get_task` lấy checklist, trạng thái, `dependsOn`, bình luận gần nhất; `get_project TEST` lấy `workGuide` + cột; `git log` / `git status` để biết phần nào đã làm, đã commit chưa.
2. Soạn và **cho người dùng xem trước**:
   - checklist sẽ tick (chỉ mục đã làm và đã kiểm; làm khác mô tả thì ghi cách làm thực tế),
   - bình luận kết quả tiếng Việt: đã làm gì, commit (hash), quyết định / mặc định tự chọn cần chủ dự án xác nhận, cách kiểm (`/verify`, e2e, trình duyệt — kèm số pass), tài liệu: SRS / API đã cập nhật trang nào (hoặc "không đổi"), đối chiếu kế hoạch (mục nào hoặc "không thuộc kế hoạch"), việc còn lại / rủi ro,
   - trạng thái sẽ chuyển (thường "Chờ review").
3. Chờ người dùng đồng ý rõ ràng rồi mới gọi `update_task` / `comment_task` / `update_task_status`.
4. Trạng thái: chỉ chuyển theo `workGuide`. KHÔNG BAO GIỜ chuyển vào / ra trạng thái cần duyệt hay "Xong" qua MCP (người thật duyệt trên web). Việc còn `waitingOn > 0` → không chuyển được, báo việc đang chờ.
5. Việc còn lại / để sau → tạo việc mới trên bảng `TEST` (hỏi trước), không ghi vào file local. Không dán ảnh base64 (dùng `create_upload`); không ghi tiến độ vào sổ tay.
