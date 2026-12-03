# Identity Service

Owns users: registration, sign-in, JWT issuing, and user lookup. One of two backend
services behind the Task Management gateway.

Tokens minted here are validated by the Tasks service, so `Jwt:SigningKey`, `Jwt:Issuer`
and `Jwt:Audience` must match across both.

## Running

```bash
dotnet run --project src/TaskManagement.Identity
```

Listens on http://127.0.0.1:5001. Swagger UI at `/swagger` in Development; `/health` is
anonymous. The SQLite file is created on first run via `EnsureCreated` — for a real
deployment swap that for `Database.Migrate()` and add EF migrations.

## Tests

```bash
dotnet test
```

50 tests: `PasswordHasherTests` and `JwtTokenServiceTests` cover the crypto in isolation,
`UserServiceTests` the business rules against SQLite in-memory, and `IdentityApiTests`
boots the real service with `WebApplicationFactory` to cover routing and bearer auth.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | — | Create an account, returns a token |
| `POST` | `/auth/login` | — | Sign in, returns a token |
| `GET` | `/auth/me` | ✓ | The caller's own profile |
| `GET` | `/users` | ✓ | All users — used by the web app's assignee picker and by the Tasks service |
| `GET` | `/users/{id}` | ✓ | One user |

Sign-in returns the same message for an unknown e-mail and a wrong password, so the
endpoint does not reveal which accounts exist. Passwords are stored as
PBKDF2-HMAC-SHA256, 210k iterations, per-user salt.

## Configuration

| Key | Purpose |
| --- | --- |
| `Jwt__SigningKey` | **Must match the Tasks service**; ≥32 bytes |
| `Jwt__Issuer`, `Jwt__Audience` | Token validation |
| `Jwt__AccessTokenMinutes` | Token lifetime (default 120) |
| `ConnectionStrings__IdentityDb` | SQLite connection string |

The checked-in signing key is clearly marked dev-only.

## Docker

```bash
docker build -t identity-service .
```

Build context is this repo. The database lives at `/data` — mount a volume.

## Duplicated helpers

`src/TaskManagement.Identity/Common/` holds small pieces that also exist in the other service repo:
`JwtOptions`, `AuthExtensions`, `ClaimsPrincipalExtensions`, `Result<T>`,
`ResultHttpExtensions`, `UtcTicksConverter`, `SqliteStorage`.

This is deliberate. Each service is an independent repository, so it must build without
reaching outside its own tree. The real contract between services is the **JWT
configuration shape** (`Jwt:Issuer`, `Jwt:Audience`, `Jwt:SigningKey`) and the HTTP
payloads — not the C# types. If these helpers grow, promote them to a published package
rather than re-linking the repos.
