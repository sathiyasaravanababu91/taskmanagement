using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Shouldly;
using TaskManagement.Tasks.Contracts;
using TaskManagement.Tasks.Tests.Support;
using TaskPriority = TaskManagement.Tasks.Domain.TaskPriority;
using TaskStatus = TaskManagement.Tasks.Domain.TaskStatus;

namespace TaskManagement.Tasks.Tests;

public class TasksApiTests : IClassFixture<TasksApiFactory>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly TasksApiFactory _factory;
    private readonly HttpClient _client;
    private readonly Guid _userId = Guid.NewGuid();

    public TasksApiTests(TasksApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClientFor(_userId);
    }

    private async Task<TaskDto> CreateAsync(string title, TaskPriority? priority = null, DateOnly? due = null)
    {
        var response = await _client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest(title, null, priority, due, null), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<TaskDto>(Json))!;
    }

    [Fact]
    public async Task Health_endpoint_is_anonymous()
    {
        using var anonymous = _factory.CreateClient();

        (await anonymous.GetAsync("/health")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Task_endpoints_reject_an_anonymous_caller()
    {
        using var anonymous = _factory.CreateClient();

        (await anonymous.GetAsync("/tasks")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.PostAsJsonAsync("/tasks", new CreateTaskRequest("x", null, null, null, null)))
            .StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Post_creates_a_task_and_returns_a_Location_header()
    {
        var response = await _client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest("Ship the gateway", "With YARP", TaskPriority.High, null, null), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = await response.Content.ReadFromJsonAsync<TaskDto>(Json);
        created!.Title.ShouldBe("Ship the gateway");
        created.Status.ShouldBe(TaskStatus.Todo);
        created.OwnerId.ShouldBe(_userId, "the owner comes from the bearer token, not the request body");
        response.Headers.Location!.ToString().ShouldContain(created.Id.ToString());
    }

    [Fact]
    public async Task Post_returns_400_for_a_blank_title()
    {
        var response = await _client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest("  ", null, null, null, null), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Enums_are_serialised_as_names()
    {
        await CreateAsync("Enum shape check", TaskPriority.High);

        var payload = await _client.GetStringAsync("/tasks?search=Enum%20shape%20check");

        payload.ShouldContain("\"status\":\"Todo\"");
        payload.ShouldContain("\"priority\":\"High\"");
    }

    [Fact]
    public async Task Get_by_id_returns_the_task()
    {
        var created = await CreateAsync("Fetch me");

        var fetched = await _client.GetFromJsonAsync<TaskDto>($"/tasks/{created.Id}", Json);

        fetched!.Id.ShouldBe(created.Id);
    }

    [Fact]
    public async Task Get_by_id_returns_404_for_an_unknown_id()
    {
        var response = await _client.GetAsync($"/tasks/{Guid.NewGuid()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Another_users_task_is_not_reachable()
    {
        var created = await CreateAsync("Private to me");
        using var otherClient = _factory.CreateClientFor(Guid.NewGuid());

        (await otherClient.GetAsync($"/tasks/{created.Id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await otherClient.DeleteAsync($"/tasks/{created.Id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Put_updates_the_task()
    {
        var created = await CreateAsync("Before");

        var response = await _client.PutAsJsonAsync($"/tasks/{created.Id}",
            new UpdateTaskRequest("After", "Updated", TaskStatus.InProgress, TaskPriority.Low, null, null), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updated = await response.Content.ReadFromJsonAsync<TaskDto>(Json);
        updated!.Title.ShouldBe("After");
        updated.Status.ShouldBe(TaskStatus.InProgress);
    }

    [Fact]
    public async Task Patch_status_moves_the_task_to_done()
    {
        var created = await CreateAsync("Finish me");

        var response = await _client.PatchAsJsonAsync($"/tasks/{created.Id}/status",
            new UpdateTaskStatusRequest(TaskStatus.Done), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updated = await response.Content.ReadFromJsonAsync<TaskDto>(Json);
        updated!.Status.ShouldBe(TaskStatus.Done);
        updated.CompletedAt.ShouldNotBeNull();
    }

    [Fact]
    public async Task Delete_returns_204_then_404()
    {
        var created = await CreateAsync("Temporary");

        (await _client.DeleteAsync($"/tasks/{created.Id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await _client.DeleteAsync($"/tasks/{created.Id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task List_filters_by_status_from_the_query_string()
    {
        using var client = _factory.CreateClientFor(Guid.NewGuid());
        await client.PostAsJsonAsync("/tasks", new CreateTaskRequest("Open item", null, null, null, null), Json);
        var doneResponse = await client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest("Closed item", null, null, null, null), Json);
        var done = (await doneResponse.Content.ReadFromJsonAsync<TaskDto>(Json))!;
        await client.PatchAsJsonAsync($"/tasks/{done.Id}/status", new UpdateTaskStatusRequest(TaskStatus.Done), Json);

        var open = await client.GetFromJsonAsync<List<TaskDto>>("/tasks?status=Todo", Json);

        open!.ShouldHaveSingleItem();
        open[0].Title.ShouldBe("Open item");
    }

    [Fact]
    public async Task Summary_reports_counts_for_the_caller_only()
    {
        var ownerId = Guid.NewGuid();
        using var client = _factory.CreateClientFor(ownerId);
        await client.PostAsJsonAsync("/tasks", new CreateTaskRequest("One", null, null, null, null), Json);
        await client.PostAsJsonAsync("/tasks", new CreateTaskRequest("Two", null, null, null, null), Json);

        var summary = await client.GetFromJsonAsync<TaskSummary>("/tasks/summary", Json);

        summary!.Total.ShouldBe(2);
        summary.Todo.ShouldBe(2);
    }

    [Fact]
    public async Task Post_rejects_an_assignee_the_Identity_service_does_not_know()
    {
        var response = await _client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest("Assigned to a ghost", null, null, null, Guid.NewGuid()), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Post_resolves_the_assignee_display_name_from_the_Identity_service()
    {
        var assignee = _factory.Identity.AddUser("Grace");

        var response = await _client.PostAsJsonAsync("/tasks",
            new CreateTaskRequest("Pair on the gateway", null, null, null, assignee.Id), Json);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = await response.Content.ReadFromJsonAsync<TaskDto>(Json);
        created!.AssigneeName.ShouldBe("Grace");
    }
}
