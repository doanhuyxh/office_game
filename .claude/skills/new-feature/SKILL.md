---
name: new-feature
description: Làm một tính năng mới end-to-end cho OfficeHub trong module có sẵn — đọc nghiệp vụ, lên kế hoạch, endpoint BE (quyền, validation, phân trang), DB nếu cần, màn hình / component FE, MCP / thông báo nếu có, tài liệu + Sổ tay TEST, verify. Dùng khi thêm chức năng người dùng thấy được hoặc endpoint mới.
argument-hint: "[mô tả tính năng hoặc mã việc TEST-n]"
---

Tính năng: $ARGUMENTS (có mã `TEST-n` → đọc việc bằng `get_task` trước, như `/task`).

## 1. Đọc (chỉ file cần)

- [progress.md](../../architecture/progress.md) + [pitfalls.md](../../architecture/pitfalls.md).
- Nghiệp vụ: [business/README.md](../../business/README.md) → `index-*.md` → CHỈ file module liên quan. Cần sâu hơn → Sổ tay `TEST` (`search_wiki` → `get_wiki_page`).
- Luật phía sẽ sửa: [backend.md](../../rules/backend.md) · [frontend.md](../../rules/frontend.md) · MCP: [mcp.md](../../rules/mcp.md).
- Tìm code tương tự trong module để bắt chước (mẫu: BE `Modules/Organization`, FE `features/employees`).

## 2. Kế hoạch — chờ duyệt

- Thuộc module nào? Không thuộc module nào → skill `new-module`.
- Liệt kê: endpoint (method, route, quyền), bảng / cột (→ `add-migration`), biến cấu hình (→ `add-env-var`), màn hình / route FE (→ `new-page`), tool MCP (→ `add-mcp-tool`), sự kiện thông báo (→ `add-notification-event`), test.
- Chỗ chưa chốt (giới hạn, hành vi biên, ai được làm gì) → hỏi bằng câu hỏi có lựa chọn. Thêm gói NuGet / bun → hỏi.

## 3. Back-end

- `Features/<Nhóm>/<Nhóm>Endpoints.cs`: Minimal API, `TypedResults` + `Results<…>`, DTO `public sealed record` cạnh endpoint, map tay.
- Quyền **ở BE**: `.RequireAuthorization()` + `AuthPolicies.Hr` / `Manager`; manager chỉ bản thân + cấp dưới (`GetSubordinateIdsAsync`); dự án theo quyền thành viên. Guard FE không phải bảo mật.
- Quy tắc nghiệp vụ thuần trong `Domain/` + test trong `tests/OfficeHub.Modules.<M>.Tests`; endpoint chỉ điều phối.
- Validation `Validation` (key camelCase, tiếng Việt) → `ValidationProblem`; lỗi nghiệp vụ `Problems.Conflict / NotFound`.
- Thời gian `TimeProvider`, lưu UTC, trả `…Z`. Danh sách: `?page=&pageSize=` → `ToPagedAsync`. Tìm kiếm `Like.Contains`.
- Dữ liệu module khác: qua `*.Contracts`, không JOIN chéo schema.
- Token AI có cần gọi route này không? Có → thêm vào allowlist `AccessTokenAuth.IsAllowed` (và trang Sổ tay API 11.3 allowlist + SRS 11.4 bảng route).

## 4. Front-end

- Trong `features/<x>/`: `types/` (`I*` khớp DTO: camelCase, nullable, thời điểm chuỗi `…Z`) → `api/` (qua `services/api-client.ts`, query key) → `hooks/` (TanStack Query, invalidate theo key gốc) → `components/<ten-kebab>/index.tsx`.
- Màn hình mới → skill `new-page`. Dùng helper có sẵn (`components/common`, `utils`, `hooks`) trước.
- Nút gửi dữ liệu `loading={mutation.isPending}`; lỗi `fieldErrors` / `errorMessage` + `toast`; ngày giờ qua `utils/date.ts`; màu token theme; class Tailwind dạng chuẩn v4.
- FE không quyết định nghiệp vụ — chỉ hiển thị kết quả BE.

## 5. Tài liệu (cùng commit)

- Nghiệp vụ → `.claude/business/<module>.md` (≤ 8 KB, vượt thì tách + mục lục). Route mới → [routes.md](../../architecture/routes.md) / [routes-pages.md](../../architecture/routes-pages.md).
- Đối chiếu kế hoạch `docs/` (`BUSINESS_PLAN.md`, `ARCHITECTURE_V2.md`) — chỉ đổi trạng thái mục ([docs-rules.md](../../architecture/docs-rules.md)).
- Việc còn lại / để sau → việc mới trên bảng `TEST` (hỏi trước), không ghi vào file.

## 6. Kiểm + báo

- `/verify` theo phía đổi. Có giao diện → mở trình duyệt thật kiểm luồng chính, sáng / tối, mobile 375px. Luồng xuyên Api / Realtime / Mcp → e2e trên DB tạm ([e2e.md](../../architecture/e2e.md)), không DB production.
- Báo: file đã đổi, quyết định tự chọn cần chủ dự án xác nhận, kết quả kiểm (số test pass).
- Hỏi: cập nhật Sổ tay `TEST` (SRS nếu đổi nghiệp vụ, API nếu đổi endpoint) bằng subagent `wiki-docs`? Commit (`/commit`)? Cập nhật việc (`/officehub-update`)? Không tự làm.
