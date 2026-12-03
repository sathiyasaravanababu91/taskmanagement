using Microsoft.EntityFrameworkCore;
using TaskManagement.Tasks.Common;
using TaskManagement.Tasks.Domain;

namespace TaskManagement.Tasks.Data;

public class TasksDbContext(DbContextOptions<TasksDbContext> options) : DbContext(options)
{
    public DbSet<TaskItem> Tasks => Set<TaskItem>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<TaskItem>(entity =>
        {
            entity.HasKey(t => t.Id);
            entity.Property(t => t.Title).IsRequired().HasMaxLength(200);
            entity.Property(t => t.Description).HasMaxLength(4000);
            // Stored as the underlying int so ORDER BY reflects enum rank
            // (Low < Medium < High) rather than alphabetical order.
            entity.Property(t => t.Status).HasConversion<int>();
            entity.Property(t => t.Priority).HasConversion<int>();
            // SQLite cannot sort or compare its native DateTimeOffset form.
            entity.Property(t => t.CreatedAt).HasConversion<UtcTicksConverter>();
            entity.Property(t => t.UpdatedAt).HasConversion<UtcTicksConverter>();
            entity.Property(t => t.CompletedAt).HasConversion<NullableUtcTicksConverter>();

            entity.HasIndex(t => t.OwnerId);
            entity.HasIndex(t => new { t.OwnerId, t.Status });
        });
    }
}
