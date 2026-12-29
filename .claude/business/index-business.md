# Nghiệp vụ — Kinh doanh & tài sản: kho tài liệu, tài sản / MXH, kinh doanh, báo giá, tài chính

> Một phần mục lục [README.md](README.md). Chỉ mở file của module cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Kho tài liệu / tài sản số: kho + quyền, tải thẳng S3, phiên bản, ban hành, hạn lưu trữ, thùng rác, dự án, bàn giao | [documents.md](documents.md) · [documents-security.md](documents-security.md) · xem trước chữ / HTML, làm mờ tài liệu Mật: [documents-preview.md](documents-preview.md) · tải lên là ban hành luôn / cấu hình duyệt (admin): [documents-publish.md](documents-publish.md) |
| Kho tài liệu: tài sản + vòng đời (trạng thái, phiên bản, ban hành, hạn lưu trữ, thùng rác) | [documents-lifecycle.md](documents-lifecycle.md) |
| Tài liệu trong văn phòng 3D: tủ hồ sơ / thư viện / bảng tin (E), kéo thả tải lên, chiếu lên màn hình phòng (`PinScreen`) | [office-documents.md](office-documents.md) |
| Tài sản công ty: thiết bị + dịch vụ / ghế, cấp phát / thu hồi, nhắc hạn, nghỉ việc còn giữ, quyền xem | [assets.md](assets.md) |
| Tài sản: endpoint `/api/assets`, front-end `features/assets`, test | [assets-api.md](assets-api.md) |
| Tài sản: rà soát quyền định kỳ, kiểm kê, xuất Excel, tool MCP | [assets-review.md](assets-review.md) |
| Tài sản: khấu hao, biên bản giao nhận (xác nhận trong app, Word theo mẫu), ảnh / hoá đơn thiết bị (S3) | [assets-handover.md](assets-handover.md) |
| Tài sản: tài khoản mạng xã hội (Facebook BM, token System User mã hoá, bàn giao), đăng bài lên Fanpage (`/social/facebook`, job đăng, hẹn giờ) | [assets-social.md](assets-social.md) · mỗi nền tảng MXH một trang / sub-tab / tiền tố API, thêm nền tảng mới ở đâu (TEST-207): [assets-social-platforms.md](assets-social-platforms.md) · quyền của token System User (`/me/permissions`, quyền OfficeHub cần, cảnh báo thiếu quyền — TEST-204): [assets-social-permissions.md](assets-social-permissions.md) · kiểm tra token 5 giờ + báo token hỏng (TEST-205): [assets-social-token-check.md](assets-social-token-check.md) · chi tiết Fanpage + đồng bộ 100 bài mới nhất + số tương tác (`social_page_posts`, `/social/facebook/pages/$pageId`, job 5 giờ — TEST-206): [assets-social-page-posts.md](assets-social-page-posts.md) · sửa bài đã hẹn còn chờ (`PUT /posts/{id}`, khoá đích `FOR UPDATE`, không đua với job đăng — TEST-208): [assets-social-post-edit.md](assets-social-post-edit.md) · ẩn / hiện lại / xoá bài của Fanpage trên Facebook (TEST-211): [assets-social-page-post-moderation.md](assets-social-page-post-moderation.md) · xem bình luận + trả lời bình luận dưới tên Trang (lấy thẳng từ Facebook, nhật ký `social_comment_replies`, chặn bấm trùng 30 giây, quyền `pages_manage_engagement` — TEST-212): [assets-social-comments.md](assets-social-comments.md) · xoá mềm bài ở `/social/facebook` (gỡ khỏi danh sách OfficeHub, không gọi Facebook, HR / Quản trị viên xem lại ở bộ lọc "Đã xoá" — TEST-214): [assets-social-post-delete.md](assets-social-post-delete.md) · chống đăng trùng khi thử lại, huỷ chỉ đích còn Chờ, lỗi ngoài dự kiến / đích kẹt báo đúng + chuông, timeout video 10 phút, job dọn ảnh / video không dùng (TEST-209): [assets-social-publish-safety.md](assets-social-publish-safety.md) |
| Tài khoản MXH: endpoint Facebook `/api/assets/social/facebook`, front-end, test, việc chưa làm | [assets-social-api.md](assets-social-api.md) |
| Tài sản → MXH → YouTube: kênh + bàn giao, số liệu kênh + 500 video công khai đồng bộ bằng YouTube Data API (API key, job 6 giờ), `/api/assets/social/youtube`, trang `/assets/youtube/$channelId` (TEST-297) | [assets-social-youtube.md](assets-social-youtube.md) |
| Kênh YouTube: ảnh bìa, lịch sử số liệu theo ngày (giữ vĩnh viễn), mức tăng 7 ngày, biểu đồ tăng trưởng `GET …/{id}/stats` (TEST-301) | [assets-social-youtube-stats.md](assets-social-youtube-stats.md) |
| Cấu hình YouTube: nút Kiểm tra dò quyền hạn của khoá API (gọi thử Gemini / Translation / Places, phân loại theo ErrorInfo.reason, cảnh báo quyền thừa) (TEST-299) | [assets-social-youtube-key-scope.md](assets-social-youtube-key-scope.md) |
| Tài chính — chứng từ đính kèm dòng sổ / đề nghị chi (S3 `finance/`), Excel sổ thu chi + sổ quỹ + tổng hợp | [finance-docs.md](finance-docs.md) |
| Báo giá: hạng mục hoặc link Google Docs / Sheets, chiết khấu (vượt ngưỡng → duyệt `quote_discount`), phiên bản, lập hợp đồng từ báo giá | [sales-quotes.md](sales-quotes.md) |
| Báo giá: xuất Word theo mẫu (trường, bảng lặp) + Excel bố cục cố định | [sales-quotes-export.md](sales-quotes-export.md) |
| Kinh doanh: khách hàng, cơ hội, hợp đồng bán, lịch thu, công nợ, ghi nhận thu (→ `IFinanceLedger`), nhắc hạn thu | [sales.md](sales.md) |
| Kinh doanh: API `/api/sales` | [sales-api.md](sales-api.md) |
| Kinh doanh: nguồn khách hàng (kênh, nền tảng, UTM, chiến dịch, link landing) — bản ghi JSON `customers.Attribution` | [sales-attribution.md](sales-attribution.md) |
| Kinh doanh: chống trùng khách theo SĐT / email, lượt khách quay lại (`customer_touches`), thông báo khách quay lại, gộp khách trùng | [sales-duplicates.md](sales-duplicates.md) |
| Kinh doanh: webhook nhận khách hàng từ hệ thống ngoài (Zapier, Make, form website) — kết nối, khoá `X-Webhook-Key`, nhật ký, trang `/sales/webhooks` | [sales-webhooks.md](sales-webhooks.md) |
| Tài chính: quyền theo chức vụ (`IFinanceAccess`), quỹ, sổ thu chi, khoá sổ, đề nghị chi qua bước duyệt `Finance` | [finance.md](finance.md) |
| Tài chính: API `/api/finance` | [finance-api.md](finance-api.md) |
| Tổng quan giám đốc (back-end + giao diện tab Tổng quan / Dự báo ở `/finance`): thu / chi / lãi 12 tháng theo mảng, công nợ quá hạn + tuổi nợ, pipeline có trọng số (`ISalesOutlook`), dự án lỗ / sắp vượt ngân sách ngày công | [finance-dashboard.md](finance-dashboard.md) |
| Tổng quan giám đốc: giao diện tab Tổng quan / Dự báo (TEST-223) | [finance-dashboard-ui.md](finance-dashboard-ui.md) |
| Dự báo dòng tiền 13 tuần (back-end): đợt thu, công nợ quá hạn, cơ hội × xác suất, lương, gia hạn dịch vụ, đề nghị chi, khoản định kỳ dự kiến; cấu hình ngày trả lương / số ngày trễ; đường Thận trọng / Kỳ vọng | [finance-forecast.md](finance-forecast.md) |
