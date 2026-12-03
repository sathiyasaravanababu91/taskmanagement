using Microsoft.EntityFrameworkCore;
using TaskManagement.Tasks.Common;
using TaskManagement.Tasks.Contracts;
using TaskManagement.Tasks.Data;
using TaskManagement.Tasks.Domain;
using TaskManagement.Tasks.Integration;
using TaskPriority = TaskManagement.Tasks.Domain.TaskPriority;
using TaskStatus = TaskManagement.Tasks.Domain.TaskStatus;

namespace TaskManagement.Tasks.Services;

public interface ITaskService
{
    Task<IReadOnlyList<TaskDto>> ListAsync(Guid ownerId, TaskQuery query, CancellationToken ct = default);
    Task<Result<TaskDto>> GetAsync(Guid ownerId, Guid taskId, CancellationToken ct = default);
    Task<Result<TaskDto>> CreateAsync(Guid ownerId, CreateTaskRequest request, CancellationToken ct = default);
    Task<Result<TaskDto>> UpdateAsync(Guid ownerId, Guid taskId, UpdateTaskRequest request, CancellationToken ct = default);
    Task<Result<TaskDto>> ChangeStatusAsync(Guid ownerId, Guid taskId, TaskStatus status, CancellationToken ct = default);
    Task<Result<bool>> DeleteAsync(Guid ownerId, Guid taskId, CancellationToken ct = default);
    Task<TaskSummary> GetSummaryAsync(Guid ownerId, CancellationToken ct = default);
}

