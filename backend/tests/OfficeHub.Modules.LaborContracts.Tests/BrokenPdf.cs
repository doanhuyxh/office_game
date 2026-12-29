using System.Text;

namespace OfficeHub.Modules.LaborContracts.Tests;

internal static class BrokenPdf
{
    public static byte[] Make(string kind)
    {
        var valid = Minimal("/Root 1 0 R", "/Kids[3 0 R]");
        return kind switch
        {
            "valid" => valid,
            "garbage" => "%PDF-1.4\nrac khong doc duoc\n%%EOF\n"u8.ToArray(),
            "truncated" => valid[..(valid.Length / 2)],
            "header-only" => "%PDF-1.4\n"u8.ToArray(),
            "no-root" => Minimal("", "/Kids[3 0 R]"),
            "no-kids" => Minimal("/Root 1 0 R", ""),
            "not-pdf" => "không phải pdf"u8.ToArray(),
            "empty" => [],
            "bad-startxref" => Encoding.ASCII.GetBytes(Encoding.ASCII.GetString(valid).Replace("startxref\n", "startxref\n9")),
            _ => throw new ArgumentOutOfRangeException(nameof(kind)),
        };
    }

    private static byte[] Minimal(string root, string kids)
    {
        string[] objs = ["<</Type/Catalog/Pages 2 0 R>>", $"<</Type/Pages{kids}/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>"];
        var s = new StringBuilder("%PDF-1.4\n");
        var at = new List<int>();
        for (var i = 0; i < objs.Length; i++)
        {
            at.Add(s.Length);
            s.Append($"{i + 1} 0 obj\n{objs[i]}\nendobj\n");
        }
        var xref = s.Length;
        s.Append("xref\n0 4\n0000000000 65535 f \n");
        foreach (var p in at) s.Append($"{p:D10} 00000 n \n");
        s.Append($"trailer\n<</Size 4{root}>>\nstartxref\n{xref}\n%%EOF\n");
        return Encoding.ASCII.GetBytes(s.ToString());
    }
}
