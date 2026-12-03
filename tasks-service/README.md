# Tasks Service

Owns tasks: CRUD, filtering, status transitions and summary counters. One of two backend
services behind the Task Management gateway.

Validates tokens minted by the Identity service, and calls it over HTTP to check and label
task assignees — the only cross-service dependency.

## Running

```bash
dotnet run --project src/TaskManagement.Tasks
```

Listens on http://127.0.0.1:5002 and expects the Identity service at the address in
`Services:Identity:BaseUrl`. Swagger UI at `/swagger` in Development; `/health` is anonymous.

## Tests

```bash
dotnet test
```

53 tests. `TaskServiceTests` covers the business rules — owner scoping, status transitions,
filtering, overdue counting — against SQLite in-memory with a fake Identity client and a
controllable clock. `TasksApiTests` boots the real service with `WebApplicationFactory`,
minting its own tokens, to cover routing, enum serialisation and bearer auth.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/tasks` | List; `?status=`, `?priority=`, `?search=` |
| `GET` | `/tasks/summary` | Counts by status, plus overdue |
| `GET` | `/tasks/{id}` | One task |
| `POST` | `/tasks` | Create |
| `PUT` | `/tasks/{id}` | Replace |
| `PATCH` | `/tasks/{id}/status` | Move between Todo / InProgress / Done |
| `DELETE` | `/tasks/{id}` | Delete |

All require a bearer token. Every task is scoped to its owner, taken from the token rather
than the request body; another account's task reads as 404 rather than 403, so ids are not
enumerable.

## Talking to the Identity service

`IdentityClient` forwards the caller's own bearer token, so Identity applies the same
authorization it would for a direct call. Two different failure modes, on purpose:

- **Writes** that name an assignee return **409** when Identity is unreachable — an
  assignee that cannot be verified is not persisted.
- **Reads** degrade quietly: the task is returned with `assigneeId` but a null
  `assigneeName`. A display name is not worth failing a list request over.

## Configuration

| Key | Purpose |
| --- | --- |
| `Jwt__SigningKey` | **Must match the Identity service**; ≥32 bytes |
| `Jwt__Issuer`, `Jwt__Audience` | Token validation |
| `ConnectionStrings__TasksDb` | SQLite connection string |
| `Services__Identity__BaseUrl` | Where to reach the Identity service |

## Docker

```bash
docker build -t tasks-service .
```

Build context is this repo. The database lives at `/data` — mount a volume.

## Duplicated helpers

`src/TaskManagement.Tasks/Common/` holds small pieces that also exist in the other service repo:
`JwtOptions`, `AuthExtensions`, `ClaimsPrincipalExtensions`, `Result<T>`,
`ResultHttpExtensions`, `UtcTicksConverter`, `SqliteStorage`.

This is deliberate. Each service is an independent repository, so it must build without
reaching outside its own tree. The real contract between services is the **JWT
configuration shape** (`Jwt:Issuer`, `Jwt:Audience`, `Jwt:SigningKey`) and the HTTP
payloads — not the C# types. If these helpers grow, promote them to a published package
rather than re-linking the repos.
