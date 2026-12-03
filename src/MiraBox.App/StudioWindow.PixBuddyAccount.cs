using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    readonly SemaphoreSlim pixBuddyAccountLock = new(1);
    string? pixBuddyAccountToken, pixBuddyRefreshToken;
    JsonElement? pixBuddyUser;
    long pixBuddyAccessUntil;
    long usageCheckedAt;
    long usageServerTime;
    long usageOfflineUntil;

    void AcceptUsage(JsonElement? profile)
    {
        pixBuddyUser = profile;
        usageCheckedAt = Environment.TickCount64;
        usageServerTime = profile is { } user && user.TryGetProperty("serverTime", out var now) ? now.GetInt64() : 0;
        usageOfflineUntil = profile is { } current && current.TryGetProperty("offlineUntil", out var until) ? until.GetInt64() : 0;
    }

    void RestoreOfflineUsage(JsonElement credential)
    {
        if (!credential.TryGetProperty("profile", out var profile) || profile.ValueKind != JsonValueKind.Object ||
            !credential.TryGetProperty("savedAt", out var savedAt)) return;
        var elapsed = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - savedAt.GetInt64();
        if (elapsed < 0 || elapsed >= 86_400_000) return;
        AcceptUsage(profile.Clone());
        usageServerTime += elapsed;
    }

    async Task RequirePixBuddyUsage(bool online = false, bool interactive = true)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        await pixBuddyAccountLock.WaitAsync(shutdown.Token);
        try
        {
            var elapsed = Environment.TickCount64 - usageCheckedAt;
            if (online || elapsed >= 60_000 || usageServerTime == 0)
            {
                try
                {
                    await RenewPixBuddySession(timeout.Token);
                    if (pixBuddyAccountToken is not null)
                    {
                        AcceptUsage(await AccountRequest("me", null, true, timeout.Token));
                        StoreCredential();
                    }
                }
                catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.Unauthorized)
                {
                    ClearPixBuddySession();
                }
                catch (Exception ex) when (!online && !shutdown.IsCancellationRequested &&
                    (ex is HttpRequestException { StatusCode: null } or OperationCanceledException))
                {
                    // Keep the last server-issued deadline during a temporary connection failure.
                }
            }
            if (pixBuddyUser is not null &&
                usageServerTime + (Environment.TickCount64 - usageCheckedAt) < usageOfflineUntil) return;
            if (interactive) Reply(new { usageRequired = true });
            throw new InvalidOperationException(pixBuddyUser is null ? "请登录 PixBuddy 开始试用。" : "使用期限已到期，请兑换后重试。");
        }
        finally { pixBuddyAccountLock.Release(); }
    }

    bool pixBuddyRemember, pixBuddyRestoreAttempted;
    string PixBuddyCredentialFile => Path.Combine(dataRoot, "pixbuddy-credential.dpapi");

    Uri PixBuddyAccountUri()
    {
        var service = OnlineResourceSource.ConfiguredCatalog();
        if (service is null || service.AbsolutePath != "/api/client/v1/pixbuddy/catalog")
            throw new InvalidOperationException("尚未配置 PixBuddy 认证后台，请继续使用本地功能。");
        return service;
    }

    byte[] CredentialEntropy() => Encoding.UTF8.GetBytes("PixBuddy V1.1|" + PixBuddyAccountUri().GetLeftPart(UriPartial.Authority));

    void StoreCredential()
    {
        if (!pixBuddyRemember || pixBuddyRefreshToken is null)
        {
            File.Delete(PixBuddyCredentialFile);
            return;
        }
        var payload = JsonSerializer.SerializeToUtf8Bytes(new {
            refreshToken = pixBuddyRefreshToken, profile = pixBuddyUser, savedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        });
        var encrypted = ProtectedData.Protect(payload, CredentialEntropy(), DataProtectionScope.CurrentUser);
        Directory.CreateDirectory(dataRoot);
        var temporary = PixBuddyCredentialFile + ".tmp";
        try
        {
            using (var file = new FileStream(temporary, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                file.Write(encrypted);
                file.Flush(true);
            }
            File.Move(temporary, PixBuddyCredentialFile, true);
        }
        finally { File.Delete(temporary); }
    }

    void ClearPixBuddySession()
    {
        pixBuddyAccountToken = pixBuddyRefreshToken = null;
        AcceptUsage(null);
        pixBuddyAccessUntil = 0;
        pixBuddyRemember = false;
        pixBuddyRestoreAttempted = true;
        File.Delete(PixBuddyCredentialFile);
    }

    async Task<JsonElement?> AccountRequest(string action, object? body, bool authenticated, CancellationToken token)
    {
        using var request = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post,
            new Uri(PixBuddyAccountUri(), "/api/client/v1/account/" + action));
        if (body is not null) request.Content = JsonContent.Create(body);
        if (authenticated) AuthorizePixBuddyRequest(request);
        using var response = await StudioCatalogClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
        if (response.StatusCode == HttpStatusCode.NoContent) return null;
        if (response.Content.Headers.ContentLength > 65536)
            throw new InvalidDataException("账号服务响应过大。");
        await using var stream = await response.Content.ReadAsStreamAsync(token);
        var buffer = new byte[65537];
        var count = await stream.ReadAtLeastAsync(buffer, buffer.Length, false, token);
        if (count >= buffer.Length) throw new InvalidDataException("账号服务响应过大。");
        if (response.Content.Headers.ContentType?.MediaType != "application/json")
        {
            response.EnsureSuccessStatusCode();
            throw new InvalidDataException("账号服务返回了无效响应。");
        }
        using var json = JsonDocument.Parse(buffer.AsMemory(0, count));
        if (!response.IsSuccessStatusCode)
        {
            var error = json.RootElement.TryGetProperty("error", out var message) ? message.GetString() : null;
            throw new HttpRequestException(error ?? "账号服务请求失败。", null, response.StatusCode);
        }
        return json.RootElement.Clone();
    }

    JsonElement? AcceptSession(JsonElement? response, bool remember)
    {
        var result = response ?? throw new InvalidDataException("账号服务没有返回会话。");
        pixBuddyAccountToken = result.GetProperty("token").GetString();
        pixBuddyRefreshToken = result.GetProperty("refreshToken").GetString();
        pixBuddyAccessUntil = result.GetProperty("expiresAt").GetInt64();
        AcceptUsage(result.GetProperty("user"));
        pixBuddyRemember = remember;
        pixBuddyRestoreAttempted = true;
        StoreCredential();
        return pixBuddyUser;
    }

    async Task RenewPixBuddySession(CancellationToken token)
    {
        if (pixBuddyAccountToken is not null && pixBuddyAccessUntil > DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 60_000) return;
        if (!pixBuddyRestoreAttempted)
        {
            pixBuddyRestoreAttempted = true;
            if (File.Exists(PixBuddyCredentialFile))
            {
                try
                {
                    var encrypted = await File.ReadAllBytesAsync(PixBuddyCredentialFile, token);
                    var data = Encoding.UTF8.GetString(ProtectedData.Unprotect(encrypted, CredentialEntropy(), DataProtectionScope.CurrentUser));
                    pixBuddyRemember = true;
                    if (data.StartsWith('{'))
                    {
                        using var credential = JsonDocument.Parse(data);
                        pixBuddyRefreshToken = credential.RootElement.GetProperty("refreshToken").GetString();
                        RestoreOfflineUsage(credential.RootElement);
                    }
                    else pixBuddyRefreshToken = data;
                }
                catch (Exception ex) when (ex is FormatException or CryptographicException or IOException)
                {
                    ClearPixBuddySession();
                }
            }
        }
        if (pixBuddyRefreshToken is not { } refreshToken) return;
        try { AcceptSession(await AccountRequest("refresh", new { refreshToken }, false, token), pixBuddyRemember); }
        catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.Unauthorized) { ClearPixBuddySession(); }
    }

    async Task<string> RequirePixBuddySession()
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        await pixBuddyAccountLock.WaitAsync(timeout.Token);
        try
        {
            var wasSignedIn = pixBuddyUser is not null;
            await RenewPixBuddySession(timeout.Token);
            if (wasSignedIn && pixBuddyAccountToken is null) Reply(new { accountExpired = true });
            return pixBuddyAccountToken ?? throw new InvalidOperationException("请先登录 PixBuddy。");
        }
        finally { pixBuddyAccountLock.Release(); }
    }

    async Task<object?> PixBuddyAccountCommand(string command, JsonElement message)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));
        var token = timeout.Token;
        await pixBuddyAccountLock.WaitAsync(token);
        try
        {
            if (command == "pixbuddy-status")
            {
                if (OnlineResourceSource.ConfiguredCatalog() is null) return null;
                try { await RenewPixBuddySession(token); }
                catch (Exception ex) when (pixBuddyUser is not null && !shutdown.IsCancellationRequested &&
                    (ex is HttpRequestException { StatusCode: null } or OperationCanceledException)) { }
                return pixBuddyUser;
            }
            if (command == "pixbuddy-config") return await AccountRequest("config", null, false, token);
            if (command == "pixbuddy-logout")
            {
                var refreshToken = pixBuddyRefreshToken;
                try { await AccountRequest("logout", new { refreshToken }, true, token); }
                finally { ClearPixBuddySession(); }
                return true;
            }
            var payload = message.GetProperty("payload");
            var action = command switch
            {
                "pixbuddy-login" => "login", "pixbuddy-register" => "register",
                "pixbuddy-send-code" => "verification/send", "pixbuddy-verify-code" => "verification/verify",
                "pixbuddy-reset" => "password/reset", "pixbuddy-bind" => "bind",
                "pixbuddy-change-password" => "password/change", "pixbuddy-devices" => "devices",
                "pixbuddy-revoke" => "devices/revoke", "pixbuddy-redeem" => "redeem",
                _ => throw new InvalidOperationException("未知账号操作。"),
            };
            var isBinding = payload.TryGetProperty("purpose", out var purpose) && purpose.GetString() == "bind";
            var authenticated = isBinding || action is "bind" or "password/change" or "devices" or "devices/revoke" or "redeem";
            if (authenticated)
            {
                await RenewPixBuddySession(token);
                if (pixBuddyAccountToken is null) throw new InvalidOperationException("请先登录 PixBuddy。");
            }
            var remember = payload.TryGetProperty("remember", out var preference) && preference.ValueKind == JsonValueKind.True;
            var body = JsonSerializer.Deserialize<Dictionary<string, object?>>(payload)!;
            body.Remove("remember");
            if (action is "login" or "register") body["device"] = Environment.MachineName;
            var result = await AccountRequest(action, action == "devices" ? null : body, authenticated, token);
            if (action is "login" or "register") return AcceptSession(result, remember);
            if (action is "bind" or "redeem")
            {
                AcceptUsage(action == "redeem" ? result?.GetProperty("user") : result);
                StoreCredential();
            }
            if (action == "password/change") ClearPixBuddySession();
            return result;
        }
        catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.Unauthorized && command is not "pixbuddy-login")
        {
            ClearPixBuddySession();
            Reply(new { accountExpired = true });
            throw;
        }
        finally { pixBuddyAccountLock.Release(); }
    }

    void AuthorizePixBuddyRequest(HttpRequestMessage request)
    {
        if (pixBuddyAccountToken is { } token &&
            request.RequestUri?.GetLeftPart(UriPartial.Authority) == PixBuddyAccountUri().GetLeftPart(UriPartial.Authority))
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }
}
