using TaskManagement.Identity.Contracts;
using TaskManagement.Identity.Services;
using TaskManagement.Identity.Common;

namespace TaskManagement.Identity.Endpoints;

public static class IdentityEndpoints
{
    public static void MapIdentityEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/auth").WithTags("Auth");

        auth.MapPost("/register", async (
                RegisterRequest request,
                IUserService users,
                CancellationToken ct) =>
            {
                var result = await users.RegisterAsync(request, ct);
                return result.Match(value => Results.Created($"/users/{value.User.Id}", value));
            })
            .WithName("Register")
            .Produces<AuthResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);

        auth.MapPost("/login", async (
                LoginRequest request,
                IUserService users,
                CancellationToken ct) =>
            {
                var result = await users.LoginAsync(request, ct);
                return result.Match(Results.Ok);
            })
            .WithName("Login")
            .Produces<AuthResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        auth.MapGet("/me", async (
                ClaimsPrincipalAccessor accessor,
                IUserService users,
                CancellationToken ct) =>
            {
                var result = await users.GetByIdAsync(accessor.UserId, ct);
                return result.Match(Results.Ok);
            })
            .RequireAuthorization()
            .WithName("CurrentUser")
            .Produces<UserDto>()
            .ProducesProblem(StatusCodes.Status404NotFound);

        var userGroup = app.MapGroup("/users").WithTags("Users").RequireAuthorization();

        // Used by the web app's assignee picker and by the Tasks service to
        // validate that an assignee exists.
        userGroup.MapGet("/", async (IUserService users, CancellationToken ct) =>
                Results.Ok(await users.ListAsync(ct)))
            .WithName("ListUsers")
            .Produces<IReadOnlyList<UserDto>>();

        userGroup.MapGet("/{id:guid}", async (Guid id, IUserService users, CancellationToken ct) =>
            {
                var result = await users.GetByIdAsync(id, ct);
                return result.Match(Results.Ok);
            })
            .WithName("GetUser")
            .Produces<UserDto>()
            .ProducesProblem(StatusCodes.Status404NotFound);
    }
}

/// <summary>
/// Small request-scoped helper so endpoints can take the caller's id as a
/// parameter instead of digging through <c>HttpContext</c>.
/// </summary>
public sealed class ClaimsPrincipalAccessor(IHttpContextAccessor accessor)
{
    public Guid UserId =>
        accessor.HttpContext?.User.GetUserId()
        ?? throw new InvalidOperationException("No authenticated user on the current request.");
}
