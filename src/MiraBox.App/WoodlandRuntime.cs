using System.IO;
using System.Text.Json;
using System.Windows.Controls;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using MiraBox.Core;

namespace MiraBox.App;

// A dedicated WebView context per canvas/settings, shared by preview and USB rendering.
// The original package is not rewritten. The bridge implements the subset used by Woodland.
internal sealed class WoodlandRuntime : IDisposable
{
    readonly WebView2 browser = new() { Width = 1, Height = 1 };
    readonly Panel host;
    readonly CraftPluginEntry entry;
    readonly string package, cache;
    readonly bool hour12;
    readonly bool cacheFrames;
    readonly System.Text.Json.Nodes.JsonObject? configuredSettings;
    readonly string origin = "https://plugin-" + Guid.NewGuid().ToString("N") + ".local/";
    readonly TaskCompletionSource ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    bool disposed;
    bool previewVisible = true;
    string? previousImage;
    bool consumingOutput;
    readonly int initialFps;
    Action? timelineChanged;
    double lastReceivedAt;
    internal ChronoDanceHostTimeline? Timeline { get; }
    internal (double JpegMs, double DrawMs, double DecodeMs, double IntervalMs, int RequestedFps) ChronoDanceTiming { get; private set; }
    internal int EffectiveFps { get; set; }
    internal long OfferedFrames { get; private set; }
    public WoodlandRuntime(Panel host, CraftPluginEntry entry, string package, string cache, int width, int height, bool hour12, bool cacheFrames = true, System.Text.Json.Nodes.JsonObject? configuredSettings = null, int targetFps = 10, ChronoDanceHostTimeline? timeline = null)
    {
        this.host = host; this.entry = entry; this.package = package; this.cache = cache;
        Width = width; Height = height; this.hour12 = hour12;
        this.cacheFrames = cacheFrames;
        this.configuredSettings = configuredSettings;
        EffectiveFps = initialFps = targetFps;
        Timeline = timeline;
        if (cacheFrames && File.Exists(cache))
            try { AcceptFrame(File.ReadAllBytes(cache), false); } catch (Exception ex) when (ex is IOException or NotSupportedException or InvalidDataException) { }
        host.Children.Add(browser);
        _ = StartAsync();
    }
    internal string PluginId => entry.Id;
    public int Width { get; }
    public int Height { get; }
    public BitmapSource? Frame { get; private set; }
    public long Revision { get; private set; }
    public string? Error { get; private set; }
    public Task Ready => ready.Task;
    public event Action? FrameChanged;
    internal Func<BitmapSource, Task>? ConsumeOutputFrame { get; set; }
    public int Viewers { get; set; }
    public DateTimeOffset LastUsed { get; set; } = DateTimeOffset.UtcNow;
    public byte[]? Encoded { get; set; }
    public (long Revision, int Rotation, string Model) EncodedKey { get; set; }

