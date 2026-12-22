using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;

namespace OfficeHub.BuildingBlocks.Storage;

// S3 xoá key không tồn tại vẫn thành công; EF cần OrderBy trước Take, thiếu thì log cảnh báo 10102
public static class UploadCleanup
{
    public static async Task<int> PurgeAsync<T>(DbSet<T> tickets, Expression<Func<T, bool>> stale, Expression<Func<T, DateTimeOffset>> oldestFirst,
        Func<T, string> keyOf, IFileStorage files,
        DbContext db, CancellationToken ct, int batch = 20) where T : class
    {
        var rows = await tickets.Where(stale).OrderBy(oldestFirst).Take(batch).ToListAsync(ct);
        var done = new List<T>();
        foreach (var t in rows)
        {
            try
            {
                await files.DeleteAsync(keyOf(t), ct);
                await files.DeleteAsync(S3FileStorage.StagingPrefix + keyOf(t), ct);
                done.Add(t);
            }
            catch (Exception) when (!ct.IsCancellationRequested) { }
        }
        if (done.Count == 0) return 0;
        tickets.RemoveRange(done);
        await db.SaveChangesAsync(ct);
        return done.Count;
    }
}
