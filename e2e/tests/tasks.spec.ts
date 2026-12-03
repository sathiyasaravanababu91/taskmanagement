import type { Page } from '@playwright/test'
import {
  addTask,
  createForm,
  expect,
  filterPanel,
  newAccount,
  registerAccount,
  taskCard,
  test,
} from './fixtures'

/** The edit panel, distinguished from the always-present create form. */
const editForm = (page: Page) =>
  page.locator('form').filter({ has: page.getByRole('button', { name: 'Save changes' }) })

/**
 * A date offset from today, as the yyyy-mm-dd the date input expects.
 * Built from the browser's clock rather than a literal so the test does not
 * expire — a hardcoded past date would start passing for the wrong reason.
 */
const dateOffsetByDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

/** Creates a task with a due date, which addTask() does not cover. */
async function addTaskWithDueDate(page: Page, title: string, dueDate: string) {
  const form = createForm(page)

  await form.getByLabel('Title').fill(title)
  await form.getByLabel('Due date').fill(dueDate)
  await form.getByRole('button', { name: 'Add task' }).click()

  await expect(taskCard(page, title)).toBeVisible()
}

test.describe('task management', () => {
  test('a new account starts with an empty list', async ({ page }) => {
    await expect(page.getByTestId('empty-state')).toBeVisible()
    await expect(page.getByTestId('summary-total')).toHaveText('0')
  })

  // `overdue` is computed by the Tasks service, not the browser — the client never
  // derives it. Only an end-to-end test can prove the server's rule and the UI agree.
  test('a past-due task is marked overdue, and finishing it clears the count', async ({ page }) => {
    const yesterday = dateOffsetByDays(-1)
    await addTaskWithDueDate(page, 'Overdue report', yesterday)

    const card = taskCard(page, 'Overdue report')
    await expect(card).toContainText('overdue')
    await expect(page.getByTestId('summary-overdue')).toHaveText('1')

    // A completed task is never overdue, however late it was.
    await card.getByLabel('Status for Overdue report').selectOption('Done')

    await expect(page.getByTestId('summary-overdue')).toHaveText('0')
    await expect(page.getByTestId('summary-done')).toHaveText('1')
    await expect(taskCard(page, 'Overdue report')).not.toContainText('overdue')
  })

  test('a task due today is not yet overdue', async ({ page }) => {
    // Guards the boundary: the rule is "due date has passed", not "due date reached".
    await addTaskWithDueDate(page, 'Due today', dateOffsetByDays(0))

    await expect(taskCard(page, 'Due today')).not.toContainText('overdue')
    await expect(page.getByTestId('summary-overdue')).toHaveText('0')
  })

  test('a task can be created and appears with its priority', async ({ page }) => {
    await addTask(page, 'Write the quarterly report', 'High')

    const card = taskCard(page, 'Write the quarterly report')
    await expect(card).toContainText('To do')
    await expect(card).toContainText('High')
    await expect(page.getByTestId('summary-total')).toHaveText('1')
    await expect(page.getByTestId('summary-todo')).toHaveText('1')
  })

  test('the create form rejects a blank title without calling the API', async ({ page }) => {
    const form = createForm(page)

    await form.getByRole('button', { name: 'Add task' }).click()

    await expect(form.getByRole('alert')).toContainText('Title is required')
    await expect(page.getByTestId('empty-state')).toBeVisible()
  })

  test('moving a task to done updates the card and the counters', async ({ page }) => {
    await addTask(page, 'Finish the migration')

    await taskCard(page, 'Finish the migration')
      .getByLabel('Status for Finish the migration')
      .selectOption('Done')

    await expect(page.getByTestId('summary-done')).toHaveText('1')
    await expect(page.getByTestId('summary-todo')).toHaveText('0')
    await expect(taskCard(page, 'Finish the migration')).toContainText('Done')
  })

  test('a task can be edited through the edit form', async ({ page }) => {
    await addTask(page, 'Draft the proposal')

    await page.getByRole('button', { name: 'Edit Draft the proposal' }).click()

    const form = editForm(page)
    await expect(form.getByLabel('Title')).toHaveValue('Draft the proposal')

    await form.getByLabel('Title').fill('Draft the final proposal')
    await form.getByLabel('Priority').selectOption('High')
    await form.getByLabel('Status').selectOption('InProgress')
    await form.getByRole('button', { name: 'Save changes' }).click()

    const card = taskCard(page, 'Draft the final proposal')
    await expect(card).toBeVisible()
    await expect(card).toContainText('In progress')
    await expect(card).toContainText('High')
    await expect(page.getByTestId('summary-inProgress')).toHaveText('1')
  })

  test('cancelling the edit form leaves the task unchanged', async ({ page }) => {
    await addTask(page, 'Leave me alone')

    await page.getByRole('button', { name: 'Edit Leave me alone' }).click()
    const form = editForm(page)
    await form.getByLabel('Title').fill('Changed my mind')
    await form.getByRole('button', { name: 'Cancel' }).click()

    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
    await expect(taskCard(page, 'Leave me alone')).toBeVisible()
  })

  test('a task can be deleted', async ({ page }) => {
    await addTask(page, 'Temporary task')

    await page.getByRole('button', { name: 'Delete Temporary task' }).click()

    await expect(taskCard(page, 'Temporary task')).toHaveCount(0)
    await expect(page.getByTestId('summary-total')).toHaveText('0')
  })

  test('the list can be filtered by search term, status and priority', async ({ page }) => {
    await addTask(page, 'Write the report', 'High')
    await addTask(page, 'Review the pull request', 'Low')

    const filters = filterPanel(page)

    await filters.getByLabel('Search').fill('report')
    await expect(taskCard(page, 'Write the report')).toBeVisible()
    await expect(taskCard(page, 'Review the pull request')).toHaveCount(0)

    await filters.getByLabel('Search').fill('')
    await filters.getByLabel('Priority').selectOption('Low')
    await expect(taskCard(page, 'Review the pull request')).toBeVisible()
    await expect(taskCard(page, 'Write the report')).toHaveCount(0)

    await filters.getByLabel('Priority').selectOption('')
    await filters.getByLabel('Status').selectOption('Done')
    await expect(page.getByTestId('empty-state')).toBeVisible()
  })

  test('open tasks sort above completed ones, highest priority first', async ({ page }) => {
    await addTask(page, 'Low priority task', 'Low')
    await addTask(page, 'High priority task', 'High')
    await addTask(page, 'Completed task', 'High')

    await taskCard(page, 'Completed task').getByLabel('Status for Completed task').selectOption('Done')
    await expect(page.getByTestId('summary-done')).toHaveText('1')

    const titles = await page.getByTestId('task-card').locator('h3').allTextContents()
    expect(titles).toEqual(['High priority task', 'Low priority task', 'Completed task'])
  })

  test('a task can be assigned to a user from the Identity service', async ({ page, account }) => {
    const form = createForm(page)

    await form.getByLabel('Title').fill('Pair on the gateway')
    await form.getByLabel('Assignee').selectOption({ label: account.displayName })
    await form.getByRole('button', { name: 'Add task' }).click()

    await expect(taskCard(page, 'Pair on the gateway')).toContainText(account.displayName)
  })

  test('tasks are private to the account that created them', async ({ page, browser }) => {
    await addTask(page, 'Only I can see this')

    // A second, independent browser context registers its own account.
    const otherContext = await browser.newContext()
    const otherPage = await otherContext.newPage()
    await registerAccount(otherPage, newAccount('other'))

    await expect(otherPage.getByTestId('empty-state')).toBeVisible()
    await expect(otherPage.getByText('Only I can see this')).toHaveCount(0)

    await otherContext.close()
  })

  test('created tasks survive a reload', async ({ page }) => {
    await addTask(page, 'Persisted task')

    await page.reload()

    await expect(taskCard(page, 'Persisted task')).toBeVisible()
  })
})
