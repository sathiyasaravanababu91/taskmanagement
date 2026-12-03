using System.Net.Mail;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Identity.Contracts;
using TaskManagement.Identity.Data;
using TaskManagement.Identity.Domain;
using TaskManagement.Identity.Common;

namespace TaskManagement.Identity.Services;

public interface IUserService
{
    Task<Result<AuthResponse>> RegisterAsync(RegisterRequest request, CancellationToken ct = default);
    Task<Result<AuthResponse>> LoginAsync(LoginRequest request, CancellationToken ct = default);
    Task<Result<UserDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken ct = default);
}

public sealed class UserService(
    IdentityDbContext db,
    IPasswordHasher passwordHasher,
    ITokenService tokenService) : IUserService
{
    public const int MinPasswordLength = 8;

    public async Task<Result<AuthResponse>> RegisterAsync(
        RegisterRequest request,
        CancellationToken ct = default)
    {
        var email = Normalise(request.Email);
        var displayName = request.DisplayName?.Trim() ?? string.Empty;

        if (!IsValidEmail(email))
        {
            return Result<AuthResponse>.Validation("A valid e-mail address is required.");
        }

        if (displayName.Length == 0)
        {
            return Result<AuthResponse>.Validation("Display name is required.");
        }

        if ((request.Password ?? string.Empty).Length < MinPasswordLength)
        {
            return Result<AuthResponse>.Validation(
                $"Password must be at least {MinPasswordLength} characters.");
        }

        if (await db.Users.AnyAsync(u => u.Email == email, ct))
        {
            return Result<AuthResponse>.Conflict("An account with that e-mail already exists.");
        }

        var user = new User
        {
            Email = email,
            DisplayName = displayName,
            PasswordHash = passwordHasher.Hash(request.Password!)
        };

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        return Result<AuthResponse>.Success(BuildAuthResponse(user));
    }

    public async Task<Result<AuthResponse>> LoginAsync(
        LoginRequest request,
        CancellationToken ct = default)
    {
        var email = Normalise(request.Email);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

        // Same message for "no such user" and "wrong password" so the endpoint
        // does not leak which e-mail addresses are registered.
        if (user is null || !passwordHasher.Verify(request.Password ?? string.Empty, user.PasswordHash))
        {
            return Result<AuthResponse>.Unauthorized("Incorrect e-mail or password.");
        }

        return Result<AuthResponse>.Success(BuildAuthResponse(user));
    }

    public async Task<Result<UserDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);

        return user is null
            ? Result<UserDto>.NotFound("User not found.")
            : Result<UserDto>.Success(ToDto(user));
    }

    public async Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken ct = default)
    {
        var users = await db.Users
            .AsNoTracking()
            .OrderBy(u => u.DisplayName)
            .ToListAsync(ct);

        return users.Select(ToDto).ToList();
    }

    private AuthResponse BuildAuthResponse(User user)
    {
        var (token, expiresAt) = tokenService.CreateAccessToken(user);
        return new AuthResponse(token, expiresAt, ToDto(user));
    }

    private static UserDto ToDto(User user) => new(user.Id, user.Email, user.DisplayName);

    private static string Normalise(string? email) => (email ?? string.Empty).Trim().ToLowerInvariant();

    private static bool IsValidEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email) || email.Length > 256)
        {
            return false;
        }

        return MailAddress.TryCreate(email, out var parsed)
               && parsed.Address == email
               && parsed.Host.Contains('.');
    }
}
