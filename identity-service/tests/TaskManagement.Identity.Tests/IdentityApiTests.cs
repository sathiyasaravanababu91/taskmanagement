using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Shouldly;
using TaskManagement.Identity.Contracts;
using TaskManagement.Identity.Tests.Support;

namespace TaskManagement.Identity.Tests;

public class IdentityApiTests : IClassFixture<IdentityApiFactory>
{
    private readonly HttpClient _client;

    public IdentityApiTests(IdentityApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    private static RegisterRequest NewUser(string label) =>
        new($"{label}-{Guid.NewGuid():N}@example.com", label, "long-enough-password");

    private async Task<AuthResponse> RegisterAsync(string label)
    {
        var response = await _client.PostAsJsonAsync("/auth/register", NewUser(label));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);

        return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    }

    [Fact]
    public async Task Health_endpoint_is_anonymous()
    {
        var response = await _client.GetAsync("/health");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Register_returns_201_with_a_token_and_a_Location_header()
    {
        var request = NewUser("ada");

        var response = await _client.PostAsJsonAsync("/auth/register", request);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var body = await response.Content.ReadFromJsonAsync<AuthResponse>();
        body!.AccessToken.ShouldNotBeNullOrWhiteSpace();
        response.Headers.Location!.ToString().ShouldContain(body.User.Id.ToString());
    }

    [Fact]
    public async Task Register_returns_409_for_a_duplicate_email()
    {
        var request = NewUser("dupe");
        await _client.PostAsJsonAsync("/auth/register", request);

        var response = await _client.PostAsJsonAsync("/auth/register", request);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Register_returns_400_with_a_problem_document_for_a_bad_password()
    {
        var response = await _client.PostAsJsonAsync("/auth/register",
            new RegisterRequest($"short-{Guid.NewGuid():N}@example.com", "Shorty", "abc"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Login_returns_a_usable_token()
    {
        var request = NewUser("login");
        await _client.PostAsJsonAsync("/auth/register", request);

        var response = await _client.PostAsJsonAsync("/auth/login",
            new LoginRequest(request.Email, request.Password));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<AuthResponse>())!.AccessToken.ShouldNotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Login_returns_401_for_a_wrong_password()
    {
        var request = NewUser("badpass");
        await _client.PostAsJsonAsync("/auth/register", request);

        var response = await _client.PostAsJsonAsync("/auth/login",
            new LoginRequest(request.Email, "definitely-not-the-password"));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Me_returns_401_without_a_token()
    {
        var response = await _client.GetAsync("/auth/me");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Me_returns_401_for_a_garbage_token()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/auth/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "not.a.jwt");

        var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Me_returns_the_caller_identified_by_the_token()
    {
        var auth = await RegisterAsync("whoami");

        using var request = new HttpRequestMessage(HttpMethod.Get, "/auth/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var me = await response.Content.ReadFromJsonAsync<UserDto>();
        me!.Id.ShouldBe(auth.User.Id);
    }

    [Fact]
    public async Task Users_list_requires_authentication()
    {
        var response = await _client.GetAsync("/users");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Users_list_includes_registered_users_for_an_authenticated_caller()
    {
        var auth = await RegisterAsync("lister");

        using var request = new HttpRequestMessage(HttpMethod.Get, "/users");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var users = await response.Content.ReadFromJsonAsync<List<UserDto>>();
        users!.Select(u => u.Id).ShouldContain(auth.User.Id);
    }

    [Fact]
    public async Task Get_user_returns_404_for_an_unknown_id()
    {
        var auth = await RegisterAsync("probe");

        using var request = new HttpRequestMessage(HttpMethod.Get, $"/users/{Guid.NewGuid()}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
