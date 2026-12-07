using System.Text;
using Jint;
using Jint.Native;
using Jint.Runtime;
using ModelContextProtocol;

namespace OfficeHub.Mcp.Infrastructure;

/// <summary>Giới hạn một lần chạy <c>execute</c> (TEST-272).</summary>
internal sealed record SandboxLimits(
    TimeSpan Timeout,
    long MemoryBytes,
    int MaxStatements,
    int MaxRecursion,
    int MaxToolCalls,
    int MaxParallel,
    int MaxResultBytes,
    int MaxCodeChars)
{
    public static readonly SandboxLimits Default = new(
        Timeout: TimeSpan.FromSeconds(20),
        MemoryBytes: 32L * 1024 * 1024,
        MaxStatements: 500_000,
        MaxRecursion: 64,
        MaxToolCalls: 30,
        MaxParallel: 4,
        MaxResultBytes: 20 * 1024,
        MaxCodeChars: 20_000);
}

/// <summary>Gọi một tool cho script: tên tool + đối số (JSON object) → chữ kết quả của tool. Lỗi → ném <see cref="McpException"/> (thông điệp cho script).</summary>
internal delegate Task<string> SandboxToolInvoker(string tool, string argsJson, CancellationToken ct);

/// <summary>
/// Chạy JS của model trong Jint (TEST-272, MCP Code Mode). Script là THÂN một hàm async: dùng <c>await officehub.&lt;tool&gt;(args)</c> (Promise, kết
/// quả đã parse JSON — chữ không phải JSON thì giữ nguyên chuỗi), <c>Promise.all</c> để gọi song song, <c>return</c> giá trị cuối (được JSON.stringify).
/// <para>
/// Vòng sự kiện tự viết, không dùng tính năng thử nghiệm TaskInterop / RegisterPromise của Jint: mỗi <c>officehub.x()</c> tạo Promise JS thường,
/// CLR giữ hàm resolve / reject + Task của tool; vòng lặp chờ Task xong rồi gọi resolve / reject và chạy hàng đợi microtask. Mọi thao tác với
/// Engine nằm trên MỘT luồng riêng (Jint không an toàn đa luồng; giới hạn bộ nhớ của Jint đo theo luồng) — Task của tool chạy trên thread pool.
/// </para>
/// Không có fetch / setTimeout / require / CLR interop (Jint mặc định không mở) — script chỉ ra ngoài được qua <c>officehub</c>.
/// </summary>
internal static class CodeSandbox
{
    /// <summary>Số script chạy cùng lúc trên một bản Mcp (mỗi script giữ một luồng + một Engine tới 20 giây).</summary>
    private static readonly SemaphoreSlim Running = new(16);

    private const string Prelude = """
        "use strict";
        Object.defineProperty(globalThis, 'officehub', {
          value: new Proxy({}, {
            get: (_, name) => (typeof name !== 'string' || name === 'then') ? undefined : (args) => new Promise((resolve, reject) =>
              __call(name, JSON.stringify(args === undefined || args === null ? {} : args),
                (text) => { let v; try { v = JSON.parse(text); } catch (_) { v = text; } resolve(v); },
                (message) => reject(new Error(message)))),
          }),
          writable: false, configurable: false,
        });
        """;

    /// <summary>Bọc script vào hàm async; dòng đầu của script vẫn là dòng 1 (thông báo lỗi khớp số dòng model viết).</summary>
    internal static string Wrap(string code) => "(async () => {" + code + """

        })().then(
          (v) => { let s; try { s = JSON.stringify(v); } catch (e) { __fail('Không chuyển được kết quả return sang JSON: ' + e.message); return; } __done(s === undefined ? null : s); },
          (e) => __fail(e instanceof Error ? e.name + ': ' + e.message : String(e)));
        """;

    /// <summary>
    /// Chạy <paramref name="code"/>; trả JSON của giá trị <c>return</c> (<c>null</c> khi không return). Lỗi script / vượt giới hạn → <see cref="McpException"/>
    /// với thông điệp tiếng Việt để model sửa script.
    /// </summary>
    public static async Task<string?> RunAsync(string code, SandboxToolInvoker invoke, SandboxLimits limits, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(code)) throw new McpException("Thiếu code");
        if (code.Length > limits.MaxCodeChars) throw new McpException($"Script dài {code.Length} ký tự, tối đa {limits.MaxCodeChars}");
        if (!await Running.WaitAsync(TimeSpan.FromSeconds(5), ct))
            throw new McpException("Máy chủ đang chạy nhiều script cùng lúc, thử lại sau vài giây.");
        try
        {
            // ExecutionContext (HttpContext, token người dùng) đi theo Task sang luồng riêng
            return await Task.Factory.StartNew(() => Run(code, invoke, limits, ct), ct, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        }
        finally { Running.Release(); }
    }

