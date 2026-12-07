using System.Collections.Concurrent;
using System.Net;
using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Mcp.Infrastructure;
using OfficeHub.Mcp.Tools;

namespace OfficeHub.Mcp.Tests;

/// <summary>TEST-272: MCP Code Mode — search_tools + execute (sandbox Jint), ?codemode=1.</summary>
public class CodeModeTests
{
    // ── Dựng tool thật như WithToolsFromAssembly (schema không chứa tham số DI) ──────────────────────────────────────────────────

    private static readonly IServiceProvider Services = BuildServices();

    private static IServiceProvider BuildServices()
    {
        var s = new ServiceCollection();
        s.AddHttpContextAccessor();
        s.AddHttpClient();
        s.AddTransient(sp => new OfficeHubApi(new HttpClient(), sp.GetRequiredService<IHttpContextAccessor>()));
        return s.BuildServiceProvider();
    }

    private static readonly McpServerTool[] Real = typeof(ChatTools).Assembly.GetTypes()
        .Where(t => t.GetCustomAttribute<McpServerToolTypeAttribute>() is not null)
        .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Static))
        .Where(m => m.GetCustomAttribute<McpServerToolAttribute>() is not null)
        .Select(m => McpServerTool.Create(m, (object?)null, new McpServerToolCreateOptions { Services = Services }))
        .ToArray();

    private static Tool ProtocolTool(string name) => Real.Single(t => t.ProtocolTool.Name == name).ProtocolTool;

    private static string[] Listed(string? profile, bool codeMode) => Real
        .Where(t => ToolProfiles.Listed(profile, codeMode, t.ProtocolTool.Name, t.ProtocolTool.Annotations?.ReadOnlyHint == true))
        .Select(t => t.ProtocolTool.Name).Order().ToArray();

    // ── tools/list ───────────────────────────────────────────────────────────────────────────────────────────────────────

    [Fact]
    public void Without_codemode_code_mode_tools_are_hidden()
    {
        Assert.Equal(114, Real.Length);
        Assert.Equal(112, Listed(null, codeMode: false).Length);
        foreach (var p in new[] { null, ToolProfiles.Chat, ToolProfiles.Meeting, ToolProfiles.Task })
        {
            Assert.DoesNotContain(ToolProfiles.SearchTools, Listed(p, false));
            Assert.DoesNotContain(ToolProfiles.Execute, Listed(p, false));
        }
    }

    [Fact]
    public void Codemode_chat_lists_code_tools_and_chat_writes_but_no_other_reads()
    {
        var chat = Listed(ToolProfiles.Chat, codeMode: true);
        Assert.Equal(
            new[] { ToolProfiles.Execute, ToolProfiles.SearchTools, "view_attachment" }.Concat(ToolProfiles.ChatWrites).Order(),
            chat);
        Assert.DoesNotContain("list_projects", chat);
        Assert.DoesNotContain("read_chat", chat);
    }

    [Fact]
    public void Codemode_meeting_keeps_speaking_tools()
    {
        var meeting = Listed(ToolProfiles.Meeting, codeMode: true);
        foreach (var n in ToolProfiles.MeetingWrites) Assert.Contains(n, meeting);
        Assert.DoesNotContain("get_my_meeting", meeting); // tool đọc → qua execute
        Assert.DoesNotContain("send_chat_message", meeting);
    }

    [Fact]
    public void Codemode_without_profile_lists_every_write_tool()
    {
        var all = Listed(null, codeMode: true);
        var writes = Real.Where(t => t.ProtocolTool.Annotations?.ReadOnlyHint != true).Select(t => t.ProtocolTool.Name);
        Assert.Equal(writes.Append(ToolProfiles.SearchTools).Append(ToolProfiles.Execute).Append("view_attachment").Order(), all);
    }

    [Theory]
    [InlineData("1", true)]
    [InlineData(" TRUE ", true)]
    [InlineData("0", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Codemode_query(string? value, bool expected) => Assert.Equal(expected, ToolProfiles.IsCodeMode(value));

    [Fact]
    public void Execute_guard_reads_only_inside_profile()
    {
        Assert.True(ToolProfiles.CallableInExecute(ToolProfiles.Chat, "list_projects", readOnly: true));
        Assert.False(ToolProfiles.CallableInExecute(ToolProfiles.Chat, "send_chat_message", readOnly: false)); // ghi
        Assert.False(ToolProfiles.CallableInExecute(null, "create_task", readOnly: false));
        Assert.False(ToolProfiles.CallableInExecute(ToolProfiles.Task, "get_my_meeting", readOnly: true)); // đọc nhưng ngoài hồ sơ task
        Assert.False(ToolProfiles.CallableInExecute(null, "view_attachment", readOnly: true)); // trả ảnh
        Assert.False(ToolProfiles.CallableInExecute(null, ToolProfiles.Execute, readOnly: true)); // không gọi lồng
    }

    // ── search_tools ─────────────────────────────────────────────────────────────────────────────────────────────────────

    [Fact]
    public void Search_returns_signature_from_real_schema()
    {
        var tools = CodeModeTools.Callable(Real.Select(t => t.ProtocolTool), ToolProfiles.Chat);
        Assert.DoesNotContain(tools, t => t.Name is "send_chat_message" or "execute" or "search_tools" or "view_attachment");

        var text = CodeModeTools.Search(tools, "binh luan viec", 3);
        Assert.Contains("officehub.list_task_comments(args: { task: string", text);

        var sig = CodeModeTools.Signature(ProtocolTool("list_projects"));
        Assert.Contains("officehub.list_projects(args: { mine?: boolean = false", sig);
        // Tham số DI / hạ tầng không lộ ra chữ ký
        foreach (var bad in new[] { "api:", "server:", "http:", "context:", "ct:" }) Assert.DoesNotContain(bad, sig);
        Assert.DoesNotContain("api:", CodeModeTools.Signature(ProtocolTool(ToolProfiles.Execute)));
    }

    [Fact]
    public void Search_without_query_is_a_catalog_and_matches_ignore_diacritics()
    {
        var tools = CodeModeTools.Callable(Real.Select(t => t.ProtocolTool), null);
        var catalog = CodeModeTools.Search(tools, null, 8);
        Assert.Contains("get_project — Chi tiết dự án", catalog);
        Assert.DoesNotContain("officehub.", catalog);
        Assert.Equal("du an da dong", CodeModeTools.Fold("Dự án ĐÃ đóng"));
        Assert.Contains("officehub.get_project(", CodeModeTools.Search(tools, "Chi tiết dự án", 1));
        Assert.StartsWith("Không có tool", CodeModeTools.Search(tools, "zzqqxx", 5));
    }

    [Theory]
    [InlineData("dự án trễ", "list_projects")]          // từ ngắn "du" / "an" không khớp vào "dụng", "đang"; tiêu đề "Dự án" nằm trong từ khoá
    [InlineData("bình luận của việc", "list_task_comments")]
    [InlineData("nghỉ phép còn lại", "get_leave_balance")]
    [InlineData("list_project_tasks", "list_project_tasks")]
    public void Search_puts_the_obvious_tool_in_top_3(string query, string expected)
    {
        var tools = CodeModeTools.Callable(Real.Select(t => t.ProtocolTool), ToolProfiles.Chat);
        var top = CodeModeTools.Search(tools, query, 3).Split('\n').Where(l => l.StartsWith("officehub.")).ToList();
        Assert.Contains(top, l => l.StartsWith($"officehub.{expected}("));
        if (query == "dự án trễ") Assert.StartsWith("officehub.list_projects(", top[0]); // ca thật ở phiên chat thử (TEST-273)
    }

    // ── Sandbox ──────────────────────────────────────────────────────────────────────────────────────────────────────────

    private static readonly SandboxLimits Fast = SandboxLimits.Default with { Timeout = TimeSpan.FromSeconds(3) };

    private static Task<string?> Run(string code, SandboxToolInvoker? invoke = null, SandboxLimits? limits = null) =>
        CodeSandbox.RunAsync(code, invoke ?? ((_, _, _) => Task.FromResult("{}")), limits ?? Fast, CancellationToken.None);

    [Fact]
    public async Task Runs_async_script_with_parallel_calls_and_parsed_results()
    {
        SandboxToolInvoker invoke = async (tool, args, ct) =>
        {
            await Task.Delay(10, ct);
            return tool == "list_projects" ? """[{"code":"A","overdue":2},{"code":"B","overdue":0}]""" : $"echo {args}";
        };
        var json = await Run("""
            const [projects, raw] = await Promise.all([officehub.list_projects({}), officehub.get_task({ task: "T-1" })]);
            return { late: projects.filter(p => p.overdue > 0).map(p => p.code), raw };
            """, invoke);
        Assert.Equal("""{"late":["A"],"raw":"echo {\"task\":\"T-1\"}"}""", json);
        Assert.Null(await Run("const x = 1;"));
    }

    [Fact]
    public async Task Tool_errors_reach_script_as_exceptions()
    {
        SandboxToolInvoker invoke = (_, _, _) => Task.FromException<string>(new McpException("Không có quyền"));
        Assert.Equal("\"Không có quyền\"", await Run("try { await officehub.get_task({}); } catch (e) { return e.message; }", invoke));
        var ex = await Assert.ThrowsAsync<McpException>(() => Run("await officehub.get_task({});", invoke));
        Assert.Contains("Không có quyền", ex.Message);
    }

    [Theory]
    [InlineData("while (true) {}", "câu lệnh")]                                    // vòng lặp vô hạn → trần câu lệnh
    [InlineData("const a = []; while (true) a.push('x'.repeat(100000));", "")]       // bộ nhớ / mảng
    [InlineData("const f = n => f(n + 1); f(0);", "đệ quy")]
    [InlineData("return 'x'.repeat(30000);", "20 KB")]
    [InlineData("await new Promise(() => {});", "không bao giờ xong")]
    [InlineData("return (", "cú pháp")]
    [InlineData("return typeof fetch + typeof setTimeout + typeof require;", null)]
    public async Task Limits_and_errors(string code, string? expectedError)
    {
        if (expectedError is null)
        {
            Assert.Equal("\"undefinedundefinedundefined\"", await Run(code));
            return;
        }
        // Timeout rộng: chạy cả bộ test song song trên máy bận, Jint có thể chậm hơn 3 giây trước khi chạm trần đệ quy / câu lệnh
        // → lỗi "quá giờ" thay vì lỗi cần kiểm.
        var ex = await Assert.ThrowsAsync<McpException>(() => Run(code, limits: Fast with { Timeout = TimeSpan.FromSeconds(15) }));
        Assert.Contains(expectedError, ex.Message);
    }

    [Fact]
    public async Task Timeout_while_waiting_for_tools()
    {
        SandboxToolInvoker slow = async (_, _, ct) => { await Task.Delay(TimeSpan.FromSeconds(30), ct); return "{}"; };
        var ex = await Assert.ThrowsAsync<McpException>(() => Run("await officehub.list_projects({});", slow, SandboxLimits.Default with { Timeout = TimeSpan.FromMilliseconds(300) }));
        Assert.Contains("quá 0 giây", ex.Message);
    }

    [Fact]
    public async Task Caps_total_and_parallel_tool_calls()
    {
        var running = 0;
        var peak = 0;
        SandboxToolInvoker invoke = async (_, _, ct) =>
        {
            var now = Interlocked.Increment(ref running);
            InterlockedMax(ref peak, now);
            await Task.Delay(20, ct);
            Interlocked.Decrement(ref running);
            return "1";
        };
        var limits = Fast with { MaxToolCalls = 10, MaxParallel = 3 };
        Assert.Equal("10", await Run("const r = await Promise.all(Array.from({ length: 10 }, () => officehub.x({}))); return r.length;", invoke, limits));
        Assert.True(peak <= 3, $"peak {peak}");
        var ex = await Assert.ThrowsAsync<McpException>(() => Run("await Promise.all(Array.from({ length: 11 }, () => officehub.x({})));", invoke, limits));
        Assert.Contains("tối đa 10 lần", ex.Message);
    }

    private static void InterlockedMax(ref int target, int value)
    {
        int cur;
        while (value > (cur = target) && Interlocked.CompareExchange(ref target, value, cur) != cur) { }
    }

    [Fact]
    public async Task Rejects_long_code() =>
        await Assert.ThrowsAsync<McpException>(() => Run(new string(' ', 20_001) + "return 1;"));

    // ── Bộ gọi tool con: rào chắn + audit X-Mcp-Tool đúng tên kể cả khi song song ───────────────────────────────────────────────

    private sealed class Capture : HttpMessageHandler
    {
        public readonly ConcurrentBag<(string Path, string? Tool)> Requests = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            await Task.Delay(Random.Shared.Next(5, 40), ct); // xen kẽ các lời gọi song song
            Requests.Add((request.RequestUri!.AbsolutePath, request.Headers.TryGetValues(AccessTokenAuth.ToolHeader, out var v) ? v.Single() : null));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"ok":true}""") };
        }
    }

    private sealed class ListLogger : ILogger
    {
        public readonly ConcurrentBag<string> Lines = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => Lines.Add(formatter(state, exception));
    }

    private sealed class ListLoggerProvider(ListLogger logger) : ILoggerProvider
    {
        public ILogger CreateLogger(string categoryName) => logger;
        public void Dispose() { }
    }

    [Fact]
    public async Task Each_child_call_is_audited_under_its_own_name_even_in_parallel()
    {
        var capture = new Capture();
        var logger = new ListLogger();
        var accessor = new HttpContextAccessor { HttpContext = new DefaultHttpContext() };
        accessor.HttpContext.Request.Headers.Authorization = "Bearer test";
        var api = new OfficeHubApi(new HttpClient(capture) { BaseAddress = new Uri("http://api.test") }, accessor);
        var services = new ServiceCollection()
            .AddSingleton<IHttpContextAccessor>(accessor)
            .AddLogging(b => b.AddProvider(new ListLoggerProvider(logger)))
            .BuildServiceProvider();

        string[] names = ["list_projects", "list_my_tasks", "get_my_profile", "list_holidays", "list_departments", "list_positions"];
        var tools = names.Select(n => McpServerTool.Create(() => "", new McpServerToolCreateOptions { Name = n, ReadOnly = true }))
            .Append(McpServerTool.Create(() => "", new McpServerToolCreateOptions { Name = "create_task", ReadOnly = false }))
            .ToDictionary(t => t.ProtocolTool.Name);

        var invoke = CodeModeTools.Invoker(n => tools.GetValueOrDefault(n), ToolProfiles.Chat, services, async (tool, _, ct) =>
        {
            await api.GetAsync("/api/" + tool.ProtocolTool.Name, ct); // tool con gọi Api như tool thật
            return new CallToolResult { Content = [new TextContentBlock { Text = """{"ok":true}""" }] };
        });

        OfficeHubApi.CurrentTool.Value = ToolProfiles.Execute; // filter đặt cho lời gọi cha
        var code = "const r = await Promise.all([" + string.Join(", ", names.Select(n => $"officehub.{n}({{}})")) + "]); return r.length;";
        Assert.Equal("6", await CodeSandbox.RunAsync(code, invoke, Fast, CancellationToken.None));
        Assert.Equal(ToolProfiles.Execute, OfficeHubApi.CurrentTool.Value); // tên của lời gọi cha không bị tool con ghi đè

        Assert.Equal(6, capture.Requests.Count);
        foreach (var (path, tool) in capture.Requests) Assert.Equal(path["/api/".Length..], tool);
        foreach (var n in names) Assert.Contains(logger.Lines, l => l.StartsWith($"MCP tool {n} xong"));

        // Rào chắn: tool ghi / tool không tồn tại → lỗi cho script, không gọi Api
        var write = await Assert.ThrowsAsync<McpException>(() => invoke("create_task", "{}", CancellationToken.None));
        Assert.Contains("tool GHI", write.Message);
        await Assert.ThrowsAsync<McpException>(() => invoke("nope", "{}", CancellationToken.None));
        await Assert.ThrowsAsync<McpException>(() => invoke("list_projects", "[1]", CancellationToken.None));
        Assert.Equal(6, capture.Requests.Count);
    }

    [Fact]
    public async Task Child_tool_error_result_becomes_script_error()
    {
        var tool = McpServerTool.Create(() => "", new McpServerToolCreateOptions { Name = "get_task", ReadOnly = true });
        var invoke = CodeModeTools.Invoker(_ => tool, null, null,
            (_, _, _) => Task.FromResult(new CallToolResult { IsError = true, Content = [new TextContentBlock { Text = "Không tìm thấy việc" }] }));
        var ex = await Assert.ThrowsAsync<McpException>(() => invoke("get_task", """{"task":"X-1"}""", CancellationToken.None));
        Assert.Equal("Không tìm thấy việc", ex.Message);

        var image = CodeModeTools.Invoker(_ => tool, null, null,
            (_, _, _) => Task.FromResult(new CallToolResult { Content = [new ImageContentBlock { Data = "AA=="u8.ToArray(), MimeType = "image/png" }] }));
        await Assert.ThrowsAsync<McpException>(() => image("get_task", "{}", CancellationToken.None));
    }

    [Fact]
    public void Arguments_must_be_an_object()
    {
        var args = CodeModeTools.Arguments("""{"task":"T-1","comments":5}""");
        Assert.Equal("T-1", args["task"].GetString());
        Assert.Equal(5, args["comments"].GetInt32());
        Assert.Empty(CodeModeTools.Arguments(null));
        Assert.Throws<McpException>(() => CodeModeTools.Arguments("\"x\""));
        Assert.Throws<McpException>(() => CodeModeTools.Arguments("{bad"));
    }
}
