using Microsoft.EntityFrameworkCore;
using Shouldly;
using TaskManagement.Tasks.Common;
using TaskManagement.Tasks.Contracts;
using TaskManagement.Tasks.Services;
using TaskManagement.Tasks.Tests.Support;
using TaskPriority = TaskManagement.Tasks.Domain.TaskPriority;
using TaskStatus = TaskManagement.Tasks.Domain.TaskStatus;

namespace TaskManagement.Tasks.Tests;

public class TaskServiceTests : IDisposable
{
    private static readonly DateTimeOffset Now = new(2026, 3, 10, 9, 0, 0, TimeSpan.Zero);

    private readonly TasksTestContext _context = new();
    private readonly FakeIdentityClient _identity = new();
    private readonly MutableTimeProvider _clock = new(Now);
    private readonly TaskService _sut;

    private readonly Guid _owner = Guid.NewGuid();
    private readonly Guid _otherOwner = Guid.NewGuid();

    public TaskServiceTests()
    {
        _sut = new TaskService(_context.Db, _identity, _clock);
    }

    public void Dispose() => _context.Dispose();

    private Task<Result<TaskDto>> CreateTask(
        string title = "Write the report",
        TaskPriority? priority = null,
        DateOnly? dueDate = null,
        Guid? assigneeId = null,
        Guid? owner = null) =>
        _sut.CreateAsync(owner ?? _owner, new CreateTaskRequest(title, null, priority, dueDate, assigneeId));

    // ---------- Create ----------

    [Fact]
    public async Task CreateAsync_stores_the_task_as_Todo_with_audit_timestamps()
    {
        var result = await CreateTask("  Write the report  ");

        result.IsSuccess.ShouldBeTrue();
        var dto = result.Value!;
        dto.Title.ShouldBe("Write the report", "the title should be trimmed");
        dto.Status.ShouldBe(TaskStatus.Todo);
        dto.Priority.ShouldBe(TaskPriority.Medium, "Medium is the default priority");
        dto.OwnerId.ShouldBe(_owner);
        dto.CreatedAt.ShouldBe(Now);
        dto.UpdatedAt.ShouldBe(Now);
        dto.CompletedAt.ShouldBeNull();

        (await _context.Db.Tasks.CountAsync()).ShouldBe(1);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task CreateAsync_requires_a_title(string title)
    {
        var result = await CreateTask(title);

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
        (await _context.Db.Tasks.CountAsync()).ShouldBe(0);
    }

    [Fact]
    public async Task CreateAsync_rejects_a_title_over_the_length_limit()
    {
        var result = await CreateTask(new string('a', TaskService.MaxTitleLength + 1));

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
    }

    [Fact]
    public async Task CreateAsync_accepts_a_title_at_exactly_the_length_limit()
    {
        var result = await CreateTask(new string('a', TaskService.MaxTitleLength));

        result.IsSuccess.ShouldBeTrue();
    }

    [Fact]
    public async Task CreateAsync_rejects_an_undefined_priority()
    {
        var result = await CreateTask(priority: (TaskPriority)99);

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
    }

    [Fact]
    public async Task CreateAsync_normalises_a_blank_description_to_null()
    {
        var result = await _sut.CreateAsync(_owner, new CreateTaskRequest("Task", "   ", null, null, null));

        result.Value!.Description.ShouldBeNull();
    }

    // ---------- Assignee resolution across services ----------

    [Fact]
    public async Task CreateAsync_accepts_an_assignee_that_exists_in_the_Identity_service()
    {
        var assignee = _identity.AddUser("Grace");

        var result = await CreateTask(assigneeId: assignee.Id);

        result.IsSuccess.ShouldBeTrue();
        result.Value!.AssigneeId.ShouldBe(assignee.Id);
        result.Value.AssigneeName.ShouldBe("Grace");
    }

    [Fact]
    public async Task CreateAsync_rejects_an_assignee_that_does_not_exist()
    {
        var result = await CreateTask(assigneeId: Guid.NewGuid());

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Validation);
        result.Error!.ShouldContain("does not exist");
    }

