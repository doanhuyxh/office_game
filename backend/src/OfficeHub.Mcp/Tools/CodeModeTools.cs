using System.ComponentModel;
using System.Globalization;
using System.Text;
using System.Text.Json;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using OfficeHub.Mcp.Infrastructure;

namespace OfficeHub.Mcp.Tools;

/// <summary>
/// MCP Code Mode (TEST-272): <c>/mcp?codemode=1</c> → <c>tools/list</c> chỉ còn 2 tool này + tool GHI của hồ sơ (<see cref="ToolProfiles.Listed"/>), thay
/// cho ~100 schema tool đọc gửi lại ở mọi lượt. Model tìm chữ ký tool bằng <c>search_tools</c> rồi viết JS gọi nhiều tool đọc trong một lần
/// <c>execute</c> — kết quả trung gian ở lại trong sandbox, chỉ giá trị <c>return</c> vào context.
/// <para>
/// Giai đoạn 1: <c>execute</c> chỉ gọi tool ĐỌC trong hồ sơ (<see cref="ToolProfiles.CallableInExecute"/> — rào chắn thật). Mỗi tool con chạy qua
/// <see cref="ToolCallObserver"/> nên audit (<c>X-Mcp-Tool</c>), bong bóng 3D, luồng hoạt động ghi đúng tên tool con; quyền vẫn do Api kiểm theo token.
/// </para>
/// </summary>
[McpServerToolType]
public sealed class CodeModeTools
{
    private const int DefaultLimit = 8, MaxLimit = 20, DescriptionChars = 600;

    [McpServerTool(Name = ToolProfiles.SearchTools, Title = "Tìm tool cho script", ReadOnly = true, OpenWorld = false)]
    [Description("Code Mode: tìm tool ĐỌC dùng được trong execute theo từ khoá (tiếng Việt / tiếng Anh, tên tool, vd \"dự án trễ\", \"task comments\", \"nghỉ phép\"). " +
                 "Trả chữ ký kiểu TypeScript: officehub.<tool>(args: {...}) + mô tả (các trường kết quả). Bỏ trống query = danh mục mọi tool (tên — tiêu đề). " +
                 "Tool GHI không có ở đây: gọi trực tiếp như tool thường.")]
    public static string SearchTools(McpServer server, IHttpContextAccessor http,
        [Description("Từ khoá; bỏ trống = danh mục tên — tiêu đề của mọi tool")] string? query = null,
        [Description("Số tool tối đa trả chữ ký (1–20, mặc định 8)")] int limit = DefaultLimit)
    {
        var profile = ToolProfiles.Parse(http.HttpContext?.Request.Query[ToolProfiles.QueryKey]);
        return Search(Callable(server.ServerOptions.ToolCollection?.Select(t => t.ProtocolTool), profile), query, limit);
    }

    [McpServerTool(Name = ToolProfiles.Execute, Title = "Chạy script gọi tool", ReadOnly = true, OpenWorld = false)]
    [Description("Code Mode: chạy JavaScript (sandbox, không mạng / file) gọi nhiều tool ĐỌC trong một lần, chỉ trả kết quả cuối — dùng cho câu hỏi cần nhiều bước / " +
                 "nhiều lời gọi (vd mọi dự án trễ kèm số việc quá hạn). Code là THÂN một hàm async: `const p = await officehub.list_projects({})` (kết quả đã parse JSON), " +
                 "song song bằng `await Promise.all([...])`, lỗi tool bắt bằng try / catch (e.message), cuối cùng `return` giá trị cần (JSON.stringify, tối đa 20 KB — " +
                 "chỉ trả trường cần, đếm thay vì liệt kê). Tên + tham số tool: search_tools trước, không đoán. Chỉ tool ĐỌC (tool ghi gọi trực tiếp, view_attachment gọi trực tiếp). " +
                 "Giới hạn: 20 giây, 30 lời gọi tool / lần (4 song song), 32 MB. Không có fetch / setTimeout / require; console không có — mọi thứ cần xem phải return.")]
    public static async Task<string> Execute(RequestContext<CallToolRequestParams> context, IHttpContextAccessor http,
        [Description("Thân hàm async JavaScript, kết thúc bằng return <giá trị>")] string code,
        CancellationToken ct)
    {
        var profile = ToolProfiles.Parse(http.HttpContext?.Request.Query[ToolProfiles.QueryKey]);
        var tools = context.Server.ServerOptions.ToolCollection;
        var invoke = Invoker(
            name => tools is not null && tools.TryGetPrimitive(name, out var t) ? t : null,
            profile,
            context.Services,
            (tool, args, token) => tool.InvokeAsync(new RequestContext<CallToolRequestParams>(context.Server, context.JsonRpcRequest,
                new CallToolRequestParams { Name = tool.ProtocolTool.Name, Arguments = args })
            {
                Services = context.Services,
                User = context.User,
                MatchedPrimitive = tool,
            }, token).AsTask());
        return await CodeSandbox.RunAsync(code, invoke, SandboxLimits.Default, ct) ?? "null";
    }

