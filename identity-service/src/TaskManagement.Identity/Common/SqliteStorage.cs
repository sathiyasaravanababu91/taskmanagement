using Microsoft.Data.Sqlite;

namespace TaskManagement.Identity.Common;

public static class SqliteStorage
{
    /// <summary>
    /// Creates the directory holding a SQLite database file if it is missing.
    /// SQLite will create the file itself but fails with "unable to open database file"
    /// when a parent directory does not exist (common with container volumes and CI paths).
    /// </summary>
    public static void EnsureDirectoryExists(string connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            return;
        }

        var dataSource = new SqliteConnectionStringBuilder(connectionString).DataSource;

        if (string.IsNullOrWhiteSpace(dataSource)
            || dataSource.Equals(":memory:", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var directory = Path.GetDirectoryName(Path.GetFullPath(dataSource));

        if (!string.IsNullOrEmpty(directory))
        {
            Directory.CreateDirectory(directory);
        }
    }
}
