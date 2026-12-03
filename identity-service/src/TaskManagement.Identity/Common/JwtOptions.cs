namespace TaskManagement.Identity.Common;

/// <summary>
/// Symmetric-key JWT settings. Every service binds the same "Jwt" configuration
/// section so tokens minted by the Identity service validate everywhere.
/// </summary>
/// <remarks>
/// Deliberately duplicated per service rather than shared through a library: each
/// service is its own repository and must build without reaching outside it. The
/// contract that matters is the configuration shape, not the C# type.
/// </remarks>
public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = "taskmanagement.identity";
    public string Audience { get; set; } = "taskmanagement.api";
    public string SigningKey { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; } = 120;
}