    [Fact]
    public async Task CreateAsync_reports_a_conflict_when_the_Identity_service_is_down()
    {
        _identity.IsUnavailable = true;

        var result = await CreateTask(assigneeId: Guid.NewGuid());

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.Conflict);
        (await _context.Db.Tasks.CountAsync()).ShouldBe(0, "an unverifiable assignee must not be persisted");
    }

    [Fact]
    public async Task CreateAsync_does_not_call_Identity_when_there_is_no_assignee()
    {
        await CreateTask();

        _identity.GetUserCallCount.ShouldBe(0);
    }

    [Fact]
    public async Task CreateAsync_treats_an_empty_guid_assignee_as_unassigned()
    {
        var result = await CreateTask(assigneeId: Guid.Empty);

        result.IsSuccess.ShouldBeTrue();
        result.Value!.AssigneeId.ShouldBeNull();
        _identity.GetUserCallCount.ShouldBe(0);
    }

    [Fact]
    public async Task ListAsync_falls_back_to_a_null_assignee_name_during_an_Identity_outage()
    {
        var assignee = _identity.AddUser("Grace");
        await CreateTask(assigneeId: assignee.Id);

        _identity.IsUnavailable = true;
        var tasks = await _sut.ListAsync(_owner, new TaskQuery());

        // The task itself must still be readable; only the display name is lost.
        tasks.ShouldHaveSingleItem();
        tasks[0].AssigneeId.ShouldBe(assignee.Id);
        tasks[0].AssigneeName.ShouldBeNull();
    }

    // ---------- Owner scoping ----------

    [Fact]
    public async Task GetAsync_does_not_return_another_users_task()
    {
        var created = await CreateTask(owner: _otherOwner);

        var result = await _sut.GetAsync(_owner, created.Value!.Id);

        result.IsSuccess.ShouldBeFalse();
        result.Kind.ShouldBe(ErrorKind.NotFound);
    }

    [Fact]
    public async Task ListAsync_only_returns_tasks_owned_by_the_caller()
    {
        await CreateTask("Mine");
        await CreateTask("Theirs", owner: _otherOwner);

        var tasks = await _sut.ListAsync(_owner, new TaskQuery());

        tasks.ShouldHaveSingleItem();
        tasks[0].Title.ShouldBe("Mine");
    }

    [Fact]
    public async Task UpdateAsync_does_not_touch_another_users_task()
    {
        var created = await CreateTask("Theirs", owner: _otherOwner);

        var result = await _sut.UpdateAsync(_owner, created.Value!.Id,
            new UpdateTaskRequest("Hijacked", null, TaskStatus.Done, TaskPriority.High, null, null));

        result.Kind.ShouldBe(ErrorKind.NotFound);
        (await _context.Db.Tasks.SingleAsync()).Title.ShouldBe("Theirs");
    }

    [Fact]
    public async Task DeleteAsync_does_not_delete_another_users_task()
    {
        var created = await CreateTask(owner: _otherOwner);

        var result = await _sut.DeleteAsync(_owner, created.Value!.Id);

        result.Kind.ShouldBe(ErrorKind.NotFound);
        (await _context.Db.Tasks.CountAsync()).ShouldBe(1);
    }

    // ---------- Update ----------

    [Fact]
    public async Task UpdateAsync_applies_every_editable_field()
    {
        var created = await CreateTask();
        var assignee = _identity.AddUser("Alan");
        var due = new DateOnly(2026, 4, 1);
        _clock.Advance(TimeSpan.FromHours(3));

        var result = await _sut.UpdateAsync(_owner, created.Value!.Id,
            new UpdateTaskRequest("Revised title", "With detail", TaskStatus.InProgress, TaskPriority.High, due, assignee.Id));

        result.IsSuccess.ShouldBeTrue();
        var dto = result.Value!;
        dto.Title.ShouldBe("Revised title");
        dto.Description.ShouldBe("With detail");
        dto.Status.ShouldBe(TaskStatus.InProgress);
        dto.Priority.ShouldBe(TaskPriority.High);
        dto.DueDate.ShouldBe(due);
        dto.AssigneeName.ShouldBe("Alan");
        dto.UpdatedAt.ShouldBe(Now.AddHours(3));
        dto.CreatedAt.ShouldBe(Now, "CreatedAt must not change on update");
    }

    [Fact]
    public async Task UpdateAsync_reports_not_found_for_an_unknown_id()
    {
        var result = await _sut.UpdateAsync(_owner, Guid.NewGuid(),
            new UpdateTaskRequest("Title", null, TaskStatus.Todo, TaskPriority.Low, null, null));

        result.Kind.ShouldBe(ErrorKind.NotFound);
    }

    [Fact]
    public async Task UpdateAsync_rejects_an_undefined_status()
    {
        var created = await CreateTask();

        var result = await _sut.UpdateAsync(_owner, created.Value!.Id,
            new UpdateTaskRequest("Title", null, (TaskStatus)42, TaskPriority.Low, null, null));

        result.Kind.ShouldBe(ErrorKind.Validation);
    }

    [Fact]
    public async Task UpdateAsync_can_clear_the_assignee()
    {
        var assignee = _identity.AddUser("Grace");
        var created = await CreateTask(assigneeId: assignee.Id);

        var result = await _sut.UpdateAsync(_owner, created.Value!.Id,
            new UpdateTaskRequest("Title", null, TaskStatus.Todo, TaskPriority.Low, null, null));

        result.Value!.AssigneeId.ShouldBeNull();
        result.Value.AssigneeName.ShouldBeNull();
    }

    // ---------- Status transitions ----------

    [Fact]
    public async Task ChangeStatusAsync_stamps_CompletedAt_when_a_task_is_finished()
    {
        var created = await CreateTask();
        _clock.Advance(TimeSpan.FromHours(5));

        var result = await _sut.ChangeStatusAsync(_owner, created.Value!.Id, TaskStatus.Done);

        result.IsSuccess.ShouldBeTrue();
        result.Value!.Status.ShouldBe(TaskStatus.Done);
        result.Value.CompletedAt.ShouldBe(Now.AddHours(5));
    }

    [Fact]
    public async Task ChangeStatusAsync_clears_CompletedAt_when_a_task_is_reopened()
    {
        var created = await CreateTask();
        await _sut.ChangeStatusAsync(_owner, created.Value!.Id, TaskStatus.Done);

        var reopened = await _sut.ChangeStatusAsync(_owner, created.Value.Id, TaskStatus.InProgress);

        reopened.Value!.Status.ShouldBe(TaskStatus.InProgress);
        reopened.Value.CompletedAt.ShouldBeNull();
    }

    [Fact]
    public async Task ChangeStatusAsync_keeps_the_original_CompletedAt_when_the_status_is_unchanged()
    {
        var created = await CreateTask();
        var done = await _sut.ChangeStatusAsync(_owner, created.Value!.Id, TaskStatus.Done);
        var completedAt = done.Value!.CompletedAt;

        _clock.Advance(TimeSpan.FromDays(1));
        var again = await _sut.ChangeStatusAsync(_owner, created.Value.Id, TaskStatus.Done);

        again.Value!.CompletedAt.ShouldBe(completedAt);
        again.Value.UpdatedAt.ShouldBe(Now.AddDays(1), "UpdatedAt still moves");
    }

    [Fact]
    public async Task ChangeStatusAsync_rejects_an_undefined_status()
    {
        var created = await CreateTask();

        var result = await _sut.ChangeStatusAsync(_owner, created.Value!.Id, (TaskStatus)77);

        result.Kind.ShouldBe(ErrorKind.Validation);
    }

    [Fact]
    public async Task ChangeStatusAsync_reports_not_found_for_an_unknown_id()
    {
        var result = await _sut.ChangeStatusAsync(_owner, Guid.NewGuid(), TaskStatus.Done);

        result.Kind.ShouldBe(ErrorKind.NotFound);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task DeleteAsync_removes_the_task()
    {
        var created = await CreateTask();

        var result = await _sut.DeleteAsync(_owner, created.Value!.Id);

        result.IsSuccess.ShouldBeTrue();
        (await _context.Db.Tasks.CountAsync()).ShouldBe(0);
    }

    [Fact]
    public async Task DeleteAsync_reports_not_found_for_an_unknown_id()
    {
        var result = await _sut.DeleteAsync(_owner, Guid.NewGuid());

        result.Kind.ShouldBe(ErrorKind.NotFound);
    }

    // ---------- Filtering and ordering ----------

    [Fact]
    public async Task ListAsync_filters_by_status()
    {
        var todo = await CreateTask("Still to do");
        var done = await CreateTask("Already finished");
        await _sut.ChangeStatusAsync(_owner, done.Value!.Id, TaskStatus.Done);

        var tasks = await _sut.ListAsync(_owner, new TaskQuery(Status: TaskStatus.Todo));

        tasks.ShouldHaveSingleItem();
        tasks[0].Id.ShouldBe(todo.Value!.Id);
    }

    [Fact]
    public async Task ListAsync_filters_by_priority()
    {
        await CreateTask("Low one", TaskPriority.Low);
        await CreateTask("High one", TaskPriority.High);

        var tasks = await _sut.ListAsync(_owner, new TaskQuery(Priority: TaskPriority.High));

        tasks.ShouldHaveSingleItem();
        tasks[0].Title.ShouldBe("High one");
    }

    [Fact]
    public async Task ListAsync_searches_title_and_description_case_insensitively()
    {
        await _sut.CreateAsync(_owner, new CreateTaskRequest("Quarterly report", null, null, null, null));
        await _sut.CreateAsync(_owner, new CreateTaskRequest("Standup", "Mention the REPORT deadline", null, null, null));
        await _sut.CreateAsync(_owner, new CreateTaskRequest("Unrelated", "Nothing to see", null, null, null));

        var tasks = await _sut.ListAsync(_owner, new TaskQuery(Search: "report"));

        tasks.Count.ShouldBe(2);
        tasks.Select(t => t.Title).ShouldContain("Quarterly report");
        tasks.Select(t => t.Title).ShouldContain("Standup");
    }

    [Fact]
    public async Task ListAsync_combines_filters()
    {
        await CreateTask("High report", TaskPriority.High);
        await CreateTask("Low report", TaskPriority.Low);
        await CreateTask("High something else", TaskPriority.High);

        var tasks = await _sut.ListAsync(_owner, new TaskQuery(Priority: TaskPriority.High, Search: "report"));

        tasks.ShouldHaveSingleItem();
        tasks[0].Title.ShouldBe("High report");
    }

    [Fact]
    public async Task ListAsync_puts_open_tasks_before_completed_ones_and_sorts_by_priority()
    {
        await CreateTask("Low open", TaskPriority.Low);
        await CreateTask("High open", TaskPriority.High);
        await CreateTask("Medium open", TaskPriority.Medium);
        var done = await CreateTask("High done", TaskPriority.High);
        await _sut.ChangeStatusAsync(_owner, done.Value!.Id, TaskStatus.Done);

        var tasks = await _sut.ListAsync(_owner, new TaskQuery());

        tasks.Select(t => t.Title).ShouldBe(["High open", "Medium open", "Low open", "High done"]);
    }

    // ---------- Summary ----------

    [Fact]
    public async Task GetSummaryAsync_counts_tasks_by_status()
    {
        await CreateTask("A");
        await CreateTask("B");
        var inProgress = await CreateTask("C");
        var done = await CreateTask("D");
        await _sut.ChangeStatusAsync(_owner, inProgress.Value!.Id, TaskStatus.InProgress);
        await _sut.ChangeStatusAsync(_owner, done.Value!.Id, TaskStatus.Done);

        var summary = await _sut.GetSummaryAsync(_owner);

        summary.Total.ShouldBe(4);
        summary.Todo.ShouldBe(2);
        summary.InProgress.ShouldBe(1);
        summary.Done.ShouldBe(1);
    }

    [Fact]
    public async Task GetSummaryAsync_counts_open_tasks_past_their_due_date_as_overdue()
    {
        var today = DateOnly.FromDateTime(Now.UtcDateTime);
        await CreateTask("Overdue", dueDate: today.AddDays(-1));
        await CreateTask("Due today", dueDate: today);
        await CreateTask("Future", dueDate: today.AddDays(7));
        await CreateTask("No due date");

        var summary = await _sut.GetSummaryAsync(_owner);

        summary.Overdue.ShouldBe(1, "only a past due date on an open task counts");
    }

    [Fact]
    public async Task GetSummaryAsync_does_not_count_a_completed_task_as_overdue()
    {
        var today = DateOnly.FromDateTime(Now.UtcDateTime);
        var task = await CreateTask("Late but finished", dueDate: today.AddDays(-5));
        await _sut.ChangeStatusAsync(_owner, task.Value!.Id, TaskStatus.Done);

        (await _sut.GetSummaryAsync(_owner)).Overdue.ShouldBe(0);
    }

    [Fact]
    public async Task GetSummaryAsync_is_scoped_to_the_caller()
    {
        await CreateTask("Mine");
        await CreateTask("Theirs", owner: _otherOwner);

        (await _sut.GetSummaryAsync(_owner)).Total.ShouldBe(1);
    }

    [Fact]
    public async Task GetSummaryAsync_returns_zeroes_when_there_are_no_tasks()
    {
        var summary = await _sut.GetSummaryAsync(_owner);

        summary.ShouldBe(new TaskSummary(0, 0, 0, 0, 0));
    }
}
