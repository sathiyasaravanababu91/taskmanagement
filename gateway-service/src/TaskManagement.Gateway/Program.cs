var builder = WebApplication.CreateBuilder(args);

// YARP reads its routes/clusters from the "ReverseProxy" configuration section.
builder.Services
    .AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

var corsOrigins = builder.Configuration
                      .GetSection("Cors:AllowedOrigins")
                      .Get<string[]>()
                  ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy
        .WithOrigins(corsOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()));

builder.Services.AddHealthChecks();

var app = builder.Build();

app.UseCors();

app.MapHealthChecks("/health");

// Single public entry point: /api/auth/* and /api/users/* -> Identity, /api/tasks/* -> Tasks.
app.MapReverseProxy();

app.Run();
