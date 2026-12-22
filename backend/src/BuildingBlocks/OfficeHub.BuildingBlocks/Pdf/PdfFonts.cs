using System.Reflection;
using PdfSharp.Fonts;

namespace OfficeHub.BuildingBlocks.Pdf;

// PDFsharp: GlobalFontSettings.FontResolver là biến toàn tiến trình → mọi module dùng chung resolver này; container Alpine không có font hệ thống
public static class PdfFonts
{
    public const string Family = "Noto Sans";
    private static int _init;

    public static void Ensure()
    {
        if (Interlocked.Exchange(ref _init, 1) == 1) return;
        GlobalFontSettings.FontResolver ??= new EmbeddedFontResolver();
    }

    private sealed class EmbeddedFontResolver : IFontResolver
    {
        public FontResolverInfo? ResolveTypeface(string familyName, bool bold, bool italic) =>
            new(bold ? "NotoSans-Bold" : "NotoSans-Regular");

        public byte[]? GetFont(string faceName)
        {
            var asm = typeof(PdfFonts).Assembly;
            var name = asm.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith($"{faceName}.ttf", StringComparison.Ordinal));
            if (name is null) return null;
            using var s = asm.GetManifestResourceStream(name)!;
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            return ms.ToArray();
        }
    }
}
