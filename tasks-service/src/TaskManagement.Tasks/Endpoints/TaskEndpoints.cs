using TaskManagement.Tasks.Common;
using TaskManagement.Tasks.Contracts;
using TaskManagement.Tasks.Services;
using TaskPriority = TaskManagement.Tasks.Domain.TaskPriority;
using TaskStatus = TaskManagement.Tasks.Domain.TaskStatus;

namespace TaskManagement.Tasks.Endpoints;

public static class TaskEndpoints
{
    public static void MapTaskEndpoints(this IEndpointRouteBuilder app)
    {
        var tasks = app.MapGroup("/tasks")
            .WithTags("Tasks")
            .RequireAuthorization();

        tasks.MapGet("/", async (
                HttpContext http,
                ITaskService service,
                TaskStatus? status,
                TaskPriority? priority,
                string? search,
                CancellationToken ct) =>
            {
                var ownerId = http.User.GetRequiredUserId();
                var result = await service.ListAsync(ownerId, new TaskQuery(status, priority, search), ct);
                return Results.Ok(result);
            })
            .WithName("ListTasks")
            .Produces<IReadOnlyList<TaskDto>>();

        tasks.MapGet("/summary", async (
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
                Results.Ok(await service.GetSummaryAsync(http.User.GetRequiredUserId(), ct)))
            .WithName("TaskSummary")
            .Produces<TaskSummary>();

        tasks.MapGet("/{id:guid}", async (
                Guid id,
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
            {
                var result = await service.GetAsync(http.User.GetRequiredUserId(), id, ct);
                return result.Match(Results.Ok);
            })
            .WithName("GetTask")
            .Produces<TaskDto>()
            .ProducesProblem(StatusCodes.Status404NotFound);

        tasks.MapPost("/", async (
                CreateTaskRequest request,
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
            {
                var result = await service.CreateAsync(http.User.GetRequiredUserId(), request, ct);
                return result.Match(value => Results.Created($"/tasks/{value.Id}", value));
            })
            .WithName("CreateTask")
            .Produces<TaskDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest);

        tasks.MapPut("/{id:guid}", async (
                Guid id,
                UpdateTaskRequest request,
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
            {
                var result = await service.UpdateAsync(http.User.GetRequiredUserId(), id, request, ct);
                return result.Match(Results.Ok);
            })
            .WithName("UpdateTask")
            .Produces<TaskDto>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        tasks.MapPatch("/{id:guid}/status", async (
                Guid id,
                UpdateTaskStatusRequest request,
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
            {
                var result = await service.ChangeStatusAsync(
                    http.User.GetRequiredUserId(), id, request.Status, ct);
                return result.Match(Results.Ok);
            })
            .WithName("ChangeTaskStatus")
            .Produces<TaskDto>()
            .ProducesProblem(StatusCodes.Status404NotFound);

        tasks.MapDelete("/{id:guid}", async (
                Guid id,
                HttpContext http,
                ITaskService service,
                CancellationToken ct) =>
            {
                var result = await service.DeleteAsync(http.User.GetRequiredUserId(), id, ct);
                return result.IsSuccess ? Results.NoContent() : result.ToProblem();
            })
            .WithName("DeleteTask")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }
}
