using System.IO.Compression;

namespace OfficeHub.BuildingBlocks.Documents;

public static class ZipGuard
{
    public const long MaxUncompressedBytes = 200L * 1024 * 1024;
    public const int MaxEntries = 5_000;
    public const int MaxRatio = 200;

    public static void Check(Stream zip)
    {
        if (!zip.CanSeek) throw new InvalidDataException("Cần stream seek được để kiểm file nén");
        var start = zip.Position;
        try
        {
            using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
            if (archive.Entries.Count > MaxEntries) throw new InvalidDataException("File có quá nhiều thành phần");
            long total = 0;
            foreach (var e in archive.Entries)
            {
                total += e.Length;
                if (total > MaxUncompressedBytes) throw new InvalidDataException("File giải nén quá lớn");
                if (e.CompressedLength > 0 && e.Length / e.CompressedLength > MaxRatio && e.Length > 1024 * 1024)
                    throw new InvalidDataException("Tỉ lệ nén bất thường");
            }
        }
        finally { zip.Position = start; }
    }
}
