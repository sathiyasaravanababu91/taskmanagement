using Microsoft.EntityFrameworkCore;
using TaskManagement.Identity.Data;
using TaskManagement.Identity.Endpoints;
using TaskManagement.Identity.Services;
using TaskManagement.Identity.Common;

var builder = WebApplication.CreateBuilder(args);

var identityConnectionString = builder.Configuration.GetConnectionString("IdentityDb")
                               ?? "Data Source=identity.db";

SqliteStorage.EnsureDirectoryExists(identityConnectionString);

builder.Services.AddDbContext<IdentityDbContext>(options => options.UseSqlite(identityConnectionString));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswordHasher, PasswordHasher>();
builder.Services.AddScoped<ITokenService, JwtTokenService>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ClaimsPrincipalAccessor>();

builder.Services.AddTaskManagementJwtAuth(builder.Configuration);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();

var app = builder.Build();

// SQLite file DB with a tiny schema — EnsureCreated keeps the sample runnable
// without a migrations step. Swap to db.Database.Migrate() for real deployments.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
    await db.Database.EnsureCreatedAsync();
}

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health").AllowAnonymous();
app.MapIdentityEndpoints();

app.Run();
