using Microsoft.EntityFrameworkCore;
using TaskManagement.Identity.Domain;
using TaskManagement.Identity.Common;

namespace TaskManagement.Identity.Data;

public class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.HasKey(u => u.Id);
            entity.Property(u => u.Email).IsRequired().HasMaxLength(256);
            entity.Property(u => u.DisplayName).IsRequired().HasMaxLength(128);
            entity.Property(u => u.PasswordHash).IsRequired();
            entity.Property(u => u.CreatedAt).HasConversion<UtcTicksConverter>();
            entity.HasIndex(u => u.Email).IsUnique();
        });
    }
}
