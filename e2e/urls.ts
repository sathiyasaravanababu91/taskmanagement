/**
 * Where the suite points. Shared by playwright.config.ts and the specs.
 *
 * Default: the per-repo dev ports, with Playwright starting each service itself.
 * Set E2E_WEB_URL / E2E_GATEWAY_URL to test a stack that is already running
 * (docker compose from the platform repo, or a deployed environment) — the suite
 * then starts nothing and only needs network access.
 */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://127.0.0.1:5173'
export const GATEWAY_URL = process.env.E2E_GATEWAY_URL ?? 'http://127.0.0.1:7080'
export const IDENTITY_URL = process.env.E2E_IDENTITY_URL ?? 'http://127.0.0.1:5001'
export const TASKS_URL = process.env.E2E_TASKS_URL ?? 'http://127.0.0.1:5002'

/** True when the caller points the suite at a stack it does not own. */
export const usesExternalStack = Boolean(process.env.E2E_WEB_URL || process.env.E2E_GATEWAY_URL)
