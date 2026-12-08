# MCP Code Mode (TEST-272)

> Về [mcp.md](mcp.md) · danh sách tool [mcp-tools.md](mcp-tools.md). Phần agent-runner (`runner.mcp_codemode`, TEST-273): mục [Agent-runner](#agent-runner-test-273).

## Vì sao

Với cách gọi tool thông thường, schema của mọi tool được gửi lại ở **mỗi lượt** gọi model, và kết quả trung gian của từng tool đều vào context. Phiên chat / họp của agent-runner chỉ có tool MCP (không Bash), nên một câu hỏi nhiều bước tốn nhiều lượt và token. Code Mode cho model viết JS gọi nhiều tool **đọc** trong một lần; chỉ giá trị `return` vào context, và schema gần như cố định (2 tool + tool ghi của hồ sơ).

Đo trên DB tạm (2026-12-07): `?profile=chat` 81 tool / 60 KB → `?profile=chat&codemode=1` 12 tool / 14 KB; `meeting` + codemode 10 tool / 9 KB; codemode không hồ sơ 43 tool / 45 KB (đủ 112 tool: 91 KB).

## Bật

`/mcp?codemode=1` (`1` / `true`, kèm hoặc không `profile`). Không có → như cũ, `search_tools` / `execute` bị ẩn. `tools/list` khi bật (`ToolProfiles.Listed`):

- `search_tools`, `execute`;
- **tool GHI của hồ sơ**, vẫn gọi trực tiếp (chat: `send_chat_message`, `comment_task`…; meeting: `speak_in_meeting`, `pass_turn`…; không hồ sơ: mọi tool ghi). Không được chỉ trả 2 tool: `execute` không gọi được tool ghi, bot sẽ không trả lời / phát biểu được;
- `view_attachment` (`ToolProfiles.DirectReads`): trả **ảnh** cho model xem, script không dùng được → gọi trực tiếp;
- tool đọc khác: ẩn, dùng qua `search_tools` → `execute`.

Gọi thẳng một tool không có trong danh sách vẫn chạy như trước (hồ sơ không phải lớp bảo mật; quyền do Api theo token).

## `search_tools(query?, limit = 8)`

Tool đọc gọi được trong `execute` ở hồ sơ hiện tại (`ToolProfiles.CallableInExecute`), khớp **nguyên từ** không phân biệt dấu (mỗi từ: tên +3, tiêu đề +2, mô tả +1; cả cụm có trong tiêu đề +4 / mô tả +2; tiêu đề nằm trong cụm +3 — "dự án trễ" ra `list_projects` đầu tiên, không lẫn "du" / "an" trong từ khác), trả chữ ký TypeScript sinh từ `inputSchema` thật của SDK + tiêu đề + mô tả (≤ 600 ký tự — mô tả có các trường kết quả vì tool chưa có `outputSchema`):

```text
// Dự án — Dự án tôi xem được (…)
officehub.list_projects(args: { mine?: boolean = false /* true = chỉ dự án tôi là thành viên */; includeClosed?: boolean = false /* … */ }): Promise<any>
```

Bỏ trống `query` → danh mục `tên — tiêu đề` của mọi tool đọc. `limit` 1–20.

## `execute(code)`

`code` là **thân một hàm async**: `await officehub.<tool>(args)` → kết quả đã `JSON.parse` (chữ không phải JSON giữ nguyên chuỗi); `Promise.all` để gọi song song; lỗi tool → `throw Error(message)`, bắt bằng `try / catch`; `return` giá trị cuối (JSON.stringify). Không `return` → `null`.

| Giới hạn (`SandboxLimits.Default`) | Giá trị |
| --- | --- |
| Thời gian cả lần chạy (gồm chờ tool) | 20 giây |
| Bộ nhớ Jint | 32 MB |
| Câu lệnh / độ sâu đệ quy / mảng | 500.000 / 64 / 100.000 phần tử |
| Lời gọi tool | 30 / lần, 4 song song |
| `return` | ≤ 20 KB (vượt → lỗi bảo lọc / tóm tắt, không cắt âm thầm) |
| Code | ≤ 20.000 ký tự |
| Script chạy cùng lúc / bản Mcp | 16 (đợi ≤ 5 giây rồi báo bận) |

Không có `fetch`, `setTimeout`, `require`, `process`, `console`, CLR interop — script chỉ ra ngoài được qua `officehub`. Lỗi script / vượt giới hạn → kết quả `isError` với thông điệp tiếng Việt (kèm số dòng — dòng 1 là dòng đầu của `code`).

**Rào chắn (giai đoạn 1)**: chỉ tool `ReadOnly = true` trong hồ sơ, trừ `search_tools` / `execute` (không gọi lồng) và `view_attachment`. Tool ghi → lỗi "là tool GHI — gọi trực tiếp", không tới Api.

## Cài đặt

- `Infrastructure/CodeSandbox.cs`: Jint 4, vòng sự kiện tự viết (không dùng TaskInterop / RegisterPromise thử nghiệm của Jint): mỗi `officehub.x()` là Promise JS thường; CLR giữ resolve / reject + Task của tool, chờ Task xong thì resolve trên **cùng một luồng riêng** (Engine không an toàn đa luồng; giới hạn bộ nhớ Jint đo theo luồng), chạy hàng đợi microtask. Hết giờ / lỗi → huỷ các tool con còn chạy.
- `Tools/CodeModeTools.cs`: tool con lấy từ `McpServerOptions.ToolCollection` (chính tool SDK đã đăng ký), gọi `McpServerTool.InvokeAsync` với `RequestContext` mới (cùng `Services` / `User` của request). Không reflection lên method, không danh sách thứ hai.
- `Infrastructure/ToolCallObserver.cs`: việc chung quanh một lần chạy tool — gán `OfficeHubApi.CurrentTool` (header `X-Mcp-Tool` → nhật ký AI), `BotPresenceReporter.Report` (bong bóng 3D, luồng hoạt động), log thời gian. Call-tool filter (`Program.cs`) và từng tool con trong `execute` đều đi qua đây (filter của SDK không chạy cho lời gọi lồng). Là phương thức async riêng nên giá trị AsyncLocal chỉ sống trong một lần gọi: tool con chạy song song không ghi đè tên nhau, tên `execute` của lời gọi cha giữ nguyên. Nhật ký AI chỉ có request Api của tool con (`execute` tự nó không gọi Api).

## Agent-runner (TEST-273)

- `agents.yaml` → `runner.mcp_codemode: [chat, meeting]` (mặc định `[]` = tắt; chỉ nhận `chat` / `meeting`, phiên việc chưa bật). Bật → URL MCP của phiên đó thêm `codemode=1` cạnh `profile` (`mcpConfig`), prompt chat / họp thêm đoạn "CHẾ ĐỘ CODE MODE" (`codeModeNote`): tool đọc chính (`get_my_role`, `read_chat`, `get_my_meeting`) gọi trong `execute` bằng `Promise.all`, tool khác tìm bằng `search_tools`; tool GHI (`send_chat_message`, `mark_chat_read`, `speak_in_meeting`…) và `view_attachment` gọi trực tiếp — không nêu rõ thì model nhỏ hay đặt `mark_chat_read` vào `execute`.
- `doctor` / `start`: có `mcp_codemode` → bước "kiểm tra MCP Code Mode" gọi `tools/list ?profile=<loại>&codemode=1`; thiếu `execute` / `search_tools` (máy chủ chưa có TEST-272) → cảnh báo, **tạm tắt Code Mode cho loại phiên đó** (chạy như cũ), không tắt agent.
- Đo thật (Claude Code + Haiku, cùng câu "dự án nào trễ, bao nhiêu việc quá hạn", DB tạm 2026-12-07): không Code Mode $0.0096 / 7 lượt / cache ghi 38,8k; Code Mode $0.0036 / 6 lượt / cache ghi 9,5k — trả lời đúng, nhật ký AI ghi tên tool con. So theo adapter trên "Mức dùng AI" sau khi bật ở máy thật.
- Test: `agent-runner/tests/codemode.test.ts`.

## Để sau

Tool ghi trong `execute` (có hạn mức số lần ghi); `outputSchema` cho tool (chữ ký có kiểu kết quả).

## Kiểm tra

- `tests/OfficeHub.Mcp.Tests/CodeModeTests.cs`: `tools/list` theo hồ sơ có / không codemode, rào chắn, chữ ký từ schema thật (không lộ tham số DI), sandbox (Promise.all, lỗi tool, vòng lặp vô hạn, bộ nhớ, đệ quy, 20 KB, Promise treo, cú pháp, không fetch, hết giờ khi chờ tool, trần 30 / 4 song song), header `X-Mcp-Tool` đúng tên từng tool con khi chạy song song.
- E2E `scripts/dev/mcp-codemode-e2e.ts` (Api + Mcp thật, DB tạm + `PG_CONTAINER`): 20/20 (2026-12-07) — dự án trễ kèm số việc quá hạn qua một `execute`, nhật ký AI ghi `list_projects` / `list_project_tasks`, không dòng nào mang tên `execute`.
