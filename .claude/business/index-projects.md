# Nghiệp vụ — Dự án: thành viên, công việc, cột trạng thái, sổ tay, tài chính dự án, CR

> Một phần mục lục [README.md](README.md). Chỉ mở file của module cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Dự án: thành viên, phân bổ, mốc nghiệm thu, công việc, ngày công, `IProjectDirectory` (kho tài liệu dự án), chép dự án cũ từ Documents | [projects.md](projects.md) |
| Dự án — bảng endpoint `/api/projects` (dự án, thành viên, phân bổ, mốc, cột, việc, bình luận) | [projects-api.md](projects-api.md) |
| Dự án — schema `projects` (bảng, migration) + giao diện `/projects` | [projects-schema-ui.md](projects-schema-ui.md) |
| Dự án — thứ tự danh sách theo người: dự án làm việc gần nhất lên đầu (TEST-275) | [projects-recents.md](projects-recents.md) |
| Dự án — hợp đồng (nhiều HĐ / dự án), chốt phân bổ tháng, chi phí nhân công từ lương, thu / chi gắn dự án, lãi / lỗ | [projects-finance.md](projects-finance.md) |
| Dự án — tổng quan tiến độ: % hoàn thành, % thời gian, mốc tiếp, tình trạng Đúng tiến độ / Có rủi ro / Trễ | [projects-progress.md](projects-progress.md) |
| Dự án — phòng ban tham gia (chủ trì), nhân viên phòng ban xem dự án chỉ đọc, tab Phụ lục quyền hạn (sinh từ `ProjectViewer`) | [projects-departments.md](projects-departments.md) |
| Công việc dự án: cột trạng thái tự do (tên / màu / thứ tự, hoàn thành, cần người duyệt), quyền sửa theo chức vụ, quy trình đi lần lượt, lịch sử, BOT / MCP | [projects-tasks.md](projects-tasks.md) |
| Công việc dự án — quy trình chuyển trạng thái `TaskWorkflow` (người và BOT) | [projects-tasks-workflow.md](projects-tasks-workflow.md) |
| Tab Công việc chế độ xem Danh sách (nút Cột / Danh sách nhớ theo trình duyệt, nhóm theo thứ tự cột, nhóm Xong thu gọn, lọc / sắp xếp / tìm ở client, đổi trạng thái trên dòng, chỉ xem, trạng thái tải / lỗi / trống — TEST-192) · danh sách việc bản gọn `?summary=true` cho web, hộp thoại lấy mô tả từ chi tiết, giảm truy vấn (TEST-240) | [projects-task-list.md](projects-task-list.md) |
| Tải trang chi tiết dự án: chi tiết + việc song song (loader route, prefetch rê chuột ở /projects), `staleTime` 30 giây, khung kanban giả, `ProjectLiveUpdates` làm mới khoá hẹp (TEST-241) | [projects-loading.md](projects-loading.md) |
| Ảnh / tệp đính kèm bình luận việc (vé S3, dán ảnh trên web, MCP create_upload / comment_task / view_attachment) | [projects-comment-files.md](projects-comment-files.md) |
| Biên bản / ảnh nghiệm thu mốc (vé S3, 10 tệp / mốc, quyền quản lý + HR, dự án đóng 409) | [projects-milestone-files.md](projects-milestone-files.md) |
| Huỷ nghiệm thu mốc (lý do bắt buộc, chặn khi đợt đã có tiền thu, trả lại hạn đợt thu, báo kế toán) | [projects-milestone-unaccept.md](projects-milestone-unaccept.md) |
| Link tải tệp từ thiết bị khác cho bình luận việc (trang công khai `/u/{token}`, QR, thu hồi, TEST-175) | [projects-comment-upload-links.md](projects-comment-upload-links.md) |
| Người theo dõi việc (followers: thêm / bỏ, lịch sử Follow / Unfollow, MCP `followers`) + cột "Đánh thức bot theo dõi" (`wakeFollowers`, Telegram `column_entered` + webhook `task.column_entered` cho bot theo dõi; TEST-178 bỏ người review) | [projects-task-followers.md](projects-task-followers.md) |
| Đánh thức bot theo dõi `column_entered` (`FollowerWakeRules`) | [projects-task-followers-wake.md](projects-task-followers-wake.md) |
| Dự án đã đóng: thành viên chỉ bình luận, quản lý dự án + HR làm đầy đủ (việc + kho tài liệu), token AI không ghi, mở lại (TEST-213) | [projects-closed.md](projects-closed.md) |
| Sổ tay dự án (wiki): trang Markdown theo cây ≤ 4 cấp, mọi phiên bản + khôi phục, sửa đồng thời `baseVersion` → 409, tìm theo nội dung + đoạn trích, khoá trang, quyền đọc / sửa / quản lý, token AI tạo / sửa / nối thêm (TEST-215) · tab "Sổ tay" trên web (TEST-217) | [projects-wiki.md](projects-wiki.md) · [projects-wiki-ui.md](projects-wiki-ui.md) · bố cục + kéo rộng cột trang (TEST-293): [projects-wiki-ui-layout.md](projects-wiki-ui-layout.md) · tool MCP sổ tay: [projects-wiki-mcp.md](projects-wiki-mcp.md) · API: [projects-wiki-api.md](projects-wiki-api.md) · chia sẻ công khai có thời hạn — toàn bộ sổ tay / chọn nhiều trang (TEST-228, TEST-230): [projects-wiki-share.md](projects-wiki-share.md) · schema + API chia sẻ: [projects-wiki-share-api.md](projects-wiki-share-api.md) · giao diện chia sẻ + trang `/s/$token` (TEST-229): [projects-wiki-share-ui.md](projects-wiki-share-ui.md) · thao tác hàng loạt trên việc: [projects-task-bulk.md](projects-task-bulk.md) |
| Hướng dẫn riêng của cột cho bot được đánh thức (`Guide` ≤ 10 000, chỉ hiệu lực khi bật đánh thức, token AI không sửa; `get_task` → `columnGuide`, `get_project` không trả nội dung) — TEST-186 | [projects-column-guides.md](projects-column-guides.md) |
| Yêu cầu thay đổi (CR) của dự án → phụ lục hợp đồng bán (tăng / giảm giá trị, đợt thu mới) | [projects-changes.md](projects-changes.md) |
