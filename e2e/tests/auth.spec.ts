import { anonymousTest, expect, newAccount, registerAccount, signIn, test } from './fixtures'

test.describe('authentication', () => {
  test('the session survives a page reload', async ({ page, account }) => {
    await page.reload()

    await expect(page.getByTestId('current-user')).toHaveText(account.displayName)
  })
})

anonymousTest.describe('authentication (unauthenticated)', () => {
  anonymousTest('an anonymous visitor is sent to the sign-in page', async ({ page }) => {
    await page.goto('/login')
    await page.evaluate(() => localStorage.clear())

    await page.goto('/tasks')

    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  })

  anonymousTest('a new user can register and lands on their task list', async ({ page }) => {
    const account = newAccount('register')

    await registerAccount(page, account)

    await expect(page.getByTestId('current-user')).toHaveText(account.displayName)
    await expect(page.getByTestId('empty-state')).toBeVisible()
  })

  anonymousTest('registering rejects a password that is too short', async ({ page }) => {
    await page.goto('/register')

    await page.getByLabel('Display name').fill('Shorty')
    await page.getByLabel('E-mail').fill(newAccount().email)
    await page.getByLabel('Password').fill('abc')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByRole('alert')).toContainText('at least 8 characters')
    await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible()
  })

  anonymousTest('registering twice with the same e-mail is rejected', async ({ page }) => {
    const account = newAccount('dupe')
    await registerAccount(page, account)
    await page.getByRole('button', { name: 'Sign out' }).click()

    await page.goto('/register')
    await page.getByLabel('Display name').fill('Impostor')
    await page.getByLabel('E-mail').fill(account.email)
    await page.getByLabel('Password').fill('another-password-1')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByRole('alert')).toContainText('already exists')
  })

  anonymousTest('signing in with a wrong password shows an error', async ({ page }) => {
    const account = newAccount('badpass')
    await registerAccount(page, account)
    await page.getByRole('button', { name: 'Sign out' }).click()

    await page.goto('/login')
    await page.getByLabel('E-mail').fill(account.email)
    await page.getByLabel('Password').fill('definitely-not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page.getByRole('alert')).toContainText('Incorrect e-mail or password')
  })

  anonymousTest('a registered user can sign out and sign back in', async ({ page }) => {
    const account = newAccount('roundtrip')
    await registerAccount(page, account)

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()

    await signIn(page, account)
    await expect(page.getByTestId('current-user')).toHaveText(account.displayName)
  })
})
