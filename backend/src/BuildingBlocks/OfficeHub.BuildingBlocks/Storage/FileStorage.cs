using Amazon;
using Amazon.S3;
using Amazon.S3.Model;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.BuildingBlocks.Storage;

public interface IFileStorage
{
    Task UploadAsync(string key, Stream content, string contentType, CancellationToken ct = default);
    Task<string> GetDownloadUrlAsync(string key, TimeSpan? ttl = null);
    Task DeleteAsync(string key, CancellationToken ct = default);
    Task<MemoryStream> OpenReadAsync(string key, CancellationToken ct = default);

    // S3 presigned PUT: trình duyệt phải gửi đúng header Content-Type đã ký, tối đa 5 GB / lần PUT; bucket cần CORS cho PUT
    Task<string> GetUploadUrlAsync(string key, string contentType, TimeSpan ttl);

    Task<long?> GetSizeAsync(string key, CancellationToken ct = default);

    Task<UploadCheck> PromoteUploadAsync(string key, string fileName, CancellationToken ct = default);

    Task<string> GetDownloadUrlAsync(string key, string fileName, bool inline, TimeSpan? ttl = null);

    Task<long?> CopyAsync(string sourceKey, string destinationKey, string fileName, CancellationToken ct = default);
}

public sealed record UploadCheck(long? Size, string? Error = null);

public sealed class S3ClientProvider(RuntimeConfig config)
{
    private readonly Lock _gate = new();
    private (S3Settings Settings, IAmazonS3 Client)? _current;

    public (IAmazonS3 Client, S3Settings Settings) Get()
    {
        var cfg = config.S3;
        var cur = _current;
        if (cur is { } c && ReferenceEquals(c.Settings, cfg)) return (c.Client, c.Settings);
        lock (_gate)
        {
            if (_current is { } c2 && ReferenceEquals(c2.Settings, cfg)) return (c2.Client, c2.Settings);
            var client = S3FileStorage.CreateClient(cfg);
            _current = (cfg, client);
            return (client, cfg);
        }
    }
}

public sealed class S3FileStorage(S3ClientProvider provider, TimeProvider clock) : IFileStorage
{
    public const string StagingPrefix = "uploads/";
    private IAmazonS3 s3 => provider.Get().Client;
    private S3Settings _cfg => provider.Get().Settings;
    private ServerSideEncryptionMethod? Sse => string.IsNullOrEmpty(_cfg.ServiceUrl) ? ServerSideEncryptionMethod.AES256 : null;

    public Task UploadAsync(string key, Stream content, string contentType, CancellationToken ct = default) =>
        s3.PutObjectAsync(new PutObjectRequest
        {
            BucketName = _cfg.BucketFiles,
            Key = FullKey(key),
            InputStream = content,
            ContentType = contentType,
            ServerSideEncryptionMethod = Sse,
        }, ct);

    public Task<string> GetDownloadUrlAsync(string key, TimeSpan? ttl = null) =>
        s3.GetPreSignedURLAsync(new GetPreSignedUrlRequest
        {
            BucketName = _cfg.BucketFiles,
            Key = FullKey(key),
            Verb = HttpVerb.GET,
            Expires = clock.GetUtcNow().UtcDateTime.Add(ttl ?? TimeSpan.FromMinutes(_cfg.PresignMinutes)),
        });

    public Task DeleteAsync(string key, CancellationToken ct = default) =>
        s3.DeleteObjectAsync(_cfg.BucketFiles, FullKey(key), ct);

    public async Task<MemoryStream> OpenReadAsync(string key, CancellationToken ct = default)
    {
        using var res = await s3.GetObjectAsync(_cfg.BucketFiles, FullKey(key), ct);
        var ms = new MemoryStream();
        await res.ResponseStream.CopyToAsync(ms, ct);
        ms.Position = 0;
        return ms;
    }

    public Task<string> GetUploadUrlAsync(string key, string contentType, TimeSpan ttl) =>
        s3.GetPreSignedURLAsync(new GetPreSignedUrlRequest
        {
            BucketName = _cfg.BucketFiles,
            Key = FullKey(StagingPrefix + key.TrimStart('/')),
            Verb = HttpVerb.PUT,
            ContentType = contentType,
            Expires = clock.GetUtcNow().UtcDateTime.Add(ttl),
        });

