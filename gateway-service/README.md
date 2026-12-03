# Gateway Service

The single public entry point for Task Management. A [YARP](https://github.com/dotnet/yarp)
reverse proxy that routes to the Identity and Tasks services, so the browser only ever
talks to one origin.

```
/api/auth/*    ─┐
                ├─▶ identity cluster   (strips the /api prefix)
/api/users/*   ─┘

/api/tasks/*   ───▶ tasks cluster      (strips the /api prefix)
```

## Running

```bash
dotnet run --project src/TaskManagement.Gateway
```

Listens on http://127.0.0.1:7080. `/health` reports on the gateway itself; the downstream
clusters are probed every 30s and a destination is marked unhealthy after 3 consecutive
failures.

> Port 7080 rather than the more usual 8080 — Docker's `gvproxy` commonly squats on 8080
> and 8081 on developer machines and will silently intercept gateway traffic.

## No build-time coupling

This repo contains routing configuration only — it has no project reference to, and no
compile-time knowledge of, either service. Routes and cluster addresses come from the
`ReverseProxy` configuration section, so adding a service is a config change.

## Tests

There are no unit tests here: the whole repo is declarative configuration, and testing it
in isolation would test YARP rather than this project. Gateway behaviour — routing,
prefix stripping, cross-service token validation, 401s on unauthenticated calls — is
covered by `e2e/gateway.spec.ts` in the **deploy** repo, which exercises the real proxy
against the real services.

## Configuration

| Key | Purpose |
| --- | --- |
| `ReverseProxy__Clusters__identity__Destinations__primary__Address` | Identity service address |
| `ReverseProxy__Clusters__tasks__Destinations__primary__Address` | Tasks service address |
| `Cors__AllowedOrigins__0` | Allowed browser origins |

The gateway does not validate tokens; it forwards the `Authorization` header and lets each
service decide. That keeps auth policy with the service that owns the data.

## Docker

```bash
docker build -t gateway-service .
```
