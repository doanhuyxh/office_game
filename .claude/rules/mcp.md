---
paths:
  - "backend/src/OfficeHub.Mcp/**"
  - "frontend/src/features/mcp-tools/**"
---

# Luật tool MCP (`OfficeHub.Mcp`)

Chi tiết: [.claude/business/mcp.md](../business/mcp.md) · nhóm tool: [.claude/business/mcp-tools.md](../business/mcp-tools.md) · Code Mode: [.claude/business/mcp-codemode.md](../business/mcp-codemode.md).

- Thêm / sửa / xoá tool trong `backend/src/OfficeHub.Mcp/Tools/*.cs` → cùng lượt sửa catalog `frontend/src/features/mcp-tools/utils/catalog.ts`
  (tên, tiêu đề, mô tả, tham số, loại read / write / destructive, endpoint), số lượng tool trong `mcp.md` và bảng nhóm trong `mcp-tools.md`.
- Tool gọi REST `/api/*` bằng token AI → route phải nằm trong allowlist (`AccessTokenAuth.IsAllowed`); đổi allowlist → sửa trang API 11.3 (allowlist) + SRS 11.4 (bảng route) trong Sổ tay `TEST`.
- Tool ghi dữ liệu: mô tả nói rõ là ghi, đúng loại write / destructive; không cho token AI duyệt / từ chối đơn hay vào / ra cột cần duyệt.
- Mô tả tool tiếng Việt, ngắn, nói khi nào dùng; thời điểm trả về là UTC `…Z`.
