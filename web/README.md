# Task Management — Web

React single-page app for Task Management. Talks only to the gateway; it has no knowledge
of which service answers a given call.

## Running

```bash
npm install
npm run dev
```

Serves on http://127.0.0.1:5173 and proxies `/api` to the gateway at
`VITE_GATEWAY_URL` (default `http://127.0.0.1:7080`), so the browser sees one origin and
no CORS preflight is involved in development. The gateway, Identity and Tasks services
need to be running — see the **deploy** repo to bring up the whole stack at once.

> Vite is pinned to `127.0.0.1` rather than `localhost`: it would otherwise bind IPv6-only
> `[::1]`, which tooling that resolves `localhost` to `127.0.0.1` cannot reach.

## Tests

```bash
npm test
```

51 tests:

- `src/api/client.test.ts` — the fetch wrapper: bearer injection, problem-document parsing,
  401 handling, query building.
- `src/components/*.test.tsx` — the task form and task card, driven through the
  accessibility tree.
- `src/pages/TasksPage.test.tsx` — the page running the real hooks and query client against
  `src/test/fakeGateway.ts`, an in-memory stand-in for the gateway.

Browser-level flows live in the **deploy** repo's Playwright suite.

## Structure

```
src/
  api/          fetch wrapper, endpoint functions, shared types
  auth/         AuthContext — token storage, session restore, sign-out
  hooks/        TanStack Query hooks and cache keys
  components/   presentational pieces (no data fetching)
  pages/        Login, Register, Tasks
  test/         setup, factories, the fake gateway
```

Components take data and callbacks as props; everything that fetches lives in `hooks/`.
That split is what lets the component tests run without a query client.

## Auth

A single access token in `localStorage`. On load the app validates it against
`/api/auth/me` before deciding whether to redirect. A 401 from any request clears the
token, drops the query cache and returns the user to sign-in. There are no refresh tokens.

## Docker

```bash
docker build -t taskmanagement-web .
```

Multi-stage: Vite build, then nginx serving the bundle with `/api` proxied to a `gateway`
host and an SPA fallback for client-side routes. No gateway URL is baked into the bundle —
the app uses the relative `/api` path.
