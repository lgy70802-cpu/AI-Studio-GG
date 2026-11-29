using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace MiraBox.App;

public sealed partial class StudioWindow
{
    string? pixBuddyAccountToken;

    async Task<object?> PixBuddyAccountCommand(string command, JsonElement message)
    {
        var catalog = OnlineResourceSource.ConfiguredCatalog();
        if (catalog is null) return null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        var action = command == "pixbuddy-login" ? "login" : "logout";
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(catalog, "/api/client/v1/account/" + action));
        if (action == "logout")
        {
            AuthorizePixBuddyRequest(request);
            pixBuddyAccountToken = null;
            using var response = await StudioCatalogClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (!response.IsSuccessStatusCode) throw new InvalidOperationException("已退出本机账号，服务端未确认注销。");
            return true;
        }

        request.Content = JsonContent.Create(new { email = message.GetProperty("email").GetString(),
            password = message.GetProperty("password").GetString() });
        var result = await ReadTemplateResponse(request, timeout.Token);
        pixBuddyAccountToken = result.GetProperty("token").GetString();
        return result.GetProperty("user");
    }

    void AuthorizePixBuddyRequest(HttpRequestMessage request)
    {
        if (pixBuddyAccountToken is { } token) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }
}
