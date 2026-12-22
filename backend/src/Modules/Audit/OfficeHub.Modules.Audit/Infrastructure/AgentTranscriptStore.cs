using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Ai;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Audit.Domain;

namespace OfficeHub.Modules.Audit.Infrastructure;

public sealed class AgentTranscriptStore(AuditDbContext db, IFileStorage files, IFieldEncryptor crypto, TimeProvider clock)
{
    internal static string StorageKeyOf(Guid userId, Guid id) => $"agent-transcripts/{userId}/{id}.enc";

    internal static string Sha256Hex(byte[] data) => Convert.ToHexStringLower(SHA256.HashData(data));

    internal static byte[] Seal(IFieldEncryptor crypto, byte[] gzip) => Encoding.UTF8.GetBytes(crypto.Encrypt(Convert.ToBase64String(gzip)));

    internal static byte[] Open(IFieldEncryptor crypto, byte[] sealedBytes) => Convert.FromBase64String(crypto.Decrypt(Encoding.UTF8.GetString(sealedBytes)));

    public async Task<(bool Created, AgentTranscript Row)> UpsertAsync(Guid userId, AgentTranscriptUpload u, byte[] gzip, CancellationToken ct)
    {
        var key = u.Key!.Trim();
        var now = clock.GetUtcNow();
        var row = await db.AgentTranscripts.FirstOrDefaultAsync(t => t.UserId == userId && t.Key == key, ct);
        var created = row is null;
        row ??= new AgentTranscript { UserId = userId, Key = key, CreatedAt = now };
        if (created) row.StorageKey = StorageKeyOf(userId, row.Id);
        row.Kind = u.Kind!;
        row.SessionId = u.SessionId!.Trim();
        row.Cwd = string.IsNullOrWhiteSpace(u.Cwd) ? null : u.Cwd;
        row.Branch = string.IsNullOrWhiteSpace(u.Branch) ? null : u.Branch;
        row.SummaryEncrypted = string.IsNullOrWhiteSpace(u.Summary) ? null : crypto.Encrypt(u.Summary.Trim());
        row.Sha256 = Sha256Hex(gzip);
        row.SizeBytes = gzip.Length;
        row.UpdatedAt = now;
        row.ExpiresAt = now.AddDays(AgentTranscriptRoute.RetentionDays);

        using (var body = new MemoryStream(Seal(crypto, gzip)))
            await files.UploadAsync(row.StorageKey, body, "application/octet-stream", ct);
        if (created) db.AgentTranscripts.Add(row);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) when (created)
        {
            await files.DeleteAsync(row.StorageKey, CancellationToken.None);
            throw;
        }
        return (created, row);
    }

    public async Task<(AgentTranscript Row, byte[] Gzip)?> ReadAsync(Guid userId, string key, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var row = await db.AgentTranscripts.AsNoTracking().FirstOrDefaultAsync(t => t.UserId == userId && t.Key == key.Trim() && t.ExpiresAt > now, ct);
        return row is null ? null : (row, await ContentAsync(row, ct));
    }

    public async Task<byte[]> ContentAsync(AgentTranscript row, CancellationToken ct)
    {
        using var s = await files.OpenReadAsync(row.StorageKey, ct);
        return Open(crypto, s.ToArray());
    }

    public string? Summary(AgentTranscript row) => row.SummaryEncrypted is { } enc ? crypto.Decrypt(enc) : null;

    public async Task<int> DeleteExpiredAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var expired = await db.AgentTranscripts.Where(t => t.ExpiresAt <= now).OrderBy(t => t.ExpiresAt).Take(500).ToListAsync(ct);
        foreach (var t in expired) await files.DeleteAsync(t.StorageKey, ct);
        db.AgentTranscripts.RemoveRange(expired);
        await db.SaveChangesAsync(ct);
        return expired.Count;
    }
}
