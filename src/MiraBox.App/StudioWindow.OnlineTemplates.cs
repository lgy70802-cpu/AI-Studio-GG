using System.IO;
using System.IO.Compression;
using MiraBox.Core;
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
        var root = new Uri(PixBuddyAccountUri(), "/api/client/v1/");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(45));
        if (command is "online-templates" or "online-plugins")
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(root, command == "online-plugins" ? "pixbuddy/plugins" : "pixbuddy/templates"));
            JsonElement result;
            try { result = await ReadTemplateResponse(request, timeout.Token); }
            catch (HttpRequestException ex) when (command == "online-plugins" && ex.StatusCode == System.Net.HttpStatusCode.NotFound)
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
        var plugin = command == "online-plugin-download";
        if (payload.GetProperty("kind").GetString() != (plugin ? "plugin_capability" : "template"))
            throw new InvalidDataException("所选资源类型与目录不符。");
        if (payload.GetProperty("dependencies").GetArrayLength() != 0)
            throw new InvalidDataException("此测试版支持无外部素材依赖的模板。");
        var file = payload.GetProperty("files").EnumerateArray().FirstOrDefault(entry =>
            entry.GetProperty("role").GetString() == (plugin ? "primary" : "package") &&
            entry.GetProperty("ext").GetString() == (plugin ? ".pixbuddyplugin" : ".d92pkg"));
        if (file.ValueKind == JsonValueKind.Undefined ||
            !Uri.TryCreate(root, file.GetProperty("url").GetString(), out var address) ||
            address.GetLeftPart(UriPartial.Authority) != root.GetLeftPart(UriPartial.Authority) ||
            !address.AbsolutePath.StartsWith("/api/storage/", StringComparison.Ordinal))
            throw new InvalidDataException("模板包下载地址无效。");
        using var package = new HttpRequestMessage(HttpMethod.Get, address);
        AuthorizePixBuddyRequest(package);
        var bytes = await ReadStudioResponse(package, (plugin ? 64 : 32) * 1024 * 1024, timeout.Token);
        var checksum = Convert.ToHexString(SHA256.HashData(bytes));
        if (!checksum.Equals(file.GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("资源包校验失败。");
        if (plugin)
        {
            await commands.WaitAsync(timeout.Token);
            try
            {
                var canUpgrade = CanUpgradeChronoDance();
                return await Task.Run(() => InstallOnlinePlugin(bytes, canUpgrade), timeout.Token);
            }
            finally { commands.Release(); }
        }
        return new { resourceId = id, version = payload.GetProperty("version").GetString(), manifest = payload.GetProperty("manifest") };
    }

    CraftPluginImport InstallOnlinePlugin(byte[] bytes, bool allowChronoDanceUpgrade)
    {
        const long expandedLimit = 256L * 1024 * 1024;
        var staging = Directory.CreateTempSubdirectory("pixbuddy-plugin-").FullName;
        try
        {
            using var zip = new ZipArchive(new MemoryStream(bytes, writable: false));
            if (zip.Entries.Count is 0 or > 2048 || zip.Entries.Any(entry => entry.Length > expandedLimit) ||
                zip.Entries.Sum(entry => entry.Length) > expandedLimit)
                throw new InvalidDataException("插件包的解压大小超出限制。");
            var buffer = new byte[81920];
            foreach (var entry in zip.Entries)
            {
                var name = entry.FullName.TrimEnd('/');
                if (name.Split('/').Any(part => part is "" or "." or ".." || part.EndsWith('.') || part.EndsWith(' ') ||
                    part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0))
                    throw new InvalidDataException("插件包包含无效路径。");
                var destination = Path.GetFullPath(Path.Combine(staging, name));
                if (!destination.StartsWith(staging + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("插件包包含无效路径。");
                if (entry.Name.Length == 0) Directory.CreateDirectory(destination);
                else
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
                    using var source = entry.Open();
                    using var target = new FileStream(destination, FileMode.CreateNew);
                    long remaining = entry.Length;
                    int count;
                    while ((count = source.Read(buffer)) > 0)
                    {
                        remaining -= count;
                        if (remaining < 0) throw new InvalidDataException("插件包声明的解压大小无效。");
                        target.Write(buffer, 0, count);
                    }
                    if (remaining != 0) throw new InvalidDataException("插件包内容不完整。");
                }
            }
            if (File.Exists(Path.Combine(staging, "manifest.json")))
                return CraftStore.Import(staging, DateTimeOffset.UtcNow, allowChronoDanceUpgrade: allowChronoDanceUpgrade);
            var folders = Directory.GetDirectories(staging).Where(folder => File.Exists(Path.Combine(folder, "manifest.json"))).ToArray();
            if (folders.Length != 1) throw new InvalidDataException("插件包需要包含一个 manifest.json。");
            return CraftStore.Import(folders[0], DateTimeOffset.UtcNow, allowChronoDanceUpgrade: allowChronoDanceUpgrade);
        }
        finally { Directory.Delete(staging, recursive: true); }
    }

    async Task<string?> OnlineArtwork(JsonElement message)
    {
        var catalog = OnlineResourceSource.ConfiguredCatalog();
        if (catalog is null) return null;
        var artwork = OnlineResourceSource.ArtworkUrl(catalog, message.GetProperty("url").GetString());
        if (artwork is null) return null;
        var address = new Uri(artwork);
        if (!address.AbsolutePath.StartsWith("/api/client/v1/pixbuddy/previews/", StringComparison.Ordinal))
            return null;
        string? mime = null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        var bytes = await ReadStudioResponse(request, 2 * 1024 * 1024, timeout.Token,
            type => mime = type);
        return mime is "image/png" or "image/jpeg" or "image/webp" or "image/svg+xml"
            ? "data:" + mime + ";base64," + Convert.ToBase64String(bytes) : null;
    }

    async Task<JsonElement> ReadTemplateResponse(HttpRequestMessage request, CancellationToken token)
    {
        using var json = JsonDocument.Parse(await ReadStudioResponse(request, 2 * 1024 * 1024, token));
        return json.RootElement.Clone();
    }

    async Task<byte[]> ReadStudioResponse(HttpRequestMessage request, int limit, CancellationToken token, Action<string?>? readContentType = null)
    {
        using var response = await StudioCatalogClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
        if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized)
        {
            if (pixBuddyAccountToken is { } activeToken && request.Headers.Authorization?.Parameter == activeToken)
            {
                ClearPixBuddySession();
                Reply(new { accountExpired = true });
            }
            throw new HttpRequestException(request.RequestUri?.AbsolutePath.EndsWith("/account/login", StringComparison.Ordinal) == true
                ? "邮箱或密码错误，或账号已停用。"
                : "PixBuddy 登录已失效。请重新登录，或重试下载免费资源。");
        }
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"在线服务请求失败（HTTP {(int)response.StatusCode}）。", null, response.StatusCode);
        readContentType?.Invoke(response.Content.Headers.ContentType?.MediaType);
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