    public async Task<long?> GetSizeAsync(string key, CancellationToken ct = default)
    {
        try
        {
            var meta = await s3.GetObjectMetadataAsync(_cfg.BucketFiles, FullKey(key), ct);
            return meta.ContentLength;
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<UploadCheck> PromoteUploadAsync(string key, string fileName, CancellationToken ct = default)
    {
        var final = FullKey(key);
        try
        {
            await s3.CopyObjectAsync(new CopyObjectRequest
            {
                SourceBucket = _cfg.BucketFiles, SourceKey = FullKey(StagingPrefix + key.TrimStart('/')),
                DestinationBucket = _cfg.BucketFiles, DestinationKey = final,
                ContentType = FileTypes.ContentTypeFor(fileName), MetadataDirective = S3MetadataDirective.REPLACE,
                ServerSideEncryptionMethod = Sse,
            }, ct);
            await s3.DeleteObjectAsync(_cfg.BucketFiles, FullKey(StagingPrefix + key.TrimStart('/')), ct);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
        }
        var size = await GetSizeAsync(key, ct);
        if (size is null) return new UploadCheck(null);
        byte[] head;
        try
        {
            using var res = await s3.GetObjectAsync(new GetObjectRequest
            {
                BucketName = _cfg.BucketFiles, Key = final, ByteRange = new ByteRange(0, FileTypes.SignatureBytes - 1),
            }, ct);
            using var ms = new MemoryStream();
            await res.ResponseStream.CopyToAsync(ms, ct);
            head = ms.ToArray();
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.RequestedRangeNotSatisfiable) { head = []; }
        if (!FileTypes.SignatureMatches(fileName, head))
        {
            await s3.DeleteObjectAsync(_cfg.BucketFiles, final, ct);
            return new UploadCheck(null, $"Nội dung file không đúng định dạng {Path.GetExtension(fileName)} — file đã bị loại");
        }
        return new UploadCheck(size);
    }

    public Task<string> GetDownloadUrlAsync(string key, string fileName, bool inline, TimeSpan? ttl = null)
    {
        var req = new GetPreSignedUrlRequest
        {
            BucketName = _cfg.BucketFiles,
            Key = FullKey(key),
            Verb = HttpVerb.GET,
            Expires = clock.GetUtcNow().UtcDateTime.Add(ttl ?? TimeSpan.FromMinutes(_cfg.PresignMinutes)),
        };
        var type = FileTypes.ContentTypeFor(fileName);
        req.ResponseHeaderOverrides.ContentType = type == "text/plain" ? "text/plain; charset=utf-8" : type;
        req.ResponseHeaderOverrides.ContentDisposition = ContentDisposition(fileName, inline && FileTypes.IsInlineSafe(type));
        return s3.GetPreSignedURLAsync(req);
    }

    public async Task<long?> CopyAsync(string sourceKey, string destinationKey, string fileName, CancellationToken ct = default)
    {
        try
        {
            await s3.CopyObjectAsync(new CopyObjectRequest
            {
                SourceBucket = _cfg.BucketFiles, SourceKey = FullKey(sourceKey),
                DestinationBucket = _cfg.BucketFiles, DestinationKey = FullKey(destinationKey),
                ContentType = FileTypes.ContentTypeFor(fileName), MetadataDirective = S3MetadataDirective.REPLACE,
                ServerSideEncryptionMethod = Sse,
            }, ct);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
        return await GetSizeAsync(destinationKey, ct);
    }

    internal static string ContentDisposition(string fileName, bool inline)
    {
        var ascii = new string(fileName.Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark)
            .Select(c => c is 'đ' ? 'd' : c is 'Đ' ? 'D' : c < 128 && c != '"' && c != '\\' && !char.IsControl(c) ? c : '_').ToArray());
        return $"{(inline ? "inline" : "attachment")}; filename=\"{ascii}\"; filename*=UTF-8''{Uri.EscapeDataString(fileName)}";
    }

    private string FullKey(string key)
    {
        key = key.TrimStart('/');
        if (key.Length == 0 || key.Contains("..")) throw new ArgumentException("Key file không hợp lệ", nameof(key));
        return _cfg.FilesPrefix + key;
    }

    internal static IAmazonS3 CreateClient(S3Settings cfg)
    {
        var s3Config = new AmazonS3Config { ForcePathStyle = cfg.ForcePathStyle };
        if (string.IsNullOrWhiteSpace(cfg.ServiceUrl))
            s3Config.RegionEndpoint = RegionEndpoint.GetBySystemName(cfg.Region);
        else
        {
            s3Config.ServiceURL = cfg.ServiceUrl;
            s3Config.AuthenticationRegion = cfg.Region;
        }
        return new AmazonS3Client(cfg.AccessKey, cfg.SecretKey, s3Config);
    }
}
