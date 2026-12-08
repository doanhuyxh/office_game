# Chia sẻ sổ tay — schema và API

> Phần của [projects-wiki-share.md](projects-wiki-share.md) — schema `projects` (migration `WikiShareLinks`, `WikiShareScope`) và API chia sẻ công khai.

## Schema `projects` (migration `WikiShareLinks`, `WikiShareScope`)

- `wiki_share_links` (`[Audited]` — `TokenHash` / `PasswordHash` tự che trong lịch sử): `Id`, `ProjectId` (FK cascade → `projects`), `Scope` (`all` | `pages`, TEST-230),
  `RootPageId?` (FK restrict → `wiki_pages`; link kiểu cũ — không dùng nữa, link mới để null), `Label` ≤ 200, `RecipientName` ≤ 200, `TokenHash` (64, unique `ux_wiki_share_links_token`), `PasswordHash?`, `ExpiresAt`, `RevokedAt` + `RevokedByName`,
  `CreatedAt` / `CreatedByUserId` (tài khoản nhận chuông) / `CreatedByName`, `ViewCount`, `LastViewedAt`, `LastNotifiedAt`. Index `ix_wiki_share_links_project_page` (ProjectId, RootPageId).
- `wiki_share_link_pages` (TEST-230): PK (`LinkId`, `PageId`), `LinkId` FK cascade, `PageId` FK restrict → `wiki_pages`, `IncludeChildren`. Migration `WikiShareScope` chép mỗi link cũ
  thành `Scope = pages` + một dòng (`RootPageId`, `IncludeChildren`) rồi bỏ cột `IncludeChildren` — **link đã gửi khách vẫn dùng được, token / URL không đổi**.
- `wiki_share_views`: `Id`, `LinkId` (FK cascade), `At`, `Ip` (64), `UserAgent` (300). Index `ix_wiki_share_views_link_at` (LinkId, At).

## API

| Route | Ai | Ghi chú |
| --- | --- | --- |
| `POST /api/projects/{id}/wiki/shares` `{scope, pages: [{pageId, includeChildren}], days?, expiresOn?, label?, recipientName?, password?}` | quản lý dự án / HR, cookie | → `{id, token, expiresAt, share}`; `scope` trống = `pages`; `pageId` + `includeChildren` (cũ) = viết tắt một trang; sai → 400 (`pages` / `scope`) |
| `GET /api/projects/{id}/wiki/shares?pageId=` | quản lý dự án / HR | mọi link của dự án, mới nhất trước, không token; `pageId` tuỳ chọn = chỉ link có chứa trang đó (kể cả qua kèm con / toàn bộ); `scope`, `pageCount`, `pages` [{id, title, includeChildren, deleted}], `status` active / expired / revoked / gone, `hasPassword`, `viewCount`, `lastViewedAt` |
| `DELETE /api/projects/{id}/wiki/shares/{shareId}` | quản lý dự án / HR | thu hồi (204, lặp lại vẫn 204) |
| `GET /api/projects/{id}/wiki/shares/{shareId}/views?page=&pageSize=` | người tạo link, quản lý dự án, HR | `{items: [{at, ip, userAgent}], total, page, pageSize}` (≤ 100 / trang) |
| `GET /api/projects/public/wiki-shares/{token}` | ẩn danh | `{projectName, rootPageId, pages: [{id, parentId, title}], expiresAt, recipientName, requiresPassword, locked, notSharedHref}` — `rootPageId` = trang đầu của cây (null khi cây rỗng), `parentId` theo cây chia sẻ |
| `POST …/public/wiki-shares/{token}/unlock` `{password}` | ẩn danh | 204 + cookie; sai 400; quá số lần 429 |
| `GET …/public/wiki-shares/{token}/pages/{pageId}` | ẩn danh | `{id, parentId, title, summary, content, updatedAt, path}` — content đã đổi link; trang ngoài bản chia sẻ 404 |

Nhóm công khai `AllowAnonymous` (không dùng cookie đăng nhập), rate-limit **60 request / phút / IP / đường dẫn** (policy `projects-wiki-share`, đăng ký ở `ProjectsModule`),
mọi phản hồi có `X-Robots-Tag: noindex, nofollow` + `Cache-Control: no-store`. Không trả tên người sửa, id dự án hay trang ngoài bản chia sẻ.
