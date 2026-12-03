using TaskManagement.Identity.Domain;
using TaskManagement.Identity.Services;

namespace TaskManagement.Identity.Tests.Support;

/// <summary>
/// Deterministic token service so <see cref="UserService"/> tests assert on business
/// rules rather than on JWT encoding (covered separately in JwtTokenServiceTests).
/// </summary>
public sealed class StubTokenService : ITokenService
{
    public static readonly DateTimeOffset Expiry = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    public List<User> IssuedFor { get; } = [];

    public (string Token, DateTimeOffset ExpiresAt) CreateAccessToken(User user)
    {
        IssuedFor.Add(user);
        return ($"token-for-{user.Id}", Expiry);
    }
}
