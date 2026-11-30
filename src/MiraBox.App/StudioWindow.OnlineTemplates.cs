using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    async Task<object?> OnlineTemplateCommand(string command, JsonElement message)
    {
        var catalog = OnlineResourceSource.ConfiguredCatalog();
        if (catalog is null) return null;
        var root = new Uri(catalog, "/api/client/v1/");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(45));
        if (command == "online-templates")
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(root, "catalog?kind=template&entitlement=free&limit=100"));
            JsonElement result;
            try { result = await ReadTemplateResponse(request, timeout.Token); }
            catch (HttpRequestException ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound &&
                catalog.AbsolutePath.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
            {
                return Array.Empty<object>();
            }
            return result.GetProperty("items").EnumerateArray().Select(item => new {
                id = item.GetProperty("id").GetString(),
                name = item.GetProperty("name").GetString(),
                version = item.GetProperty("publishedVersion").GetString(),
                thumbnailUrl = item.TryGetProperty("thumbUrl", out var thumbnail) ? OnlineResourceSource.ArtworkUrl(root, thumbnail.GetString()) : null,
                hot = item.GetProperty("downloads").GetInt32(),
                added = item.GetProperty("createdAt").GetInt64(),
            }).ToArray();
        }

        var id = message.GetProperty("resourceId").GetString();
        if (id is not { Length: > 0 and <= 80 } || !id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
            throw new InvalidDataException("模板 ID 无效。");
        using var download = new HttpRequestMessage(HttpMethod.Post, new Uri(root, "resources/" + id + "/download")) {
            Content = JsonContent.Create(new { clientVersion = message.GetProperty("engineVersion").GetString(),
                supportedCapabilities = Array.Empty<string>() }),
        };
        AuthorizePixBuddyRequest(download);
        var payload = await ReadTemplateResponse(download, timeout.Token);
        if (payload.GetProperty("kind").GetString() != "template")
            throw new InvalidDataException("所选资源不是主题模板。");
        if (payload.GetProperty("dependencies").GetArrayLength() != 0)
            throw new InvalidDataException("此测试版支持无外部素材依赖的模板。");
        var file = payload.GetProperty("files").EnumerateArray().FirstOrDefault(entry =>
            entry.GetProperty("role").GetString() == "package" && entry.GetProperty("ext").GetString() == ".d92pkg");
        if (file.ValueKind == JsonValueKind.Undefined ||
            !Uri.TryCreate(root, file.GetProperty("url").GetString(), out var address) ||
            address.GetLeftPart(UriPartial.Authority) != root.GetLeftPart(UriPartial.Authority))
            throw new InvalidDataException("模板包下载地址无效。");
        using var package = new HttpRequestMessage(HttpMethod.Get, address);
        var bytes = await ReadStudioResponse(package, 32 * 1024 * 1024, timeout.Token);
        var checksum = Convert.ToHexString(SHA256.HashData(bytes));
        if (!checksum.Equals(file.GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("模板包校验失败。");
        return new { resourceId = id, version = payload.GetProperty("version").GetString(), manifest = payload.GetProperty("manifest") };
    }

    async Task<string?> OnlineArtwork(JsonElement message)
    {
        var catalog = OnlineResourceSource.ConfiguredCatalog();
        if (catalog is null) return null;
        var artwork = OnlineResourceSource.ArtworkUrl(catalog, message.GetProperty("url").GetString());
        if (artwork is null) return null;
        var address = new Uri(artwork);
        if (!address.AbsolutePath.StartsWith("/api/storage/", StringComparison.Ordinal) &&
            !(catalog.AbsolutePath.EndsWith(".json", StringComparison.OrdinalIgnoreCase) &&
              studioWallpapers.Any(entry => entry.OnlineThumbnail == address.AbsoluteUri)))
            return null;
        var mime = Path.GetExtension(address.AbsolutePath).ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".gif" => "image/gif",
            ".bmp" => "image/bmp",
            ".webp" => "image/webp",
            ".svg" => "image/svg+xml",
            _ => null,
        };
        if (mime is null) return null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        var bytes = await ReadStudioResponse(request, 2 * 1024 * 1024, timeout.Token);
        return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
    }

    async Task<JsonElement> ReadTemplateResponse(HttpRequestMessage request, CancellationToken token)
    {
        using var json = JsonDocument.Parse(await ReadStudioResponse(request, 2 * 1024 * 1024, token));
        return json.RootElement.Clone();
    }

    async Task<byte[]> ReadStudioResponse(HttpRequestMessage request, int limit, CancellationToken token)
    {
        using var response = await StudioCatalogClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
        if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized)
        {
            if (pixBuddyAccountToken is { } activeToken && request.Headers.Authorization?.Parameter == activeToken)
            {
                pixBuddyAccountToken = null;
                Reply(new { accountExpired = true });
            }
            throw new HttpRequestException(request.RequestUri?.AbsolutePath.EndsWith("/account/login", StringComparison.Ordinal) == true
                ? "邮箱或密码错误，或账号已停用。"
                : "PixBuddy 登录已失效。请重新登录，或重试下载免费资源。");
        }
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"在线服务请求失败（HTTP {(int)response.StatusCode}）。", null, response.StatusCode);
        if (response.Content.Headers.ContentLength > limit) throw new InvalidDataException("模板响应超过大小限制。");
        await using var stream = await response.Content.ReadAsStreamAsync(token);
        using var result = new MemoryStream();
        var buffer = new byte[65536];
        int count;
        while ((count = await stream.ReadAsync(buffer.AsMemory(), token)) > 0)
        {
            if (result.Length + count > limit) throw new InvalidDataException("模板响应超过大小限制。");
            result.Write(buffer, 0, count);
        }
        return result.ToArray();
    }
}
