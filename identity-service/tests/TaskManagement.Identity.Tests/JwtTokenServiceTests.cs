using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Shouldly;
using TaskManagement.Identity.Domain;
using TaskManagement.Identity.Services;
using TaskManagement.Identity.Common;

namespace TaskManagement.Identity.Tests;

public class JwtTokenServiceTests
{
    private static readonly JwtOptions Options = new()
    {
        Issuer = "taskmanagement.identity",
        Audience = "taskmanagement.api",
        SigningKey = "unit-test-signing-key-at-least-32-bytes-long",
        AccessTokenMinutes = 60
    };

    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 3, 1, 9, 0, 0, TimeSpan.Zero));
    private readonly JwtTokenService _sut;

    private readonly User _user = new()
    {
        Id = Guid.Parse("11111111-2222-3333-4444-555555555555"),
        Email = "ada@example.com",
        DisplayName = "Ada Lovelace"
    };

    public JwtTokenServiceTests()
    {
        _sut = new JwtTokenService(new OptionsWrapper<JwtOptions>(Options), _time);
    }

    [Fact]
    public void CreateAccessToken_sets_the_expiry_from_configuration()
    {
        var (_, expiresAt) = _sut.CreateAccessToken(_user);

        expiresAt.ShouldBe(_time.GetUtcNow().AddMinutes(Options.AccessTokenMinutes));
    }

    [Fact]
    public void CreateAccessToken_embeds_the_user_id_subject_and_profile_claims()
    {
        var (token, _) = _sut.CreateAccessToken(_user);

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);

        jwt.Claims.Single(c => c.Type == "sub").Value.ShouldBe(_user.Id.ToString());
        jwt.Claims.Single(c => c.Type == "email").Value.ShouldBe("ada@example.com");
        jwt.Claims.Single(c => c.Type == "name").Value.ShouldBe("Ada Lovelace");
        jwt.Issuer.ShouldBe(Options.Issuer);
        jwt.Audiences.ShouldContain(Options.Audience);
    }

    [Fact]
    public void CreateAccessToken_produces_a_token_that_validates_against_the_shared_key()
    {
        var (token, _) = _sut.CreateAccessToken(_user);

        var principal = new JwtSecurityTokenHandler().ValidateToken(token, new TokenValidationParameters
        {
            ValidIssuer = Options.Issuer,
            ValidAudience = Options.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Options.SigningKey)),
            // The fake clock is in the future relative to the real one, so pin lifetime checks off.
            ValidateLifetime = false
        }, out _);

        // Mirrors how the Tasks service reads the caller's id.
        principal.GetUserId().ShouldBe(_user.Id);
        principal.FindFirstValue(ClaimTypes.NameIdentifier).ShouldBe(_user.Id.ToString());
    }

    [Fact]
    public void CreateAccessToken_is_rejected_when_signed_with_a_different_key()
    {
        var (token, _) = _sut.CreateAccessToken(_user);

        var handler = new JwtSecurityTokenHandler();

        Should.Throw<SecurityTokenSignatureKeyNotFoundException>(() => handler.ValidateToken(token,
            new TokenValidationParameters
            {
                ValidIssuer = Options.Issuer,
                ValidAudience = Options.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(
                    Encoding.UTF8.GetBytes("a-completely-different-signing-key-32b")),
                ValidateLifetime = false
            }, out _));
    }

    private sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
