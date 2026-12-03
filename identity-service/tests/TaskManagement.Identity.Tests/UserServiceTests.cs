using Microsoft.EntityFrameworkCore;
using Shouldly;
using TaskManagement.Identity.Contracts;
using TaskManagement.Identity.Services;
using TaskManagement.Identity.Tests.Support;
using TaskManagement.Identity.Common;

namespace TaskManagement.Identity.Tests;

public class UserServiceTests : IDisposable
{
    private readonly IdentityTestContext _context = new();
    private readonly StubTokenService _tokens = new();
    private readonly UserService _sut;

    public UserServiceTests()
    {
        _sut = new UserService(_context.Db, new PasswordHasher(), _tokens);
    }

    public void Dispose() => _context.Dispose();

    // ---------- Register ----------

    [Fact]
    public async Task RegisterAsync_creates_the_user_and_returns_a_token()
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("Ada@Example.com", "Ada Lovelace", "analytical-engine"));

        result.IsSuccess.ShouldBeTrue();
        result.Value!.AccessToken.ShouldNotBeNullOrWhiteSpace();
        result.Value.ExpiresAt.ShouldBe(StubTokenService.Expiry);
        result.Value.User.DisplayName.ShouldBe("Ada Lovelace");

        var stored = await _context.Db.Users.SingleAsync();
        stored.Email.ShouldBe("ada@example.com", "e-mail should be normalised to lower case");
        stored.PasswordHash.ShouldNotBe("analytical-engine", "password must never be stored in clear text");
    }

    [Fact]
    public async Task RegisterAsync_trims_the_display_name()
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("grace@example.com", "  Grace Hopper  ", "cobol-forever"));

        result.Value!.User.DisplayName.ShouldBe("Grace Hopper");
    }

    [Fact]
    public async Task RegisterAsync_rejects_a_duplicate_email_ignoring_case()
    {
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));

        var result = await _sut.RegisterAsync(new RegisterRequest("ADA@example.com", "Impostor", "another-password"));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Conflict);
        (await _context.Db.Users.CountAsync()).ShouldBe(1);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("not-an-email")]
    [InlineData("missing@host")]
    [InlineData("@example.com")]
    public async Task RegisterAsync_rejects_an_invalid_email(string email)
    {
        var result = await _sut.RegisterAsync(new RegisterRequest(email, "Someone", "long-enough-password"));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
    }

    [Fact]
    public async Task RegisterAsync_requires_a_display_name()
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "   ", "long-enough-password"));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
        result.Error!.ShouldContain("Display name");
    }

    [Theory]
    [InlineData("")]
    [InlineData("short")]
    [InlineData("1234567")]
    public async Task RegisterAsync_enforces_the_minimum_password_length(string password)
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", password));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
        result.Error!.ShouldContain(UserService.MinPasswordLength.ToString());
    }

    [Fact]
    public async Task RegisterAsync_accepts_a_password_at_exactly_the_minimum_length()
    {
        var password = new string('x', UserService.MinPasswordLength);

        var result = await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", password));

        result.IsSuccess.ShouldBeTrue();
    }

    // ---------- Login ----------

    [Fact]
    public async Task LoginAsync_succeeds_with_the_correct_credentials()
    {
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));

        var result = await _sut.LoginAsync(new LoginRequest("  ADA@example.com ", "analytical-engine"));

        result.IsSuccess.ShouldBeTrue();
        result.Value!.User.Email.ShouldBe("ada@example.com");
    }

    [Fact]
    public async Task LoginAsync_rejects_a_wrong_password()
    {
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));

        var result = await _sut.LoginAsync(new LoginRequest("ada@example.com", "difference-engine"));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Unauthorized);
    }

    [Fact]
    public async Task LoginAsync_gives_the_same_error_for_unknown_and_wrong_password()
    {
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));

        var wrongPassword = await _sut.LoginAsync(new LoginRequest("ada@example.com", "nope-not-it"));
        var unknownUser = await _sut.LoginAsync(new LoginRequest("nobody@example.com", "nope-not-it"));

        // Identical responses keep the endpoint from revealing which accounts exist.
        unknownUser.Kind.ShouldBe(wrongPassword.Kind);
        unknownUser.Error.ShouldBe(wrongPassword.Error);
    }

    [Fact]
    public async Task LoginAsync_does_not_issue_a_token_when_it_fails()
    {
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));
        _tokens.IssuedFor.Clear();

        await _sut.LoginAsync(new LoginRequest("ada@example.com", "wrong-password"));

        _tokens.IssuedFor.ShouldBeEmpty();
    }

    // ---------- Reads ----------

    [Fact]
    public async Task GetByIdAsync_returns_the_user()
    {
        var registered = await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "analytical-engine"));

        var result = await _sut.GetByIdAsync(registered.Value!.User.Id);

        result.IsSuccess.ShouldBeTrue();
        result.Value!.DisplayName.ShouldBe("Ada");
    }

    [Fact]
    public async Task GetByIdAsync_reports_not_found_for_an_unknown_id()
    {
        var result = await _sut.GetByIdAsync(Guid.NewGuid());

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.NotFound);
    }

    [Fact]
    public async Task ListAsync_orders_users_by_display_name()
    {
        await _sut.RegisterAsync(new RegisterRequest("grace@example.com", "Grace", "long-enough-password"));
        await _sut.RegisterAsync(new RegisterRequest("ada@example.com", "Ada", "long-enough-password"));
        await _sut.RegisterAsync(new RegisterRequest("alan@example.com", "Alan", "long-enough-password"));

        var users = await _sut.ListAsync();

        users.Select(u => u.DisplayName).ShouldBe(["Ada", "Alan", "Grace"]);
    }

    [Fact]
    public async Task ListAsync_returns_an_empty_list_when_there_are_no_users()
    {
        (await _sut.ListAsync()).ShouldBeEmpty();
    }
}
