using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace TaskManagement.Tasks.Integration;

public record IdentityUser(Guid Id, string Email, string DisplayName);

public interface IIdentityClient
{
    /// <summary>
    /// Resolves a user from the Identity service. Returns <c>null</c> when the user
    /// does not exist, and throws <see cref="IdentityUnavailableException"/> when the
    /// Identity service cannot be reached.
    /// </summary>
    Task<IdentityUser?> GetUserAsync(Guid id, CancellationToken ct = default);

    /// <summary>Resolves several users at once, skipping any that cannot be found.</summary>
    Task<IReadOnlyDictionary<Guid, IdentityUser>> GetUsersAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken ct = default);
}

public sealed class IdentityUnavailableException(string message, Exception? inner = null)
    : Exception(message, inner);

/// <summary>
/// Typed HTTP client over the Identity service. Forwards the caller's bearer token so
/// Identity applies the same authorization rules it would for a direct call.
/// </summary>
public sealed class IdentityClient(
    HttpClient httpClient,
    IHttpContextAccessor httpContextAccessor,
    ILogger<IdentityClient> logger) : IIdentityClient
{
    public async Task<IdentityUser?> GetUserAsync(Guid id, CancellationToken ct = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"users/{id}");
        Authorize(request);

        try
        {
            using var response = await httpClient.SendAsync(request, ct);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return null;
            }

            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<IdentityUser>(ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Identity service unreachable while resolving user {UserId}.", id);
            throw new IdentityUnavailableException("The Identity service is unavailable.", ex);
        }
    }

    public async Task<IReadOnlyDictionary<Guid, IdentityUser>> GetUsersAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken ct = default)
    {
        if (ids.Count == 0)
        {
            return new Dictionary<Guid, IdentityUser>();
        }

        using var request = new HttpRequestMessage(HttpMethod.Get, "users");
        Authorize(request);

        try
        {
            using var response = await httpClient.SendAsync(request, ct);
            response.EnsureSuccessStatusCode();

            var users = await response.Content.ReadFromJsonAsync<List<IdentityUser>>(ct) ?? [];
            var wanted = ids.ToHashSet();

            return users.Where(u => wanted.Contains(u.Id)).ToDictionary(u => u.Id);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            // Names are presentational: degrade to ids rather than failing the list request.
            logger.LogWarning(ex, "Identity service unreachable while resolving {Count} assignees.", ids.Count);
            return new Dictionary<Guid, IdentityUser>();
        }
    }

    private void Authorize(HttpRequestMessage request)
    {
        var header = httpContextAccessor.HttpContext?.Request.Headers.Authorization.ToString();

        if (!string.IsNullOrWhiteSpace(header)
            && AuthenticationHeaderValue.TryParse(header, out var parsed))
        {
            request.Headers.Authorization = parsed;
        }
    }
}
