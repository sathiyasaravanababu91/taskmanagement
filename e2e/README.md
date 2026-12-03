# Task Management — E2E

End-to-end tests for Task Management. Black-box: this repo contains no application code
and knows the system only through its public surface — the web app and the gateway.

Each service repo tests itself (unit tests, plus in-process API tests via
`WebApplicationFactory`). This suite covers what none of them can see alone: the gateway
routing to the right service, a token minted by Identity being accepted by Tasks, and the
browser flows that span both.

## Running

Against a stack it starts itself — the default for local work:

```bash
npm install
npx playwright install chromium
npm test
```

This boots Identity, Tasks, the gateway and the web app from the sibling repos:

```
workspace/
  identity-service/  tasks-service/  gateway-service/  web/  e2e/  platform/
```

Against a stack that is already running — compose, staging, anywhere:

```bash
npm run test:compose
```

or point it anywhere:

```bash
E2E_WEB_URL=https://staging.example.com \
E2E_GATEWAY_URL=https://staging.example.com \
npx playwright test
```

Setting either URL switches the suite into external mode: it starts nothing, creates no
local databases, and needs only network access. That is the mode CI should use against a
deployed environment, and it means this repo does not require the service repos to be
present at all.

### What CI does today

`azure-pipelines.yml` is a **compile check only** — `npm ci` then `playwright test --list`.
It checks out nothing but this repo.

That is deliberate. Running the suite needs a system from five other repos, and checking
them out would violate INV-008 and
[architecture.md §3.1](../standards/architecture.md). Nothing is deployed yet, so there is
no honest alternative. The compile check still catches a broken import, a type error or a
renamed fixture.

Once a dev or staging environment exists, add a job that sets `E2E_WEB_URL` /
`E2E_GATEWAY_URL` and runs the suite as a post-deployment gate — no new mechanism needed,
and the repo coupling stays at zero.

| Script | Purpose |
| --- | --- |
| `npm test` | Boot the stack from sibling repos and run |
| `npm run test:clean` | Same, with the e2e databases wiped first |
| `npm run test:compose` | Run against a stack already up on localhost |
| `npm run test:ui` | Playwright UI mode |
| `npm run report` | Open the last HTML report |

## What is covered

28 tests in two layers.

`tests/auth.spec.ts`, `tests/tasks.spec.ts` — the browser:

- register, sign in, sign out, wrong password, duplicate e-mail, short password
- session survives a reload
- create, edit, delete, change status, filter by search / status / priority
- ordering: open tasks above completed, highest priority first
- overdue marking, summary counters
- assigning a task to a user fetched from the Identity service
- two accounts in separate browser contexts cannot see each other's tasks

`tests/gateway.spec.ts` — the HTTP surface, no browser:

- `/api/auth/*` and `/api/users/*` reach Identity, `/api/tasks/*` reaches Tasks
- unauthenticated calls are rejected with 401, unknown paths 404
- a token from Identity is accepted by Tasks, and the owner comes from the token rather
  than the request body
- Tasks resolves an assignee's display name through Identity, and rejects an unknown one
- failures are RFC 7807 problem documents
- one account gets 404 (not 403) for another account's task

Keeping the API layer separate means a gateway routing regression is caught without
hunting through browser failures.

## Layout

```
urls.ts                where the suite points; the one place env overrides are read
playwright.config.ts   stack startup (skipped in external mode)
tests/
  fixtures.ts          account registration, page helpers
  auth.spec.ts
  tasks.spec.ts
  gateway.spec.ts
```

## Two gotchas worth knowing

**The account fixture is `auto`.** Playwright only builds fixtures a test asks for, so
without it a test destructuring just `{ page }` would silently run unauthenticated and
fail far from the cause.

**The data directory is created in `playwright.config.ts`, not `globalSetup`.** Playwright
starts `webServer` entries *before* globalSetup, so the services need the directory to
exist earlier than globalSetup runs. It is deliberately not wiped there either — that
would delete the database out from under an already-running reused service. Tests isolate
themselves by registering a unique account each instead; `npm run test:clean` is the
explicit way to start empty.
