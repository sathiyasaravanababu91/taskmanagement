using TaskStatus = TaskManagement.Tasks.Domain.TaskStatus;
using TaskPriority = TaskManagement.Tasks.Domain.TaskPriority;

namespace TaskManagement.Tasks.Contracts;

public record CreateTaskRequest(
    string Title,
    string? Description,
    TaskPriority? Priority,
    DateOnly? DueDate,
    Guid? AssigneeId);

public record UpdateTaskRequest(
    string Title,
    string? Description,
    TaskStatus Status,
    TaskPriority Priority,
    DateOnly? DueDate,
    Guid? AssigneeId);

public record UpdateTaskStatusRequest(TaskStatus Status);

public record TaskDto(
    Guid Id,
    string Title,
    string? Description,
    TaskStatus Status,
    TaskPriority Priority,
    DateOnly? DueDate,
    Guid OwnerId,
    Guid? AssigneeId,
    string? AssigneeName,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? CompletedAt);

/// <summary>Filters for the task list endpoint. All members are optional.</summary>
public record TaskQuery(
    TaskStatus? Status = null,
    TaskPriority? Priority = null,
    string? Search = null);

public record TaskSummary(int Total, int Todo, int InProgress, int Done, int Overdue);
