import { test as base, expect, type Page } from '@playwright/test'

export interface TestAccount {
  email: string
  displayName: string
  password: string
}

let accountCounter = 0

/** Unique credentials per call so runs never collide on the unique e-mail index. */
export function newAccount(label = 'user'): TestAccount {
  accountCounter += 1
  const unique = `${Date.now().toString(36)}-${accountCounter}`

  return {
    email: `${label}-${unique}@example.com`,
    displayName: `${label} ${unique}`,
    password: 'e2e-password-123',
  }
}

export async function registerAccount(page: Page, account: TestAccount) {
  await page.goto('/register')

  await page.getByLabel('Display name').fill(account.displayName)
  await page.getByLabel('E-mail').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('heading', { name: 'Task Manager' })).toBeVisible()
}

export async function signIn(page: Page, account: TestAccount) {
  await page.goto('/login')

  await page.getByLabel('E-mail').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByRole('heading', { name: 'Task Manager' })).toBeVisible()
}

/** The create-task form, which is always present on the tasks page. */
export function createForm(page: Page) {
  return page.locator('form').filter({ has: page.getByRole('button', { name: 'Add task' }) })
}

/** The filter panel. Scoped because "Status" and "Priority" also label form fields. */
export function filterPanel(page: Page) {
  return page.getByTestId('task-filters')
}

export async function addTask(page: Page, title: string, priority?: 'Low' | 'Medium' | 'High') {
  const form = createForm(page)

  await form.getByLabel('Title').fill(title)
  if (priority) await form.getByLabel('Priority').selectOption(priority)
  await form.getByRole('button', { name: 'Add task' }).click()

  await expect(taskCard(page, title)).toBeVisible()
}

export function taskCard(page: Page, title: string) {
  return page.getByTestId('task-card').filter({ hasText: title })
}

/**
 * Registers a fresh account and signs it in before every test, so no test shares
 * task data with another.
 *
 * Marked `auto` on purpose: Playwright only builds fixtures a test asks for, so
 * without it a test that destructures just `{ page }` would run unauthenticated.
 */
export const test = base.extend<{ account: TestAccount }>({
  account: [
    async ({ page }, use) => {
      const account = newAccount()
      await registerAccount(page, account)
      await use(account)
    },
    { auto: true },
  ],
})

/** Plain Playwright test, with no account registered — for sign-up and sign-in flows. */
export const anonymousTest = base

export { expect }