    /// <summary>
    /// Bộ gọi tool con cho sandbox: kiểm rào chắn (<see cref="ToolProfiles.CallableInExecute"/>), đọc đối số JSON, chạy qua
    /// <see cref="ToolCallObserver"/> (audit + presence đúng tên tool con), lấy chữ kết quả; tool trả lỗi → <see cref="McpException"/> cho script.
    /// </summary>
    internal static SandboxToolInvoker Invoker(Func<string, McpServerTool?> lookup, string? profile, IServiceProvider? services,
        Func<McpServerTool, IDictionary<string, JsonElement>, CancellationToken, Task<CallToolResult>> call) => async (name, argsJson, ct) =>
    {
        var tool = lookup(name) ?? throw new McpException($"Không có tool \"{name}\" — tìm tên đúng bằng search_tools");
        if (!ToolProfiles.CallableInExecute(profile, name, tool.ProtocolTool.Annotations?.ReadOnlyHint == true))
            throw new McpException(tool.ProtocolTool.Annotations?.ReadOnlyHint == true
                ? $"Tool \"{name}\" không dùng được trong execute ở phiên này — gọi trực tiếp nếu có trong danh sách tool"
                : $"\"{name}\" là tool GHI — execute chỉ gọi tool đọc; gọi trực tiếp tool này");

        var args = Arguments(argsJson);
        var result = await ToolCallObserver.RunAsync(services, name, args, async () =>
        {
            try { return await call(tool, args, ct); }
            catch (McpException e) { return Error(e.Message); }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                services?.GetService<ILogger<CodeModeTools>>()?.LogWarning(e, "Tool {Tool} lỗi trong execute", name);
                return Error($"Lỗi khi chạy tool {name}");
            }
        });

        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(b => b.Text));
        if (result.IsError == true) throw new McpException(text.Length > 0 ? text : $"Tool {name} lỗi");
        if (text.Length == 0 && result.Content.Count > 0)
            throw new McpException($"Tool {name} trả nội dung không phải chữ — gọi trực tiếp, không qua execute");
        return text;
    };

    private static CallToolResult Error(string message) => new() { IsError = true, Content = [new TextContentBlock { Text = message }] };

    /// <summary>JSON đối số từ script → từ điển cho CallToolRequestParams; phải là object.</summary>
    internal static Dictionary<string, JsonElement> Arguments(string? json)
    {
        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "{}" : json);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new McpException("Đối số tool phải là object, vd officehub.get_task({ task: \"TEST-1\" })");
            return doc.RootElement.EnumerateObject().ToDictionary(p => p.Name, p => p.Value.Clone(), StringComparer.Ordinal);
        }
        catch (JsonException) { throw new McpException("Đối số tool không phải JSON hợp lệ"); }
    }

    /// <summary>Tool gọi được trong execute ở hồ sơ <paramref name="profile"/>, theo tên.</summary>
    internal static IReadOnlyList<Tool> Callable(IEnumerable<Tool>? tools, string? profile) =>
        (tools ?? []).Where(t => ToolProfiles.CallableInExecute(profile, t.Name, t.Annotations?.ReadOnlyHint == true))
            .OrderBy(t => t.Name, StringComparer.Ordinal).ToList();

    /// <summary>Kết quả search_tools: trống → danh mục "tên — tiêu đề"; có từ khoá → chữ ký các tool khớp nhiều từ nhất.</summary>
    internal static string Search(IReadOnlyList<Tool> tools, string? query, int limit)
    {
        if (string.IsNullOrWhiteSpace(query))
            return $"{tools.Count} tool đọc dùng được trong execute (search_tools với từ khoá để xem chữ ký):\n" +
                   string.Join('\n', tools.Select(t => $"{t.Name} — {t.Title ?? t.Annotations?.Title}"));

        var words = Padded(query).Split(' ', StringSplitOptions.RemoveEmptyEntries).Distinct().ToArray();
        var hits = tools
            .Select(t => (Tool: t, Score: Score(t, words)))
            .Where(x => x.Score > 0)
            .OrderByDescending(x => x.Score).ThenBy(x => x.Tool.Name, StringComparer.Ordinal)
            .Take(Math.Clamp(limit, 1, MaxLimit))
            .Select(x => Signature(x.Tool))
            .ToList();
        return hits.Count == 0
            ? $"Không có tool đọc nào khớp \"{query.Trim()}\". Thử từ khoá khác, hoặc search_tools không có query để xem danh mục."
            : string.Join("\n\n", hits);
    }

    /// <summary>
    /// Điểm khớp theo NGUYÊN TỪ (đã bỏ dấu — "du", "an" không khớp vào "dụng", "đang"): mỗi từ có trong tên tool = 3, tiêu đề = 2, mô tả = 1;
    /// cộng thêm khi cả cụm từ khoá nằm trong tiêu đề (4) / mô tả (2), hoặc tiêu đề nằm trọn trong từ khoá (3 — "dự án trễ" → tool "Dự án").
    /// </summary>
    private static int Score(Tool t, string[] words)
    {
        var name = Padded(t.Name.Replace('_', ' '));
        var title = Padded(t.Title ?? t.Annotations?.Title ?? "");
        var desc = Padded(t.Description ?? "");
        var phrase = Padded(string.Join(' ', words));
        var score = words.Sum(w => (name.Contains($" {w} ") ? 3 : 0) + (title.Contains($" {w} ") ? 2 : 0) + (desc.Contains($" {w} ") ? 1 : 0));
        if (score == 0) return 0;
        if (words.Length > 1 && title.Contains(phrase)) score += 4;
        if (words.Length > 1 && desc.Contains(phrase)) score += 2;
        if (title.Trim().Length > 0 && phrase.Contains(title)) score += 3;
        return score;
    }

    /// <summary>Bỏ dấu, chỉ giữ chữ / số, các từ cách nhau một dấu cách, thêm dấu cách hai đầu (so khớp nguyên từ bằng " từ ").</summary>
    private static string Padded(string s)
    {
        var folded = Fold(s);
        var sb = new StringBuilder(folded.Length + 2).Append(' ');
        foreach (var c in folded)
            if (char.IsLetterOrDigit(c)) sb.Append(c);
            else if (sb[^1] != ' ') sb.Append(' ');
        if (sb[^1] != ' ') sb.Append(' ');
        return sb.ToString();
    }

    /// <summary>Chữ thường, bỏ dấu tiếng Việt ("Dự án" → "du an") để tìm không phân biệt dấu.</summary>
    internal static string Fold(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var c in s.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(c switch { 'đ' or 'Đ' => 'd', _ => char.ToLowerInvariant(c) });
        }
        return sb.ToString();
    }

    /// <summary>
    /// Chữ ký kiểu TypeScript từ inputSchema thật của tool:
    /// <c>// Tiêu đề — mô tả</c> + <c>officehub.get_task(args: { task: string /* … */; comments?: number }): Promise&lt;any&gt;</c>.
    /// </summary>
    internal static string Signature(Tool t)
    {
        var desc = t.Description ?? "";
        if (desc.Length > DescriptionChars) desc = desc[..DescriptionChars] + "…";
        var head = $"// {t.Title ?? t.Annotations?.Title ?? t.Name} — {desc}";

        var schema = t.InputSchema;
        var required = schema.TryGetProperty("required", out var r) && r.ValueKind == JsonValueKind.Array
            ? r.EnumerateArray().Select(x => x.GetString()).ToHashSet()
            : [];
        var parts = new List<string>();
        if (schema.TryGetProperty("properties", out var props) && props.ValueKind == JsonValueKind.Object)
            foreach (var p in props.EnumerateObject())
            {
                var line = $"{p.Name}{(required.Contains(p.Name) ? "" : "?")}: {TsType(p.Value)}";
                if (p.Value.TryGetProperty("default", out var d) && d.ValueKind is not JsonValueKind.Null) line += $" = {d.GetRawText()}";
                if (p.Value.TryGetProperty("description", out var pd) && pd.GetString() is { Length: > 0 } text) line += $" /* {text.Replace("*/", "* /")} */";
                parts.Add(line);
            }
        var args = parts.Count == 0 ? "{}" : "{ " + string.Join("; ", parts) + " }";
        return $"{head}\nofficehub.{t.Name}(args: {args}): Promise<any>";
    }

    private static string TsType(JsonElement s)
    {
        if (s.TryGetProperty("enum", out var e) && e.ValueKind == JsonValueKind.Array)
            return string.Join(" | ", e.EnumerateArray().Select(v => v.GetRawText()));
        if (!s.TryGetProperty("type", out var type)) return "any";
        var types = type.ValueKind == JsonValueKind.Array ? type.EnumerateArray().Select(x => x.GetString()) : [type.GetString()];
        return string.Join(" | ", types.Select(x => x switch
        {
            "string" => "string",
            "integer" or "number" => "number",
            "boolean" => "boolean",
            "null" => "null",
            "array" => ArrayOf(s.TryGetProperty("items", out var items) ? TsType(items) : "any"),
            "object" => "object",
            _ => "any",
        }).Distinct());
    }

    private static string ArrayOf(string item) => item.Contains('|') ? $"({item})[]" : $"{item}[]";
}
