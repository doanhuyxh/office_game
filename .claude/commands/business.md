---
description: Tra quy tắc nghiệp vụ OfficeHub của một module (chấm công, nghỉ phép, dự án, tài chính, MCP, agent-runner, văn phòng 3D…) hoặc một câu hỏi nghiệp vụ.
argument-hint: "[module hoặc câu hỏi, vd. attendance / quyền xem dự án đã đóng]"
---

Tra nghiệp vụ: $ARGUMENTS

1. Đọc `.claude/business/README.md` → chọn file mảng `index-*.md` (hoặc `grep -rn "<từ khoá>" .claude/business/index-*.md`) → CHỈ mở file module đó (và file phần trong mục "Chi tiết" nếu cần).
2. Trả lời ngắn: quy tắc liên quan, ai được làm gì (vai trò / policy, phạm vi manager), API + quyền, nơi đặt code (module / feature), quyết định đã chốt, phần chưa làm.
3. File không trả lời được → Sổ tay dự án `TEST` (cây "SRS OfficeHub" / "API OfficeHub": `search_wiki`, rồi `get_wiki_page` đúng trang — không đọc cả sổ tay). Vẫn thiếu → kiểm code; không có thì nói rõ là chưa có, không tự bịa.
4. Tài liệu khác code → tin code và cảnh báo `⚠️ Nghiệp vụ lệch code: …` (file, tài liệu ghi gì, code ở đâu làm gì); đề xuất sửa, không tự sửa vì người dùng chỉ hỏi.
