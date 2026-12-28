using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using ModelContextProtocol;
using OfficeHub.Mcp.Infrastructure;
using OfficeHub.Mcp.Tools;

namespace OfficeHub.Mcp.Tests;

public class DocumentUploadToolsTests
{
    private const string G = "0193a000-0000-7000-8000-000000000009";

    private sealed class FakeApi(string response) : HttpMessageHandler
    {
        public List<(string Method, string Path, JsonNode? Body)> Calls { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls.Add((request.Method.Method, request.RequestUri!.AbsolutePath, request.Content is null ? null : JsonNode.Parse(await request.Content.ReadAsStringAsync(ct))));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(response, Encoding.UTF8, "application/json") };
        }
    }

    private static OfficeHubApi Api(FakeApi handler)
    {
        var http = new DefaultHttpContext();
        http.Request.Headers.Authorization = "Bearer ohk_test";
        return new OfficeHubApi(new HttpClient(handler) { BaseAddress = new Uri("http://api.test") }, new HttpContextAccessor { HttpContext = http });
    }

    [Fact]
    public async Task Create_upload_document_uses_document_ticket()
    {
        var handler = new FakeApi($$"""{"ticketId":"{{G}}","url":"https://s3.test/put?sig=1","contentType":"application/pdf","expiresAt":"2026-12-28T10:30:00Z"}""");
        var r = JsonNode.Parse(await ChatTools.CreateUpload(Api(handler), " Document ", "bao-cao.pdf", 1234))!;
        var call = Assert.Single(handler.Calls);
        Assert.Equal(("POST", "/api/documents/uploads"), (call.Method, call.Path));
        Assert.Equal("bao-cao.pdf", (string?)call.Body!["fileName"]);
        Assert.Equal(G, (string?)r["uploadId"]);
        Assert.Contains("Content-Type: application/pdf", (string?)r["curl"]);
        Assert.Contains("create_document", (string?)r["next"]);
    }

    [Fact]
    public async Task Create_document_from_upload_posts_ticket()
    {
        var handler = new FakeApi("""{"asset":{"status":"Draft"}}""");
        await DocumentTools.CreateDocument(Api(handler), "project", uploadId: G, spaceId: Guid.Parse(G), folderId: Guid.Parse(G));
        var call = Assert.Single(handler.Calls);
        Assert.Equal("/api/documents/assets", call.Path);
        Assert.Equal(G, (string?)call.Body!["ticketId"]);
        Assert.Equal("Project", (string?)call.Body["spaceKind"]);
        Assert.Equal(G, (string?)call.Body["folderId"]);
    }

    [Fact]
    public async Task Create_document_from_text_keeps_text_endpoint()
    {
        var handler = new FakeApi("""{"asset":{"status":"Draft"}}""");
        await DocumentTools.CreateDocument(Api(handler), "Company", title: "Ghi chú", content: "abc", spaceId: Guid.Parse(G));
        var call = Assert.Single(handler.Calls);
        Assert.Equal("/api/documents/assets/text", call.Path);
        Assert.Null(call.Body!["spaceId"]);
        Assert.Equal("md", (string?)call.Body["format"]);
    }

    [Theory]
    [InlineData(null, null, "x")]
    [InlineData(" ", " ", "x")]
    [InlineData(G, "abc", "x")]
    [InlineData("khong-phai-guid", null, null)]
    [InlineData(null, "abc", null)]
    public void Document_source_must_be_exactly_one_and_valid(string? uploadId, string? content, string? title) =>
        Assert.Throws<McpException>(() => DocumentTools.ParseDocumentSource(uploadId, content, title));

    [Fact]
    public void Department_and_project_spaces_need_an_id()
    {
        Assert.Throws<McpException>(() => DocumentTools.ParseSpace("Project", null));
        Assert.Equal(("Company", (Guid?)null), DocumentTools.ParseSpace("company", Guid.Parse(G)));
    }

    [Fact]
    public async Task Create_folder_ensures_nested_path()
    {
        var handler = new FakeApi($$"""{"id":"{{G}}","parentId":null,"name":"c","assetCount":0}""");
        var r = JsonNode.Parse(await DocumentTools.CreateDocumentFolder(Api(handler), "Company", " a/b/c "))!;
        var call = Assert.Single(handler.Calls);
        Assert.Equal("/api/documents/folders/ensure", call.Path);
        Assert.Equal("a/b/c", (string?)call.Body!["path"]);
        Assert.Equal(G, (string?)r["id"]);
        await Assert.ThrowsAsync<McpException>(() => DocumentTools.CreateDocumentFolder(Api(handler), "Company", " "));
    }
}
