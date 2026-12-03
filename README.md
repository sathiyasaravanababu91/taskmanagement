# Task Management — workspace

> This file is a guide to the directory you are standing in. It is **not** part of any of
> the repositories below — each of those has its own README.

Task Management is split across seven independent git repositories, cloned here as siblings:

| Directory | What it owns | Tests |
| --- | --- | --- |
| `identity-service/` | Users, registration, sign-in, JWT issuing | 67 |
| `tasks-service/` | Task CRUD, filtering, summary counters | 70 |
| `gateway-service/` | YARP reverse proxy — the only public entry point | — |
| `web/` | React SPA | 51 |
| `e2e/` | Playwright suite against a running stack | 33 |
| `platform/` | docker-compose and the cross-service configuration | — |
| `standards/` | engineering standards the other repos are reviewed against | — |

```
   web :5173 ──▶ gateway :7080 ──┬──▶ identity :5001 → identity.db
                                 └──▶ tasks    :5002 → tasks.db
                                          │
                                  (assignee lookup)
```

The browser only ever talks to the gateway. Tasks calls Identity server-to-server to
validate and label assignees, forwarding the caller's token. Each service owns its own
database — nothing is shared at the storage layer.

## Where to start

- Bringing the system up → [`platform/README.md`](platform/README.md)
- Verifying it works → [`e2e/README.md`](e2e/README.md)
- Conventions and review rules → [`standards/README.md`](standards/README.md)
- Changing one service → that service's own README

## Working on one service

Each repo builds, tests and containerises on its own, with no reference to any other
directory here:

```bash
cd identity-service && dotnet test
```

```bash
cd tasks-service && dotnet test
```

```bash
cd web && npm test
```

The gateway has no unit tests by design — it is declarative routing configuration, and its
behaviour is covered by `e2e/tests/gateway.spec.ts` against the real services.

## Running everything

```bash
cd platform && docker compose up --build
```

```bash
cd e2e && npm test
```

`npm test` in `e2e` starts the stack from the sibling repos itself. To point it at a stack
that is already up — compose, staging, anywhere — use `npm run test:compose` or set
`E2E_WEB_URL` / `E2E_GATEWAY_URL`; it then starts nothing and needs only network access.

## What couples the repos

Deliberately very little, and all of it is contract rather than code:

1. **`Jwt__SigningKey`, `Jwt__Issuer`, `Jwt__Audience`** must match between Identity and
   Tasks, or Tasks rejects every token Identity mints. `platform` sets this once.
2. **`Services__Identity__BaseUrl`** tells Tasks where to reach Identity.
3. **The gateway's cluster addresses** point at the two services.
4. **HTTP payload shapes** between the web app and the services.

No service hardcodes another's address; each reads it from configuration that `platform`
supplies. The only repos that know about more than one service are `platform` and `e2e`,
and neither contains application code.

There is no shared library. A handful of small helpers (`JwtOptions`, `Result<T>`, the EF
value converters) are duplicated in the Identity and Tasks repos so that each builds
without reaching outside its own tree; both READMEs say so explicitly. If that set grows,
promote it to a published package rather than re-linking the repos.

## Tests

221 in total, all passing.

| Repo | Count | Command |
| --- | --- | --- |
| identity-service | 67 | `dotnet test` |
| tasks-service | 70 | `dotnet test` |
| web | 51 | `npm test` |
| e2e | 33 | `npm test` |
