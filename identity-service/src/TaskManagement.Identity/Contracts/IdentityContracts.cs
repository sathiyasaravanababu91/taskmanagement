namespace TaskManagement.Identity.Contracts;

public record RegisterRequest(string Email, string DisplayName, string Password);

public record LoginRequest(string Email, string Password);

public record UserDto(Guid Id, string Email, string DisplayName);

public record AuthResponse(string AccessToken, DateTimeOffset ExpiresAt, UserDto User);