    async Task StartAsync()
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(null,
                Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(cache))!, "Browser"));
            if (disposed) return;
            await browser.EnsureCoreWebView2Async(environment);
            if (disposed) return;
            var core = browser.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.SetVirtualHostNameToFolderMapping(new Uri(origin).Host, package, CoreWebView2HostResourceAccessKind.DenyCors);
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NavigationStarting += (_, navigation) => {
                if (!navigation.Uri.StartsWith(origin, StringComparison.OrdinalIgnoreCase)) navigation.Cancel = true;
            };
            core.FrameNavigationStarting += (_, navigation) => navigation.Cancel = true;
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, request) =>
            {
                if (!request.Request.Uri.StartsWith(origin, StringComparison.OrdinalIgnoreCase))
                    request.Response = environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.DownloadStarting += (_, download) => download.Cancel = true;
            core.NewWindowRequested += (_, request) => request.Handled = true;
            core.PermissionRequested += (_, request) => request.State = CoreWebView2PermissionState.Deny;
            core.ProcessFailed += (_, failure) => Fail("插件浏览器进程异常：" + failure.ProcessFailedKind);
            core.WebMessageReceived += async (_, message) => {
                var acknowledge = false;
                try
                {
                    if (disposed || !message.Source.StartsWith(origin, StringComparison.OrdinalIgnoreCase)) return;
                    using var payload = JsonDocument.Parse(message.WebMessageAsJson);
                    var node = payload.RootElement;
                    var eventName = node.GetProperty("event").GetString();
                    if (eventName == "chronodance-timeline" && Timeline != null &&
                        node.TryGetProperty("request", out var request) && request.TryGetInt32(out var requestId) &&
                        node.TryGetProperty("cursor", out var last) && last.TryGetInt64(out var cursor))
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new { chronodanceTimeline = Timeline.SnapshotFor(requestId, cursor) }));
                        return;
                    }
                    if (eventName == "frame")
                    {
                        if (consumingOutput) return;
                        acknowledge = true;
                        OfferedFrames += node.TryGetProperty("offered", out var offered) && offered.TryGetInt32(out var count) ? Math.Clamp(count, 1, 120) : 1;
                        var data = node.GetProperty("image").GetString()!;
                        if (string.Equals(previousImage, data, StringComparison.Ordinal)) return;
                        var prefix = data.StartsWith("data:image/png;base64,", StringComparison.Ordinal) ? "data:image/png;base64," : "data:image/jpeg;base64,";
                        if (!data.StartsWith(prefix, StringComparison.Ordinal) || data.Length > 12 * 1024 * 1024)
                            throw new InvalidDataException("插件帧格式或大小无效。");
                        var received = System.Diagnostics.Stopwatch.GetTimestamp();
                        AcceptFrame(Convert.FromBase64String(data[prefix.Length..]), true);
                        if (Timeline != null && node.TryGetProperty("chronoMetrics", out var metrics) && metrics.ValueKind == JsonValueKind.Object)
                        {
                            var at = received * (1000d / System.Diagnostics.Stopwatch.Frequency);
                            ChronoDanceTiming = (Metric(metrics, "jpegMs"), Metric(metrics, "drawMs"),
                                System.Diagnostics.Stopwatch.GetElapsedTime(received).TotalMilliseconds,
                                lastReceivedAt > 0 ? at - lastReceivedAt : 0, (int)Metric(metrics, "requestedFps"));
                            lastReceivedAt = at;
                        }
                        previousImage = data;
                        if (Frame is { } frame && ConsumeOutputFrame is { } consume)
                        {
                            consumingOutput = true;
                            await consume(frame);
                        }
                    }
                    else if (node.GetProperty("event").GetString() == "error") Fail(node.GetProperty("message").GetString()!);
                }
                catch (Exception ex) when (!disposed) { Fail("插件画面接收失败：" + ex.Message); }
                catch (Exception) when (disposed) { }
                finally
                {
                    if (acknowledge)
                    {
                        consumingOutput = false;
                        if (!disposed)
                        {
                            try { core.PostWebMessageAsJson(JsonSerializer.Serialize(new { pluginFrameAck = true, fps = EffectiveFps })); }
                            catch (InvalidOperationException) { /* The renderer can exit before acknowledging its last frame. */ }
                            catch (System.Runtime.InteropServices.COMException) { }
                        }
                    }
                }
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(Bridge
                .Replace("__INITIAL_FPS__", initialFps.ToString(System.Globalization.CultureInfo.InvariantCulture), StringComparison.Ordinal)
                .Replace("__CHRONODANCE_SHARED__", Timeline == null ? "false" : "true", StringComparison.Ordinal));
            var loaded = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            core.NavigationCompleted += (_, navigation) => {
                if (navigation.IsSuccess) loaded.TrySetResult();
                else loaded.TrySetException(new IOException("插件页面加载失败：" + navigation.WebErrorStatus));
            };
            core.Navigate(origin + entry.CodePath);
            await loaded.Task.WaitAsync(TimeSpan.FromSeconds(15));
            if (disposed) return;
            if (Timeline != null)
            {
                timelineChanged = () =>
                {
                    if (disposed || !previewVisible) return;
                    try { core.PostWebMessageAsJson("{\"chronodanceClockChanged\":true}"); }
                    catch (InvalidOperationException) { }
                    catch (System.Runtime.InteropServices.COMException) { }
                };
                Timeline.Changed += timelineChanged;
            }
            var args = JsonSerializer.Serialize(new { plugin = new { uuid = entry.Id } });
            var settings = configuredSettings ?? System.Text.Json.Nodes.JsonNode.Parse(entry.DefaultSettings ?? "{}")!.AsObject();
            settings["ActionGeometry"] = System.Text.Json.JsonSerializer.SerializeToNode(new { width = Width, height = Height });
            if (configuredSettings == null) settings["hour12"] = hour12;
            var appear = JsonSerializer.Serialize(new {
                @event = "willAppear", action = entry.ActionId, context = "woodland-instance",
                payload = new { settings }
            });
            if (entry.Format == "小屏宝")
                await core.ExecuteScriptAsync($"window.dispatchEvent(new CustomEvent(\"pixbuddy-start\",{{detail:{settings.ToJsonString()}}}));");
            else await core.ExecuteScriptAsync($"window.__craftAppear={appear};window.connectSDSocket('0','woodland-instance','registerPlugin',{JsonSerializer.Serialize(args)});");
            await ready.Task.WaitAsync(TimeSpan.FromSeconds(15));
            if (!previewVisible) await SetPreviewVisibility(false);
        }
        catch (Exception ex) when (!disposed) { Fail(ex.Message); }
        catch (Exception) when (disposed) { }
    }

    static double Metric(JsonElement metrics, string key) =>
        metrics.TryGetProperty(key, out var item) && item.TryGetDouble(out var number) && double.IsFinite(number)
            ? Math.Clamp(number, 0, 10_000) : 0;

    internal Task<string> ReadChronoDancePoseForTest(double timestamp) => browser.ExecuteScriptAsync(
        "window.__chronoDanceSample?.(" + timestamp.ToString(System.Globalization.CultureInfo.InvariantCulture) + ")");

    internal async Task SetPreviewVisibility(bool visible)
    {
        if (disposed) return;
        previewVisible = visible;
        if (!ready.Task.IsCompletedSuccessfully) return;
        browser.Visibility = visible ? System.Windows.Visibility.Visible : System.Windows.Visibility.Hidden;
        try
        {
            var core = browser.CoreWebView2;
            if (visible) { core.Resume(); timelineChanged?.Invoke(); }
            else if (await core.TrySuspendAsync() && previewVisible && !disposed) core.Resume();
        }
        catch (InvalidOperationException) when (disposed || previewVisible != visible) { }
        catch (System.Runtime.InteropServices.COMException) { /* Visibility can change while WebView2 processes the request. */ }
    }

    void AcceptFrame(byte[] jpeg, bool persist)
    {
        using var stream = new MemoryStream(jpeg);
        var frame = BitmapFrame.Create(stream, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        if (frame.PixelWidth != Width || frame.PixelHeight != Height) throw new InvalidDataException("插件画布尺寸与目标不一致。");
        frame.Freeze(); Frame = frame; Revision++; Error = null;
        if (persist && cacheFrames)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(cache)!);
            var temporary = cache + ".tmp";
            File.WriteAllBytes(temporary, jpeg);
            File.Move(temporary, cache, true);
        }
        if (persist) ready.TrySetResult();
        FrameChanged?.Invoke();
    }

    void Fail(string error)
    {
        Error = error;
        ready.TrySetException(new InvalidOperationException(error));
        FrameChanged?.Invoke();
    }

    // Deterministic wall-clock override is only used by the integration checks.
    internal Task SetTestTime(DateTimeOffset value) => browser.ExecuteScriptAsync(
        "window.__craftTestTime=" + value.ToUnixTimeMilliseconds() + ";window.__craftUseTestDate();");

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        ready.TrySetCanceled();
        browser.Dispose(); host.Children.Remove(browser);
        FrameChanged = null;
        ConsumeOutputFrame = null;
        if (Timeline != null && timelineChanged != null) Timeline.Changed -= timelineChanged;
    }

    const string Bridge = """
        (() => {
          const post = data => chrome.webview.postMessage(data);
          let fps = __INITIAL_FPS__;
          let deadline = -Infinity, pending = null, offered = 0, inFlight = false, timer;
          function sendLatest() {
            if (inFlight || pending === null || timer !== undefined) return;
            const now = performance.now();
            const interval = 1000 / fps;
            const wait = deadline - now;
            if (wait > 1) {
              timer = setTimeout(() => { timer = undefined; sendLatest(); }, Math.ceil(wait));
              return;
            }
            const {image, chronoMetrics} = pending;
            pending = null;
            inFlight = true;
            deadline = Math.max(now - interval / 2, deadline) + interval;
            post({event:'frame', image, offered, chronoMetrics});
            offered = 0;
          }
          const submitFrame = (image, metrics) => {
            if (typeof image !== 'string' || image.length > 12 * 1024 * 1024) return;
            pending = {image, chronoMetrics: __CHRONODANCE_SHARED__ ? metrics : undefined};
            offered = Math.min(offered + 1, 120);
            sendLatest();
          };
          chrome.webview.addEventListener('message', ({data}) => {
            if (!data?.pluginFrameAck) return;
            if (fps !== data.fps) { fps = data.fps; deadline = performance.now() + 1000 / fps; }
            inFlight = false;
            sendLatest();
          });
          const sockets = new Set();
          class CraftSocket extends EventTarget {
            static OPEN = 1;
            constructor(url) {
              super(); if (url !== 'ws://127.0.0.1:0') throw new Error('Unsupported Woodland socket');
              this.readyState=0;this.bufferedAmount=0;sockets.add(this);
              setTimeout(()=>{this.readyState=1;this.onopen?.(new Event('open'));},0);
            }
            send(raw) {
              const data=JSON.parse(raw);
              if(data.event==='registerPlugin') setTimeout(()=>this.receive(window.__craftAppear),0);
              else if(data.event==='getSettings') this.receive({...window.__craftAppear,event:'didReceiveSettings'});
              else if(data.event==='setSettings') {window.__craftAppear.payload.settings=data.payload;this.receive({...window.__craftAppear,event:'didReceiveSettings'});}
              else if(data.event==='setImage' && data.context==='woodland-instance') submitFrame(data.payload.image);
            }
            receive(data) { this.onmessage?.(new MessageEvent('message',{data:JSON.stringify(data)})); }
            close() {this.readyState=3;sockets.delete(this);}
          }
          window.WebSocket=CraftSocket;
          const api = { submitFrame };
          if (__CHRONODANCE_SHARED__) {
            api.readChronoDanceTimeline = (request, cursor) => post({event:'chronodance-timeline', request, cursor});
            api.onChronoDanceClockChanged = callback => chrome.webview.addEventListener('message', ({data}) => {
              if (data?.chronodanceClockChanged) callback();
            });
            api.onChronoDanceTimeline = callback => chrome.webview.addEventListener('message', ({data}) => {
              if (data?.chronodanceTimeline) callback(data.chronodanceTimeline);
            });
          }
          window.pixBuddy = Object.freeze(api);
          window.addEventListener('error',e=>post({event:'error',message:e.message}));
          window.addEventListener('unhandledrejection',e=>post({event:'error',message:String(e.reason)}));
          const NativeDate=Date;
          window.__craftUseTestDate=()=>{
            window.Date=class extends NativeDate {
              constructor(...args){super(...(args.length?args:[window.__craftTestTime]));}
              static now(){return window.__craftTestTime;}
            };
          };
        })();
        """;
}
