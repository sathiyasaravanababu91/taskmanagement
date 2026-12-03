import { defineConfig, devices } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  GATEWAY_URL,
  IDENTITY_URL,
  TASKS_URL,
  WEB_URL,
  usesExternalStack,
} from './urls'

const root = __dirname
const dataDir = path.join(root, '.e2e-data')

// Each service is its own repository, cloned as a sibling of this one.
const workspace = path.join(root, '..')
const repo = (name: string) => path.join(workspace, name)

// Created here, at config-evaluation time, because Playwright launches the
// `webServer` entries before globalSetup runs — the services need this
// directory to exist before they open their SQLite files.
//
// Deliberately not wiped: that would delete the database out from under an
// already-running (reused) service. Tests isolate themselves by registering a
// unique account each, and `npm run test:clean` gives a truly empty start.
if (!usesExternalStack) {
  fs.mkdirSync(dataDir, { recursive: true })
}

/** Same signing key across services, otherwise the Tasks service rejects Identity's tokens. */
const JWT_SIGNING_KEY = 'e2e-signing-key-that-is-at-least-32-bytes-long'

const sharedJwtEnv = {
  Jwt__Issuer: 'taskmanagement.identity',
  Jwt__Audience: 'taskmanagement.api',
  Jwt__SigningKey: JWT_SIGNING_KEY,
  ASPNETCORE_ENVIRONMENT: 'Development',
}

const dotnetService = (name: string, url: string, extraEnv: Record<string, string>) => ({
  command: `dotnet run --project src/TaskManagement.${name} --no-launch-profile`,
  cwd: repo(`${name.toLowerCase()}-service`),
  url: `${url}/health`,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI,
  stdout: 'pipe' as const,
  stderr: 'pipe' as const,
  env: { ASPNETCORE_URLS: url, ...extraEnv },
})

// Starting the stack is the local-development convenience. Against an external
// stack the suite owns nothing and starts nothing.
const webServer = usesExternalStack
  ? undefined
  : [
      dotnetService('Identity', IDENTITY_URL, {
        ...sharedJwtEnv,
        ConnectionStrings__IdentityDb: `Data Source=${path.join(dataDir, 'identity.db')}`,
      }),
      dotnetService('Tasks', TASKS_URL, {
        ...sharedJwtEnv,
        ConnectionStrings__TasksDb: `Data Source=${path.join(dataDir, 'tasks.db')}`,
        Services__Identity__BaseUrl: IDENTITY_URL,
      }),
      dotnetService('Gateway', GATEWAY_URL, {
        ASPNETCORE_ENVIRONMENT: 'Development',
        ReverseProxy__Clusters__identity__Destinations__primary__Address: `${IDENTITY_URL}/`,
        ReverseProxy__Clusters__tasks__Destinations__primary__Address: `${TASKS_URL}/`,
      }),
      {
        command: 'npm run dev',
        cwd: repo('web'),
        url: WEB_URL,
        timeout: 120_000,
        reuseExistingServer: !process.env.CI,
        stdout: 'pipe' as const,
        stderr: 'pipe' as const,
        env: { VITE_GATEWAY_URL: GATEWAY_URL },
      },
    ]

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,

  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  webServer,
})