public sealed class TaskService(
    TasksDbContext db,
    IIdentityClient identityClient,
    TimeProvider timeProvider) : ITaskService
{
    public const int MaxTitleLength = 200;

    public async Task<IReadOnlyList<TaskDto>> ListAsync(
        Guid ownerId,
        TaskQuery query,
        CancellationToken ct = default)
    {
        var tasks = await BuildListQuery(ownerId, query).ToListAsync(ct);
        var names = await ResolveAssigneeNamesAsync(tasks, ct);

        return tasks.Select(t => ToDto(t, names)).ToList();
    }

    public async Task<Result<TaskDto>> GetAsync(Guid ownerId, Guid taskId, CancellationToken ct = default)
    {
        var task = await db.Tasks.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == taskId && t.OwnerId == ownerId, ct);

        if (task is null)
        {
            return Result<TaskDto>.NotFound("Task not found.");
        }

        var names = await ResolveAssigneeNamesAsync([task], ct);
        return Result<TaskDto>.Success(ToDto(task, names));
    }

    public async Task<Result<TaskDto>> CreateAsync(
        Guid ownerId,
        CreateTaskRequest request,
        CancellationToken ct = default)
    {
        var title = (request.Title ?? string.Empty).Trim();

        if (title.Length == 0)
        {
            return Result<TaskDto>.Validation("Title is required.");
        }

        if (title.Length > MaxTitleLength)
        {
            return Result<TaskDto>.Validation($"Title must be {MaxTitleLength} characters or fewer.");
        }

        var priority = request.Priority ?? TaskPriority.Medium;
        if (!Enum.IsDefined(priority))
        {
            return Result<TaskDto>.Validation("Priority is not a recognised value.");
        }

        var assigneeCheck = await ValidateAssigneeAsync(request.AssigneeId, ct);
        if (!assigneeCheck.IsSuccess)
        {
            return Result<TaskDto>.Failure(assigneeCheck.Kind, assigneeCheck.Error!);
        }

        var now = timeProvider.GetUtcNow();
        var task = new TaskItem
        {
            Title = title,
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            Status = TaskStatus.Todo,
            Priority = priority,
            DueDate = request.DueDate,
            OwnerId = ownerId,
            AssigneeId = NormaliseAssignee(request.AssigneeId),
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Tasks.Add(task);
        await db.SaveChangesAsync(ct);

        var names = await ResolveAssigneeNamesAsync([task], ct);
        return Result<TaskDto>.Success(ToDto(task, names));
    }

    public async Task<Result<TaskDto>> UpdateAsync(
        Guid ownerId,
        Guid taskId,
        UpdateTaskRequest request,
        CancellationToken ct = default)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId && t.OwnerId == ownerId, ct);
        if (task is null)
        {
            return Result<TaskDto>.NotFound("Task not found.");
        }

        var title = (request.Title ?? string.Empty).Trim();
        if (title.Length == 0)
        {
            return Result<TaskDto>.Validation("Title is required.");
        }

        if (title.Length > MaxTitleLength)
        {
            return Result<TaskDto>.Validation($"Title must be {MaxTitleLength} characters or fewer.");
        }

        if (!Enum.IsDefined(request.Status))
        {
            return Result<TaskDto>.Validation("Status is not a recognised value.");
        }

        if (!Enum.IsDefined(request.Priority))
        {
            return Result<TaskDto>.Validation("Priority is not a recognised value.");
        }

        var assigneeCheck = await ValidateAssigneeAsync(request.AssigneeId, ct);
        if (!assigneeCheck.IsSuccess)
        {
            return Result<TaskDto>.Failure(assigneeCheck.Kind, assigneeCheck.Error!);
        }

        task.Title = title;
        task.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        task.Priority = request.Priority;
        task.DueDate = request.DueDate;
        task.AssigneeId = NormaliseAssignee(request.AssigneeId);
        ApplyStatus(task, request.Status);

        await db.SaveChangesAsync(ct);

        var names = await ResolveAssigneeNamesAsync([task], ct);
        return Result<TaskDto>.Success(ToDto(task, names));
    }

    public async Task<Result<TaskDto>> ChangeStatusAsync(
        Guid ownerId,
        Guid taskId,
        TaskStatus status,
        CancellationToken ct = default)
    {
        if (!Enum.IsDefined(status))
        {
            return Result<TaskDto>.Validation("Status is not a recognised value.");
        }

        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId && t.OwnerId == ownerId, ct);
        if (task is null)
        {
            return Result<TaskDto>.NotFound("Task not found.");
        }

        ApplyStatus(task, status);
        await db.SaveChangesAsync(ct);

        var names = await ResolveAssigneeNamesAsync([task], ct);
        return Result<TaskDto>.Success(ToDto(task, names));
    }

    public async Task<Result<bool>> DeleteAsync(Guid ownerId, Guid taskId, CancellationToken ct = default)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId && t.OwnerId == ownerId, ct);
        if (task is null)
        {
            return Result<bool>.NotFound("Task not found.");
        }

        db.Tasks.Remove(task);
        await db.SaveChangesAsync(ct);

        return Result<bool>.Success(true);
    }

    public async Task<TaskSummary> GetSummaryAsync(Guid ownerId, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);

        var counts = await db.Tasks
            .AsNoTracking()
            .Where(t => t.OwnerId == ownerId)
            .GroupBy(t => t.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var overdue = await db.Tasks
            .AsNoTracking()
            .CountAsync(t => t.OwnerId == ownerId
                             && t.Status != TaskStatus.Done
                             && t.DueDate != null
                             && t.DueDate < today, ct);

        int CountOf(TaskStatus status) => counts.FirstOrDefault(c => c.Status == status)?.Count ?? 0;

        return new TaskSummary(
            Total: counts.Sum(c => c.Count),
            Todo: CountOf(TaskStatus.Todo),
            InProgress: CountOf(TaskStatus.InProgress),
            Done: CountOf(TaskStatus.Done),
            Overdue: overdue);
    }

    private IQueryable<TaskItem> BuildListQuery(Guid ownerId, TaskQuery query)
    {
        var tasks = db.Tasks.AsNoTracking().Where(t => t.OwnerId == ownerId);

        if (query.Status is { } status)
        {
            tasks = tasks.Where(t => t.Status == status);
        }

        if (query.Priority is { } priority)
        {
            tasks = tasks.Where(t => t.Priority == priority);
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            tasks = tasks.Where(t =>
                EF.Functions.Like(t.Title, $"%{term}%")
                || (t.Description != null && EF.Functions.Like(t.Description, $"%{term}%")));
        }

        // Open work first, then most urgent, then newest.
        return tasks
            .OrderBy(t => t.Status == TaskStatus.Done)
            .ThenByDescending(t => t.Priority)
            .ThenByDescending(t => t.CreatedAt);
    }

    /// <summary>
    /// Confirms the assignee exists in the Identity service. An unreachable Identity
    /// service is surfaced as a 409 rather than silently accepting an unknown assignee.
    /// </summary>
    /// <summary>Treats an all-zero GUID from a client as "unassigned".</summary>
    private static Guid? NormaliseAssignee(Guid? assigneeId) =>
        assigneeId is null || assigneeId == Guid.Empty ? null : assigneeId;

    private async Task<Result<bool>> ValidateAssigneeAsync(Guid? assigneeId, CancellationToken ct)
    {
        if (assigneeId is null || assigneeId == Guid.Empty)
        {
            return Result<bool>.Success(true);
        }

        try
        {
            var user = await identityClient.GetUserAsync(assigneeId.Value, ct);

            return user is null
                ? Result<bool>.Validation("The assigned user does not exist.")
                : Result<bool>.Success(true);
        }
        catch (IdentityUnavailableException)
        {
            return Result<bool>.Conflict(
                "Cannot verify the assignee right now because the Identity service is unavailable.");
        }
    }

    private async Task<IReadOnlyDictionary<Guid, IdentityUser>> ResolveAssigneeNamesAsync(
        IReadOnlyCollection<TaskItem> tasks,
        CancellationToken ct)
    {
        var ids = tasks
            .Where(t => t.AssigneeId.HasValue)
            .Select(t => t.AssigneeId!.Value)
            .Distinct()
            .ToList();

        return ids.Count == 0
            ? new Dictionary<Guid, IdentityUser>()
            : await identityClient.GetUsersAsync(ids, ct);
    }

    private void ApplyStatus(TaskItem task, TaskStatus status)
    {
        var now = timeProvider.GetUtcNow();

        if (task.Status != status)
        {
            task.CompletedAt = status == TaskStatus.Done ? now : null;
            task.Status = status;
        }

        task.UpdatedAt = now;
    }

    private static TaskDto ToDto(TaskItem task, IReadOnlyDictionary<Guid, IdentityUser> names)
    {
        string? assigneeName = task.AssigneeId.HasValue
                               && names.TryGetValue(task.AssigneeId.Value, out var user)
            ? user.DisplayName
            : null;

        return new TaskDto(
            task.Id,
            task.Title,
            task.Description,
            task.Status,
            task.Priority,
            task.DueDate,
            task.OwnerId,
            task.AssigneeId,
            assigneeName,
            task.CreatedAt,
            task.UpdatedAt,
            task.CompletedAt);
    }
}
