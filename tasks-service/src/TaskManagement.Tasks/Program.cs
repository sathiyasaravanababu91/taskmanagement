using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Tasks.Common;
using TaskManagement.Tasks.Data;
using TaskManagement.Tasks.Endpoints;
using TaskManagement.Tasks.Integration;
using TaskManagement.Tasks.Services;

var builder = WebApplication.CreateBuilder(args);

var tasksConnectionString = builder.Configuration.GetConnectionString("TasksDb")
                            ?? "Data Source=tasks.db";

SqliteStorage.EnsureDirectoryExists(tasksConnectionString);

builder.Services.AddDbContext<TasksDbContext>(options => options.UseSqlite(tasksConnectionString));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<ITaskService, TaskService>();
builder.Services.AddHttpContextAccessor();

// Service-to-service call used to validate and label assignees.
builder.Services.AddHttpClient<IIdentityClient, IdentityClient>(client =>
{
    var baseUrl = builder.Configuration["Services:Identity:BaseUrl"]
                  ?? throw new InvalidOperationException("Services:Identity:BaseUrl is not configured.");

    client.BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/");
    client.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services.AddTaskManagementJwtAuth(builder.Configuration);

// Serialise enums as names so the React client works with "Todo"/"High" etc.
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<TasksDbContext>();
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
app.MapTaskEndpoints();

app.Run();