    private static string? Run(string code, SandboxToolInvoker invoke, SandboxLimits limits, CancellationToken outer)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(outer);
        cts.CancelAfter(limits.Timeout);
        var token = cts.Token;
        var gate = new SemaphoreSlim(limits.MaxParallel);
        var pending = new List<(Task<string> Task, JsValue Resolve, JsValue Reject)>();
        var calls = 0;
        var settled = false;
        string? result = null, failure = null;

        using var engine = new Engine(o =>
        {
            o.LimitMemory(limits.MemoryBytes);
            o.MaxStatements(limits.MaxStatements);
            o.LimitRecursion(limits.MaxRecursion);
            o.TimeoutInterval(limits.Timeout);
            o.CancellationToken(token);
            o.Constraints.MaxArraySize = 100_000;
        });

        engine.SetValue("__call", new Action<string, string, JsValue, JsValue>((tool, argsJson, resolve, reject) =>
        {
            var task = ++calls > limits.MaxToolCalls
                ? Task.FromException<string>(new McpException($"Một script gọi tối đa {limits.MaxToolCalls} lần tool — gộp bớt hoặc chia thành nhiều lần execute"))
                : Throttled(tool, argsJson);
            // Script lỗi / hết giờ giữa chừng → Task còn chạy bị bỏ: quan sát lỗi để không thành UnobservedTaskException
            _ = task.ContinueWith(static t => _ = t.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
            pending.Add((task, resolve, reject));
        }));
        engine.SetValue("__done", new Action<string?>(json => { settled = true; result = json; }));
        engine.SetValue("__fail", new Action<string?>(message => { settled = true; failure = message ?? "Lỗi không rõ"; }));

        try
        {
            engine.Execute(Prelude);
            engine.Execute(Wrap(code));
            engine.Advanced.ProcessTasks();
            while (!settled)
            {
                if (pending.Count == 0)
                    throw new McpException("Script đang chờ một Promise không bao giờ xong (không còn lời gọi tool nào đang chạy).");
                var i = Task.WaitAny(pending.Select(p => (Task)p.Task).ToArray(), token);
                var (task, resolve, reject) = pending[i];
                pending.RemoveAt(i);
                if (task.IsCompletedSuccessfully) engine.Invoke(resolve, task.Result);
                else engine.Invoke(reject, ToolError(task));
                engine.Advanced.ProcessTasks();
            }
        }
        catch (McpException) { throw; }
        catch (Exception e) when (e is OperationCanceledException or ExecutionCanceledException or TimeoutException && !outer.IsCancellationRequested)
        {
            throw new McpException($"Script chạy quá {limits.Timeout.TotalSeconds:0} giây — gọi ít tool hơn hoặc chia nhỏ.");
        }
        catch (MemoryLimitExceededException)
        {
            throw new McpException($"Script vượt giới hạn bộ nhớ {limits.MemoryBytes / (1024 * 1024)} MB.");
        }
        catch (StatementsCountOverflowException)
        {
            throw new McpException("Script chạy quá nhiều câu lệnh (vòng lặp vô hạn?).");
        }
        catch (RecursionDepthOverflowException)
        {
            throw new McpException("Script đệ quy quá sâu.");
        }
        catch (JavaScriptException e)
        {
            var syntax = e.Error.IsObject() && e.Error.AsObject().Get("name").ToString() == "SyntaxError";
            throw new McpException($"{(syntax ? "Lỗi cú pháp JS" : "Lỗi JS")} (dòng {e.Location.Start.Line}): {e.Message}");
        }
        catch (Acornima.ParseErrorException e)
        {
            throw new McpException($"Lỗi cú pháp JS: {e.Message}");
        }
        finally
        {
            cts.Cancel(); // dừng các tool con còn chạy
        }

        if (failure is not null) throw new McpException("Script lỗi: " + failure);
        if (result is not null && Encoding.UTF8.GetByteCount(result) is var bytes && bytes > limits.MaxResultBytes)
            throw new McpException($"Kết quả return {bytes / 1024.0:0.#} KB, vượt giới hạn {limits.MaxResultBytes / 1024} KB — lọc / tóm tắt trong script (chỉ trả trường cần, đếm thay vì liệt kê) rồi return.");
        return result;

        async Task<string> Throttled(string tool, string argsJson)
        {
            await gate.WaitAsync(token);
            try { return await invoke(tool, argsJson, token); }
            finally { gate.Release(); }
        }
    }

    /// <summary>Thông điệp lỗi của một lời gọi tool cho script (<c>catch (e) { e.message }</c>).</summary>
    private static string ToolError(Task task) => task.Exception?.InnerException switch
    {
        McpException e => e.Message,
        OperationCanceledException => "Lời gọi tool bị huỷ (hết thời gian).",
        _ when task.IsCanceled => "Lời gọi tool bị huỷ (hết thời gian).",
        _ => "Lỗi khi gọi tool.",
    };
}
