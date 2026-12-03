using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Tasks.Data;

namespace TaskManagement.Tasks.Tests.Support;

/// <summary>
/// Private SQLite in-memory database per test. The real provider is used so that
/// LINQ translation (EF.Functions.Like, DateOnly comparisons, ORDER BY) is exercised.
/// </summary>
public sealed class TasksTestContext : IDisposable
{
    private readonly SqliteConnection _connection;

    public TasksTestContext()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();

        Db = CreateDbContext();
        Db.Database.EnsureCreated();
    }

    public TasksDbContext Db { get; }

    public TasksDbContext CreateDbContext() =>
        new(new DbContextOptionsBuilder<TasksDbContext>()
            .UseSqlite(_connection)
            .EnableSensitiveDataLogging()
            .Options);

    public void Dispose()
    {
        Db.Dispose();
        _connection.Dispose();
    }
}
