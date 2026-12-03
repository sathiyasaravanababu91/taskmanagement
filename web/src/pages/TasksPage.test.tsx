import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TasksPage } from './TasksPage'
import { tokenStore } from '../api/client'
import { installFakeGateway } from '../test/fakeGateway'
import { makeTask, makeUser } from '../test/factories'
import { renderWithProviders } from '../test/renderApp'

const me = makeUser({ id: 'owner-1', displayName: 'Ada Lovelace' })

function setup(tasks = [makeTask({ title: 'Write the report' })]) {
  const gateway = installFakeGateway({ tasks, users: [me], me })
  const rendered = renderWithProviders(<TasksPage />, { route: '/tasks' })
  return { ...gateway, ...rendered }
}

describe('TasksPage', () => {
  beforeEach(() => {
    tokenStore.set('a-valid-token')
  })

  it('shows the signed-in user and their tasks', async () => {
    setup([makeTask({ title: 'Write the report' }), makeTask({ title: 'Review the PR' })])

    expect(await screen.findByText('Write the report')).toBeInTheDocument()
    expect(screen.getByText('Review the PR')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('current-user')).toHaveTextContent('Ada Lovelace'))
  })

  it('renders the summary counters from the Tasks service', async () => {
    setup([makeTask({ status: 'Todo' }), makeTask({ status: 'Done' })])

    await waitFor(() => expect(screen.getByTestId('summary-total')).toHaveTextContent('2'))
    expect(screen.getByTestId('summary-todo')).toHaveTextContent('1')
    expect(screen.getByTestId('summary-done')).toHaveTextContent('1')
  })

  it('shows the empty state when there are no tasks', async () => {
    setup([])

    expect(await screen.findByTestId('empty-state')).toBeInTheDocument()
  })

  it('creates a task and shows it in the list', async () => {
    const { calls } = setup([])
    await screen.findByTestId('empty-state')

    await userEvent.type(screen.getByLabelText('Title'), 'Deploy the gateway')
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(await screen.findByText('Deploy the gateway')).toBeInTheDocument()
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'POST',
        url: '/api/tasks',
        body: expect.objectContaining({ title: 'Deploy the gateway' }),
      }),
    )
  })

  it('sends the chosen status and refreshes the list', async () => {
    const { calls } = setup([makeTask({ id: 'task-9', title: 'Finish me' })])
    await screen.findByText('Finish me')

    await userEvent.selectOptions(screen.getByLabelText('Status for Finish me'), 'Done')

    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'PATCH',
          url: '/api/tasks/task-9/status',
          body: { status: 'Done' },
        }),
      ),
    )
  })

  describe('deleting a task', () => {
    const deleteCalls = (calls: { method: string }[]) =>
      calls.filter((call) => call.method === 'DELETE')
    const dialog = () => screen.getByRole('dialog', { name: 'Delete task?' })
    const confirmButton = () => within(dialog()).getByRole('button', { name: /^Delet(e|ing…)$/ })
    const cancelButton = () => within(dialog()).getByRole('button', { name: 'Cancel' })

    it('asks for confirmation before deleting, without sending a request (AC1)', async () => {
      const { calls } = setup([makeTask({ id: 'task-3', title: 'Write the report' })])
      await screen.findByText('Write the report')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Write the report' }))

      expect(dialog()).toHaveAccessibleDescription(/Write the report.*cannot be undone/)
      expect(screen.getByText('Write the report', { selector: 'li *' })).toBeInTheDocument()
      expect(deleteCalls(calls)).toHaveLength(0)
    })

    it('deletes the task and updates the counters once confirmed (AC2)', async () => {
      const { calls } = setup([
        makeTask({ id: 'task-3', title: 'Delete me' }),
        makeTask({ id: 'task-4', title: 'Keep me' }),
      ])
      await screen.findByText('Delete me')
      await waitFor(() => expect(screen.getByTestId('summary-total')).toHaveTextContent('2'))

      await userEvent.click(screen.getByRole('button', { name: 'Delete Delete me' }))
      await userEvent.click(confirmButton())

      await waitFor(() => expect(screen.queryByText('Delete me')).not.toBeInTheDocument())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(deleteCalls(calls)).toEqual([
        expect.objectContaining({ method: 'DELETE', url: '/api/tasks/task-3' }),
      ])
      await waitFor(() => expect(screen.getByTestId('summary-total')).toHaveTextContent('1'))
      expect(screen.getByTestId('summary-todo')).toHaveTextContent('1')
    })

    it('leaves the task alone when cancelled (AC3)', async () => {
      const { calls } = setup([makeTask({ title: 'Write the report' })])
      await screen.findByText('Write the report')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Write the report' }))
      await userEvent.click(cancelButton())

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('Write the report')).toBeInTheDocument()
      expect(deleteCalls(calls)).toHaveLength(0)
      expect(screen.getByRole('button', { name: 'Delete Write the report' })).toHaveFocus()
    })

    it('shows the server error inside the dialog only, and re-enables the buttons (AC6, AC13)', async () => {
      const { state } = setup([makeTask({ title: 'Write the report' })])
      state.deleteFailure = { status: 409, detail: 'Task is locked by another process.' }
      await screen.findByText('Write the report')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Write the report' }))
      await userEvent.click(confirmButton())

      const alert = await within(dialog()).findByRole('alert')
      expect(alert).toHaveTextContent('Task is locked by another process.')
      expect(screen.getAllByText('Task is locked by another process.')).toHaveLength(1)
      expect(screen.getByText('Write the report', { selector: 'li *' })).toBeInTheDocument()
      expect(confirmButton()).toBeEnabled()
      expect(cancelButton()).toBeEnabled()

      // A stale error must not greet the user when the dialog is reopened.
      await userEvent.click(cancelButton())
      await userEvent.click(screen.getByRole('button', { name: 'Delete Write the report' }))
      expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
    })

    it('sends one request for a double click and locks the dialog while in flight (AC7)', async () => {
      let release: () => void = () => {}
      const { calls, state } = setup([makeTask({ title: 'Write the report' })])
      state.holdDelete = new Promise<void>((resolve) => {
        release = resolve
      })
      await screen.findByText('Write the report')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Write the report' }))
      await userEvent.dblClick(confirmButton())

      await waitFor(() => expect(confirmButton()).toHaveTextContent('Deleting…'))
      expect(confirmButton()).toBeDisabled()
      await userEvent.keyboard('{Escape}')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(deleteCalls(calls)).toHaveLength(1)

      release()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(deleteCalls(calls)).toHaveLength(1)
    })

    it('deletes only the task whose dialog was confirmed (AC10)', async () => {
      const { calls } = setup([
        makeTask({ id: 'alpha', title: 'Alpha' }),
        makeTask({ id: 'beta', title: 'Beta' }),
      ])
      await screen.findByText('Beta')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Beta' }))
      await userEvent.click(confirmButton())

      await waitFor(() => expect(screen.queryByText('Beta')).not.toBeInTheDocument())
      expect(screen.getByText('Alpha')).toBeInTheDocument()
      expect(deleteCalls(calls)).toEqual([expect.objectContaining({ url: '/api/tasks/beta' })])
    })

    it('shows a markup-like title as literal text (AC11)', async () => {
      setup([makeTask({ title: '<img src>' })])
      await screen.findByText('<img src>')

      await userEvent.click(screen.getByRole('button', { name: 'Delete <img src>' }))

      expect(within(dialog()).getByText('<img src>')).toBeInTheDocument()
      expect(document.querySelector('img')).toBeNull()
    })

    it('moves focus to the task list when the opener button is gone after deleting (AC8)', async () => {
      setup([makeTask({ title: 'Delete me' })])
      await screen.findByText('Delete me')

      await userEvent.click(screen.getByRole('button', { name: 'Delete Delete me' }))
      await userEvent.click(confirmButton())

      await waitFor(() => expect(screen.getByRole('region', { name: 'Tasks' })).toHaveFocus())
    })
  })

  it('filters by search term through the gateway', async () => {
    setup([makeTask({ title: 'Write the report' }), makeTask({ title: 'Review the PR' })])
    await screen.findByText('Write the report')

    await userEvent.type(screen.getByLabelText('Search'), 'report')

    await waitFor(() => expect(screen.queryByText('Review the PR')).not.toBeInTheDocument())
    expect(screen.getByText('Write the report')).toBeInTheDocument()
  })

  it('filters by status through the gateway', async () => {
    setup([
      makeTask({ title: 'Still open', status: 'Todo' }),
      makeTask({ title: 'Already closed', status: 'Done' }),
    ])
    await screen.findByText('Still open')

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Done')

    await waitFor(() => expect(screen.getByText('Already closed')).toBeInTheDocument())
    expect(screen.queryByText('Still open')).not.toBeInTheDocument()
  })

  it('opens the edit form pre-filled with the task', async () => {
    setup([makeTask({ title: 'Edit me', priority: 'High' })])
    await screen.findByText('Edit me')

    await userEvent.click(screen.getByRole('button', { name: 'Edit Edit me' }))

    const editCard = screen.getByText('Edit task').closest('div')!
    expect(within(editCard).getByLabelText('Title')).toHaveValue('Edit me')
    expect(within(editCard).getByLabelText('Priority')).toHaveValue('High')
  })

  it('closes the edit form when cancelled', async () => {
    setup([makeTask({ title: 'Edit me' })])
    await screen.findByText('Edit me')

    await userEvent.click(screen.getByRole('button', { name: 'Edit Edit me' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Edit task')).not.toBeInTheDocument()
  })

  it('offers the Identity service users as assignees', async () => {
    setup([])
    await screen.findByTestId('empty-state')

    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Ada Lovelace' })).toBeInTheDocument(),
    )
  })

  it('clears the stored token on sign out', async () => {
    setup()
    await screen.findByText('Write the report')

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(tokenStore.get()).toBeNull()
  })
})
