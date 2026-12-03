using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Windows.Media.Imaging;
using MiraBox.Core;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    static readonly HttpClient StudioCatalogClient = new(new HttpClientHandler { AllowAutoRedirect = false })
        { Timeout = Timeout.InfiniteTimeSpan };
    readonly OnlineResourceSource studioCatalog = new(StudioCatalogClient);
    LibraryEntry[] studioWallpapers = [];

    async Task<object?> OnlineWallpaperCommand(string command, JsonElement message)
    {
        if (command == "online-wallpapers")
        {
            var address = OnlineResourceSource.ConfiguredCatalog();
            if (address is null) return null;
            studioWallpapers = await studioCatalog.ReadCatalog(PixBuddyAccountUri(), shutdown.Token);
            return studioWallpapers.Select(entry => new { id = entry.Resource.Id, name = entry.Resource.Name, type = entry.Type, resourceVersion = entry.OnlineVersion, thumbnailUrl = entry.OnlineThumbnail, hot = entry.Hot, added = entry.Added.ToUnixTimeMilliseconds() }).ToArray();
        }

        var resourceId = message.GetProperty("resourceId").GetString();
        var entryToDownload = studioWallpapers.FirstOrDefault(entry => entry.Resource.Id == resourceId)
            ?? throw new InvalidOperationException("请刷新在线资源目录后重试。");
        Directory.CreateDirectory(library.MediaRoot);
        var temporary = Path.Combine(library.MediaRoot, Guid.NewGuid() + ".upload");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(entryToDownload.Type == "视频" ? TimeSpan.FromMinutes(10) : TimeSpan.FromSeconds(45));
        try
        {
            if (pixBuddyAccountToken is not null)
            {
                var catalog = OnlineResourceSource.ConfiguredCatalog()!;
                var id = entryToDownload.Resource.Id["online:".Length..];
                using var authorization = new HttpRequestMessage(HttpMethod.Post,
                    new Uri(catalog, "/api/client/v1/resources/" + Uri.EscapeDataString(id) + "/download"))
                {
                    Content = System.Net.Http.Json.JsonContent.Create(new {
                        clientVersion = message.GetProperty("engineVersion").GetString(),
                        supportedCapabilities = Array.Empty<string>(),
                    }),
                };
                AuthorizePixBuddyRequest(authorization);
                var response = await ReadTemplateResponse(authorization, timeout.Token);
                if (entryToDownload.OnlineVersion is { } version && response.GetProperty("version").GetString() != version)
                    throw new InvalidDataException("在线资源版本已变化，请刷新目录后重试。");
            }
            await studioCatalog.Download(entryToDownload, temporary, null, timeout.Token,
                await RequirePixBuddySession(), PixBuddyAccountUri());
            if (entryToDownload.Type == "视频")
            {
                var extension = OnlineResourceSource.Extension(entryToDownload);
                return await ProcessStudioVideo(temporary, entryToDownload.Resource.Name + extension, extension,
                    entryToDownload.Resource.Id["online:".Length..], entryToDownload.OnlineVersion);
            }
            using var file = File.OpenRead(temporary);
            var frame = BitmapDecoder.Create(file, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None).Frames[0];
            var width = frame.PixelWidth;
            var height = frame.PixelHeight;
            if (width < 1 || height < 1 || (long)width * height > 24_000_000)
                throw new InvalidDataException("壁纸尺寸超出限制。");
            file.Position = 0;
            var hash = Convert.ToHexString(SHA256.HashData(file)).ToLowerInvariant();
            var mediaName = "online-" + hash + OnlineResourceSource.Extension(entryToDownload).ToLowerInvariant();
            file.Dispose();
            try { File.Move(temporary, Path.Combine(library.MediaRoot, mediaName)); }
            catch (IOException) when (File.Exists(Path.Combine(library.MediaRoot, mediaName))) { }
            return new { resourceId = entryToDownload.Resource.Id["online:".Length..], resourceVersion = entryToDownload.OnlineVersion, name = entryToDownload.Resource.Name, width, height, hash, imageUrl = "https://media.studio.local/" + mediaName };
        }
        finally { File.Delete(temporary); }
    }
}
