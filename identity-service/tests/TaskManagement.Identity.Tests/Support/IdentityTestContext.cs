using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Identity.Data;

namespace TaskManagement.Identity.Tests.Support;

/// <summary>
/// Gives each test a private SQLite in-memory database. Using the real provider
/// (rather than the InMemory one) keeps unique indexes and SQL translation honest.
/// </summary>
public sealed class IdentityTestContext : IDisposable
{
    private readonly SqliteConnection _connection;

    public IdentityTestContext()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();

        Db = CreateDbContext();
        Db.Database.EnsureCreated();
    }

    public IdentityDbContext Db { get; }

    public IdentityDbContext CreateDbContext() =>
        new(new DbContextOptionsBuilder<IdentityDbContext>()
            .UseSqlite(_connection)
            .EnableSensitiveDataLogging()
            .Options);

    public void Dispose()
    {
        Db.Dispose();
        _connection.Dispose();
    }
}
