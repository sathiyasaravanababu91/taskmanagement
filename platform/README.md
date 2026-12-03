# Task Management — Platform

Infrastructure for Task Management: the composition that turns four independently built
services into a running system. No application code lives here.

## The system

```
   web :5173 ──▶ gateway :7080 ──┬──▶ identity :8080 → identity.db
                                 └──▶ tasks    :8080 → tasks.db
                                          │
                                  (assignee lookup)
```

| Repo | Role |
| --- | --- |
| `identity-service` | Users, registration, sign-in, JWT issuing |
| `tasks-service` | Task CRUD, filtering, summary counters |
| `gateway-service` | YARP reverse proxy — the only public entry point |
| `web` | React SPA, served by nginx |
| `e2e` | Playwright suite that exercises a running stack |
| `platform` | This repo |

## Running the stack

```bash
cp .env.example .env
echo "JWT_SIGNING_KEY=$(openssl rand -base64 48)" >> .env   # required — see below
docker compose up --build
```

- Web app → http://localhost:5173
- Gateway → http://localhost:7080

Each service keeps its database in a named volume, so data survives `docker compose down`.
Use `docker compose down -v` to discard it.

> Note: this file is validated with `docker compose config`, but the images have not been
> built on this machine — no Docker daemon was available.

## Build contexts

The `build:` entries point at sibling directories, so local builds assume the repos are
cloned next to each other:

```
workspace/
  identity-service/  tasks-service/  gateway-service/  web/  e2e/  platform/
```

In a real pipeline each service repo builds and publishes its own tagged image, and this
file references those instead — the `image:` lines are commented in place next to each
`build:`. Swapping to them removes the sibling-directory assumption entirely, which is the
point: platform should depend on *artifacts*, not on other repos' source.

## Configuration this repo owns

Everything that only makes sense when more than one service exists:

| Setting | Why it lives here |
| --- | --- |
| `JWT_SIGNING_KEY` | Identity signs with it, Tasks validates with it — a single value shared by two services, set once via a YAML anchor |
| `Services__Identity__BaseUrl` | Where Tasks reaches Identity on the compose network |
| `ReverseProxy__Clusters__*__Address` | Where the gateway reaches each service |
| `Cors__AllowedOrigins__0` | Which browser origin the gateway accepts |
| Startup order | `depends_on` + health checks, so Tasks waits for Identity and the gateway waits for both |

No service repo hardcodes another service's address; each reads it from configuration that
this file supplies.

## Verifying a deployment

The `e2e` repo can point at whatever this brings up, rather than starting its own copy:

```bash
cd ../e2e && npm run test:compose
```

That runs the full suite against http://localhost:5173 without starting anything itself —
the same command works against a staging URL by overriding `E2E_WEB_URL` and
`E2E_GATEWAY_URL`.
