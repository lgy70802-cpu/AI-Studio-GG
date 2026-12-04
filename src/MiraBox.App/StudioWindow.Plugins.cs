using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using MiraBox.Core;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    readonly Grid pluginHost = new() { Width = 1, Height = 1, IsHitTestVisible = false };
    readonly Dictionary<string, WoodlandRuntime> pluginOutputs = new();
    readonly Dictionary<string, PluginOutputSession> pluginOutputSessions = new();
    readonly Dictionary<(string Serial, string Settings), ChronoDanceHostTimeline> chronoTimelines = new();
    WoodlandRuntime? chronoPreviewRuntime;
    Window? pluginPreviewWindow;

    ChronoDanceHostTimeline ChronoTimeline(string? serial, JsonObject settings)
    {
        var signature = JsonSerializer.Serialize(new { mode = settings["motionMode"], frequency = settings["danceEveryMinutes"],
            piece = settings["choreography"], playOnStart = settings["playOnStart"] });
        var key = (serial ?? "", signature);
        if (!chronoTimelines.TryGetValue(key, out var timeline)) chronoTimelines[key] = timeline = new();
        return timeline;
    }

    bool CanUpgradeChronoDance() => chronoPreviewRuntime == null &&
        !pluginOutputs.Values.Any(runtime => runtime.PluginId == CraftPluginStore.ChronoDanceId);

    async Task<object?> ChronoDanceDebug(string command, JsonElement request)
    {
        var serial = request.GetProperty("serial").GetString()!;
        var device = pluginOutputs.GetValueOrDefault(serial);
        if (device?.Timeline == null) return null;
        if (command == "debug-chrono-control")
        {
            device.Timeline.Command(request.GetProperty("action").GetString()!);
            return true;
        }
        var preview = chronoPreviewRuntime;
        var sameTimeline = ReferenceEquals(preview?.Timeline, device.Timeline);
        var at = ChronoDanceHostTimeline.ReadClock().At;
        var rawOutput = await device.ReadChronoDancePoseForTest(at);
        var rawPreview = sameTimeline ? await preview!.ReadChronoDancePoseForTest(at) : "null";
        return new { at, sameTimeline, outputError = device.Error, previewError = preview?.Error,
            output = JsonSerializer.Deserialize<JsonElement>(rawOutput),
            preview = JsonSerializer.Deserialize<JsonElement>(rawPreview),
            image = device.Frame is { } frame ? EncodePreview(frame) : null };
    }

    sealed class PluginOutputSession(D92StaticOutput output)
    {
        public readonly PluginFrameRateController Rate = new();
        public readonly Guid Submission = output.SubmissionId;
        public long Started = Stopwatch.GetTimestamp(), LastPreview, Offered, Writes, FreshWrites;
        public int Encoded;
        public double EncodeMs, BrowserJpegMs, BrowserDrawMs, DecodeMs, IntervalMs, RenderFps, UsbFps;
        public int Intervals;
    }

    void StartPluginFrames(SavedDevice device, WoodlandRuntime plugin, D92StaticOutput output, int rotation)
    {
        var session = new PluginOutputSession(output);
        pluginOutputSessions[device.Serial] = session;
        plugin.FrameChanged += () =>
        {
            if (plugin.Error is { } error) themeErrors[device.Serial] = error;
        };
        plugin.ConsumeOutputFrame = async frame =>
        {
            if (output.DisplayStandby) return;
            try
            {
                var now = Stopwatch.GetTimestamp();
                var jpeg = await Task.Run(() => D92StaticImage.EncodePlugin(rotation, frame, device.Model));
                if (!pluginOutputSessions.TryGetValue(device.Serial, out var current) || !ReferenceEquals(current, session) ||
                    output.DisplayStandby || !output.RefreshStill(session.Submission, jpeg)) return;
                session.EncodeMs += Stopwatch.GetElapsedTime(now).TotalMilliseconds;
                session.Encoded++;
                var timing = plugin.ChronoDanceTiming;
                session.BrowserJpegMs += timing.JpegMs;
                session.BrowserDrawMs += timing.DrawMs;
                session.DecodeMs += timing.DecodeMs;
                if (timing.IntervalMs > 0) { session.IntervalMs += timing.IntervalMs; session.Intervals++; }
                themeErrors.Remove(device.Serial);
                if (HomePreviewActive && device.Serial == selected && Stopwatch.GetElapsedTime(session.LastPreview).TotalMilliseconds >= 250)
                {
                    themePreviews[device.Serial] = EncodePreview(FitPlugin(frame, device));
                    session.LastPreview = now;
                }
                var elapsed = Stopwatch.GetElapsedTime(session.Started).TotalSeconds;
                if (elapsed < 2) return;

                var writes = output.Frames;
                var fresh = output.DistinctLiveFrames;
                var offered = plugin.OfferedFrames;
                var offeredFps = (offered - session.Offered) / elapsed;
                var writeFps = (writes - session.Writes) / elapsed;
                var encodeMs = session.EncodeMs / session.Encoded;
                session.RenderFps = session.Encoded / elapsed;
                session.UsbFps = (fresh - session.FreshWrites) / elapsed;
                var rate = session.Rate.Observe(now / (double)Stopwatch.Frequency, offeredFps, session.RenderFps,
                    writeFps, encodeMs, output.LastWriteMilliseconds);
                plugin.EffectiveFps = output.PluginEffectiveFps = rate;
                Log(new { at = DateTimeOffset.Now, serial = device.Serial, model = device.Model, @event = "plugin-performance",
                    targetFps = D92StaticOutput.MaxLiveFps, effectiveFps = rate, offeredFps, renderFps = session.RenderFps,
                    usbFps = writeFps, distinctUsbFps = session.UsbFps, encodeMs, usbWriteMs = output.LastWriteMilliseconds,
                    maxFreshFrameGapMs = output.TakeMaximumLiveFrameGapMs(), connections = output.Connections,
                    requestedPluginFps = timing.RequestedFps, browserJpegMs = session.BrowserJpegMs / session.Encoded,
                    browserDrawMs = session.BrowserDrawMs / session.Encoded, hostDecodeMs = session.DecodeMs / session.Encoded,
                    hostInputIntervalMs = session.Intervals > 0 ? session.IntervalMs / session.Intervals : 0 });
                session.Started = Stopwatch.GetTimestamp();
                session.Offered = offered;
                session.Writes = writes;
                session.FreshWrites = fresh;
                session.EncodeMs = session.Encoded = 0;
                session.BrowserJpegMs = session.BrowserDrawMs = session.DecodeMs = session.IntervalMs = session.Intervals = 0;
            }
            catch (Exception ex)
            {
                if (pluginOutputSessions.TryGetValue(device.Serial, out var current) && ReferenceEquals(current, session))
                    themeErrors[device.Serial] = ex.Message;
            }
        };
    }
    CraftPluginStore CraftStore => new(Path.Combine(dataRoot, "Plugins"));
    const string PluginPrefix = "craft-plugin:";

    CraftPluginEntry FindPlugin(string id) => CraftStore.Entries.FirstOrDefault(p => p.Id == id)
        ?? throw new InvalidOperationException("此插件已缺失，请重新导入。");

    string PluginSettingsPath(CraftPluginEntry entry) =>
        Path.Combine(dataRoot, "Plugins", Path.GetFileName(CraftStore.PackagePath(entry)) + "-settings.json");

    static JsonObject PluginDefaults(CraftPluginEntry entry)
    {
        var settings = JsonNode.Parse(entry.DefaultSettings ?? "{}")!.AsObject();
        if (entry.Id == CraftPluginStore.WoodlandId) settings["hour12"] ??= entry.Hour12;
        return settings;
    }

    static bool EditablePluginSetting(KeyValuePair<string, JsonNode?> field) =>
        field.Key != "ActionGeometry" && field.Value?.GetValueKind() is
            JsonValueKind.True or JsonValueKind.False or JsonValueKind.String or JsonValueKind.Number;

    JsonObject PluginSettings(CraftPluginEntry entry)
    {
        var settings = PluginDefaults(entry);
        var path = PluginSettingsPath(entry);
        if (!File.Exists(path)) return settings;
        var stored = JsonNode.Parse(File.ReadAllText(path))!.AsObject();
        foreach (var field in settings.Where(EditablePluginSetting).ToArray())
            if (stored[field.Key] is JsonValue value) settings[field.Key] = value.DeepClone();
        return settings;
    }

    WoodlandRuntime OpenPlugin(Panel panel, CraftPluginEntry entry, SavedDevice? device, JsonObject? previewSettings = null, bool output = false, bool shareTimeline = false)
    {
        var width = device?.Model == "D69" ? 1280 : 1920;
        var height = device?.Model == "D69" ? 480 : 462;
        if (device?.Portrait == true) (width, height) = (height, width);
        // Woodland's artwork is designed for a fixed ratio. Fit the result to the target separately.
        if (entry.Id == CraftPluginStore.WoodlandId) (width, height) = (entry.Width, entry.Height);
        var configuration = previewSettings ?? PluginSettings(entry);
        var timeline = entry.Id == CraftPluginStore.ChronoDanceId && (output || shareTimeline) &&
            Version.TryParse(entry.Version, out var version) && version >= new Version(1, 1, 0)
            ? ChronoTimeline(device?.Serial, configuration) : null;
        return new WoodlandRuntime(panel, entry, CraftStore.PackagePath(entry),
            Path.Combine(dataRoot, "PluginFrames", entry.PackageDirectory, "unused.image"), width, height,
            entry.Hour12, cacheFrames: false, configuredSettings: configuration,
            targetFps: output ? D92StaticOutput.MaxLiveFps : 10, timeline: timeline);
    }

    static BitmapSource FitPlugin(BitmapSource frame, SavedDevice? device)
    {
        int width = device?.Model == "D69" ? 1280 : 1920;
        int height = device?.Model == "D69" ? 480 : 462;
        if (device?.Portrait == true) (width, height) = (height, width);
        if (frame.PixelWidth == width && frame.PixelHeight == height) return frame;
        var scale = Math.Min((double)width / frame.PixelWidth, (double)height / frame.PixelHeight);
        var imageWidth = frame.PixelWidth * scale;
        var imageHeight = frame.PixelHeight * scale;
        var drawing = new DrawingVisual();
        using (var context = drawing.RenderOpen())
        {
            context.DrawRectangle(Brushes.Black, null, new Rect(0, 0, width, height));
            context.DrawImage(frame, new Rect((width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight));
        }
        var output = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        output.Render(drawing);
        output.Freeze();
        return output;
    }

    async Task<object> PreviewCraft(CraftPluginEntry entry, SavedDevice? device, JsonObject? previewSettings = null)
    {
        pluginPreviewWindow?.Close();
        var panel = new Grid { Background = Brushes.Black };
        var image = new Image { Stretch = Stretch.Uniform };
        var runtime = OpenPlugin(panel, entry, device, previewSettings, shareTimeline: true);
        panel.Children.Add(image);
        var dialog = new Window { Owner = this, Title = entry.Name + " · 实时预览",
            Width = device?.Portrait == true ? 350 : 900, Height = device?.Portrait == true ? 650 : 320,
            WindowStartupLocation = WindowStartupLocation.CenterOwner, Content = panel };
        if (runtime.PluginId == CraftPluginStore.ChronoDanceId) chronoPreviewRuntime = runtime;
        if (runtime.Timeline is { } timeline)
        {
            var buttons = new StackPanel { Orientation = Orientation.Horizontal };
            var play = new Button { Content = "播放一次", Margin = new Thickness(6), Padding = new Thickness(10, 4, 10, 4) };
            var pause = new Button { Content = timeline.Paused ? "恢复" : "暂停", Margin = new Thickness(6), Padding = new Thickness(10, 4, 10, 4) };
            play.Click += (_, _) => { timeline.Command("play"); pause.Content = "暂停"; };
            pause.Click += (_, _) => { timeline.Command(timeline.Paused ? "resume" : "pause"); pause.Content = timeline.Paused ? "恢复" : "暂停"; };
            buttons.Children.Add(play); buttons.Children.Add(pause);
            var layout = new DockPanel();
            DockPanel.SetDock(buttons, Dock.Bottom);
            layout.Children.Add(buttons);
            dialog.Content = null;
            layout.Children.Add(panel);
            dialog.Content = layout;
        }
        runtime.FrameChanged += () =>
        {
            dialog.Title = entry.Name + " · " + (runtime.Error ?? "实时预览");
            if (runtime.Frame is { } frame) image.Source = FitPlugin(frame, device);
        };
        void UpdatePreviewVisibility() => _ = runtime.SetPreviewVisibility(MainWindowVisible &&
            dialog.IsVisible && dialog.WindowState != WindowState.Minimized);
        void OnOwnerStateChanged(object? sender, EventArgs e) => UpdatePreviewVisibility();
        void OnOwnerVisibilityChanged(object sender, DependencyPropertyChangedEventArgs e) => UpdatePreviewVisibility();
        StateChanged += OnOwnerStateChanged;
        IsVisibleChanged += OnOwnerVisibilityChanged;
        dialog.StateChanged += (_, _) => UpdatePreviewVisibility();
        dialog.IsVisibleChanged += (_, _) => UpdatePreviewVisibility();
        dialog.Closed += (_, _) =>
        {
            StateChanged -= OnOwnerStateChanged;
            IsVisibleChanged -= OnOwnerVisibilityChanged;
            pluginPreviewWindow = null;
            if (ReferenceEquals(chronoPreviewRuntime, runtime)) chronoPreviewRuntime = null;
            runtime.Dispose();
        };
        pluginPreviewWindow = dialog;
        dialog.Show();
        try { await runtime.Ready.WaitAsync(TimeSpan.FromSeconds(20)); }
        catch (TaskCanceledException) { return false; }
        catch { dialog.Close(); throw; }
        return true;
    }

    async Task<object> CraftCommand(string command, JsonElement message, bool online)
    {
        var entry = FindPlugin(message.GetProperty("pluginId").GetString()!);
        var device = message.TryGetProperty("serial", out var serial) ? saved.GetValueOrDefault(serial.GetString() ?? "") : null;
        if ((command is "craft-cover" or "craft-preview") &&
            message.TryGetProperty("target", out var target) && target.ValueKind == JsonValueKind.Object &&
            target.TryGetProperty("model", out var model) && model.ValueKind == JsonValueKind.String &&
            model.GetString() is "D69" or "D92" &&
            target.TryGetProperty("portrait", out var portrait) && portrait.ValueKind is JsonValueKind.True or JsonValueKind.False)
            device = new SavedDevice(device?.Serial ?? "", model.GetString()!, Portrait: portrait.GetBoolean());
        if (command == "craft-cover") return await CraftCover(entry, device);
        if (command == "craft-remove")
        {
            var themeId = PluginPrefix + entry.Id;
            var affected = saved.Values.Where(item => item.ThemeId == themeId).ToArray();
            if (affected.Any(item => item.Playing || outputs.ContainsKey(item.Serial)))
                throw new InvalidOperationException("此插件仍是某台设备的播放内容，请先在该设备上更换内容。");
            pluginPreviewWindow?.Close();
            CraftStore.Remove(entry);
            foreach (var item in affected)
                saved[item.Serial] = item with { ThemeId = null, ThemeName = null, ImageFile = null };
            foreach (var orientation in orientationOutputs.Where(item => item.Value.ThemeId == themeId).Select(item => item.Key).ToArray())
                orientationOutputs.Remove(orientation);
            orientationHistory.RemoveAll(item => item.ThemeId == themeId);
            Save();
            return true;
        }
        if (command == "craft-settings") return PluginSettings(entry).Where(EditablePluginSetting).ToDictionary(field => field.Key, field => field.Value);
        if (command == "craft-configure")
        {
            var path = PluginSettingsPath(entry);
            var values = message.GetProperty("settings");
            var settings = new JsonObject();
            foreach (var field in PluginDefaults(entry).Where(EditablePluginSetting))
            {
                if (!values.TryGetProperty(field.Key, out var value)) throw new InvalidDataException("配置字段缺失。");
                var type = field.Value!.GetValueKind();
                bool valid = type is JsonValueKind.True or JsonValueKind.False
                    ? value.ValueKind is JsonValueKind.True or JsonValueKind.False
                    : type == value.ValueKind;
                if (!valid || value.GetRawText().Length > 4096) throw new InvalidDataException("配置字段值无效。");
                settings[field.Key] = JsonNode.Parse(value.GetRawText());
            }
            File.WriteAllText(path + ".tmp", settings.ToJsonString());
            File.Move(path + ".tmp", path, true);
            return true;
        }
        if (command == "craft-preview")
        {
            JsonObject? previewSettings = null;
            if (message.TryGetProperty("settings", out var values) && values.ValueKind == JsonValueKind.Object)
            {
                previewSettings = PluginSettings(entry);
                foreach (var field in previewSettings.Where(EditablePluginSetting).ToArray())
                {
                    if (!values.TryGetProperty(field.Key, out var value)) continue;
                    var type = field.Value!.GetValueKind();
                    var valid = type is JsonValueKind.True or JsonValueKind.False
                        ? value.ValueKind is JsonValueKind.True or JsonValueKind.False : type == value.ValueKind;
                    if (!valid || value.GetRawText().Length > 4096) throw new InvalidDataException("配置字段值无效。");
                    previewSettings[field.Key] = JsonNode.Parse(value.GetRawText());
                }
            }
            return await PreviewCraft(entry, device, previewSettings);
        }
        if (device == null || !online) throw new InvalidOperationException("请选择已连接的设备。");
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(entry.Id + "|" + device.Serial + "|" + device.Portrait)));
        var next = device with { ThemeId = PluginPrefix + entry.Id, ThemeName = entry.Name,
            ImageFile = "plugin-" + key + ".image", VideoFile = null, ThemeFile = null, Playing = true, ManualStandby = false };
        try { await Start(next); }
        catch
        {
            if (device.Playing && device.ImageFile != null && !outputs.ContainsKey(device.Serial))
                try { await Start(device); } catch (Exception ex) { errors[device.Serial] = ex.Message; }
            throw;
        }
        InvalidatePlaylistWork(device.Serial);
        playlistProgress.Remove(device.Serial);
        saved[device.Serial] = next;
        Save();
        return true;
    }

    async Task<string> CraftCover(CraftPluginEntry entry, SavedDevice? device)
    {
        var directory = Path.Combine(dataRoot, "PluginCovers", entry.PackageDirectory);
        var path = Path.Combine(directory, $"{device?.Model ?? "D92"}-{device?.Portrait == true}.jpg");
        if (!File.Exists(path))
        {
            var package = CraftStore.PackagePath(entry);
            using var manifest = JsonDocument.Parse(File.ReadAllText(Path.Combine(package, "manifest.json")));
            BitmapSource? artwork = null;
            if (manifest.RootElement.TryGetProperty("PreviewImage", out var cover) && cover.ValueKind == JsonValueKind.String)
            {
                var relative = cover.GetString()!;
                if (!Path.IsPathRooted(relative) && relative.IndexOf(':') < 0)
                {
                    var candidate = Path.GetFullPath(Path.Combine(package, relative));
                    if (candidate.StartsWith(package + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
                        File.Exists(candidate) && new FileInfo(candidate).Length < 10_000_000)
                    {
                        try
                        {
                            using var source = File.OpenRead(candidate);
                            artwork = BitmapFrame.Create(source, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
                        }
                        catch (NotSupportedException) { }
                        catch (FileFormatException) { }
                    }
                }
            }
            if (artwork == null)
            {
                using var runtime = OpenPlugin(pluginHost, entry, device);
                await runtime.Ready.WaitAsync(TimeSpan.FromSeconds(8));
                artwork = runtime.Frame ?? throw new InvalidOperationException("插件未生成预览画面。");
            }
            var frame = FitPlugin(artwork, device);
            var thumbnail = new TransformedBitmap(frame, new ScaleTransform(0.4, 0.4));
            var encoder = new JpegBitmapEncoder { QualityLevel = 85 };
            encoder.Frames.Add(BitmapFrame.Create(thumbnail));
            Directory.CreateDirectory(directory);
            using var output = File.Create(path + ".tmp");
            encoder.Save(output);
            output.Close();
            File.Move(path + ".tmp", path, true);
        }
        return "data:image/jpeg;base64," + Convert.ToBase64String(File.ReadAllBytes(path));
    }
}
