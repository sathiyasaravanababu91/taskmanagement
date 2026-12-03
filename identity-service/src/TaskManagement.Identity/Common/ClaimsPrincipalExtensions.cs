using System.Security.Claims;

namespace TaskManagement.Identity.Common;

public static class ClaimsPrincipalExtensions
{
    /// <summary>Reads the authenticated user's id from the "sub" / NameIdentifier claim.</summary>
    public static Guid? GetUserId(this ClaimsPrincipal principal)
    {
        var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier)
                  ?? principal.FindFirstValue("sub");

        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static Guid GetRequiredUserId(this ClaimsPrincipal principal) =>
        principal.GetUserId() ?? throw new InvalidOperationException("Principal has no user id claim.");
}
