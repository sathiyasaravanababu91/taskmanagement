using TaskManagement.Tasks.Integration;

namespace TaskManagement.Tasks.Tests.Support;

/// <summary>
/// Stand-in for the Identity service. Lets tests register known users or simulate
/// the service being unreachable, with no HTTP involved.
/// </summary>
public sealed class FakeIdentityClient : IIdentityClient
{
    private readonly Dictionary<Guid, IdentityUser> _users = [];

    /// <summary>When true, every call behaves as if the Identity service is down.</summary>
    public bool IsUnavailable { get; set; }

    public int GetUserCallCount { get; private set; }

    public IdentityUser AddUser(string displayName, Guid? id = null)
    {
        var user = new IdentityUser(id ?? Guid.NewGuid(), $"{displayName.ToLowerInvariant()}@example.com", displayName);
        _users[user.Id] = user;
        return user;
    }

    public Task<IdentityUser?> GetUserAsync(Guid id, CancellationToken ct = default)
    {
        GetUserCallCount++;

        if (IsUnavailable)
        {
            throw new IdentityUnavailableException("Simulated outage.");
        }

        return Task.FromResult(_users.GetValueOrDefault(id));
    }

    public Task<IReadOnlyDictionary<Guid, IdentityUser>> GetUsersAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken ct = default)
    {
        // Mirrors the real client: name resolution degrades silently during an outage.
        IReadOnlyDictionary<Guid, IdentityUser> result = IsUnavailable
            ? new Dictionary<Guid, IdentityUser>()
            : ids.Where(_users.ContainsKey).ToDictionary(id => id, id => _users[id]);

        return Task.FromResult(result);
    }
}
