using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using TaskManagement.Tasks.Data;
using TaskManagement.Tasks.Integration;

namespace TaskManagement.Tasks.Tests.Support;

/// <summary>
/// Boots the real Tasks service in-process with a throwaway SQLite database and a
/// fake Identity client, and can mint tokens accepted by its bearer configuration.
/// </summary>
public sealed class TasksApiFactory : WebApplicationFactory<Program>
{
    private const string Issuer = "taskmanagement.identity";
    private const string Audience = "taskmanagement.api";
    private const string SigningKey = "integration-test-signing-key-at-least-32-bytes";

    private readonly SqliteConnection _connection = new("Data Source=:memory:");

    public FakeIdentityClient Identity { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        _connection.Open();
        builder.UseEnvironment(Environments.Production);

        builder.UseSetting("Jwt:Issuer", Issuer);
        builder.UseSetting("Jwt:Audience", Audience);
        builder.UseSetting("Jwt:SigningKey", SigningKey);
        builder.UseSetting("Services:Identity:BaseUrl", "http://identity.invalid");

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<TasksDbContext>>();
            services.RemoveAll<TasksDbContext>();
            services.AddDbContext<TasksDbContext>(options => options.UseSqlite(_connection));

            // Replace the HTTP-backed client so tests never leave the process.
            services.RemoveAll<IIdentityClient>();
            services.AddSingleton<IIdentityClient>(Identity);
        });
    }

    /// <summary>Creates a client whose requests are authenticated as <paramref name="userId"/>.</summary>
    public HttpClient CreateClientFor(Guid userId)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CreateToken(userId));
        return client;
    }

    private static string CreateToken(Guid userId)
    {
        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SigningKey)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: Issuer,
            audience: Audience,
            claims: [new Claim("sub", userId.ToString()), new Claim(ClaimTypes.NameIdentifier, userId.ToString())],
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddMinutes(30),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);

        if (disposing)
        {
            _connection.Dispose();
        }
    }
}
