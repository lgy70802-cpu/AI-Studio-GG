using System.IO;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    async Task<JsonArray> ReadBuiltinResources()
    {
        var root = Path.Combine(AppContext.BaseDirectory, "BuiltinResources");
        var manifest = Path.Combine(root, "manifest.json");
        if (!File.Exists(manifest)) return [];
        var bundle = JsonNode.Parse(File.ReadAllText(manifest));
        if (bundle?["schemaVersion"]?.GetValue<int>() != 1 || bundle["resources"] is not JsonArray resources)
            throw new InvalidDataException("内置资源清单无效。");
        foreach (var resource in resources)
        {
            if (resource?["kind"]?.GetValue<string>() == "template") continue;
            var asset = resource?["asset"]?.GetValue<string>();
            if (asset is null || !Regex.IsMatch(asset, @"\A[a-f0-9]{64}\.(png|jpg|jpeg|bmp|gif|mp4|m4v)\z"))
                throw new InvalidDataException("内置资源文件名无效。");
            var name = "builtin-" + asset;
            var target = Path.Combine(library.MediaRoot, name);
            if (!File.Exists(target)) File.Copy(Path.Combine(root, "assets", asset), target);
            resource!["mediaUrl"] = "https://media.studio.local/" + name;
            if (resource["kind"]?.GetValue<string>() == "video")
            {
                var posterName = Path.GetFileNameWithoutExtension(name) + ".video.jpg";
                var poster = Path.Combine(library.MediaRoot, posterName);
                if (!File.Exists(poster))
                {
                    var metadata = await new WindowsVideoProbe().ProbeAsync(target);
                    await File.WriteAllBytesAsync(poster, metadata.Thumbnail, shutdown.Token);
                }
                resource["thumbnailUrl"] = "https://media.studio.local/" + posterName;
            }
        }
        return (JsonArray)resources.DeepClone();
    }
}
