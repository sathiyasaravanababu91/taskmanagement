import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskForm } from './TaskForm'
import { makeTask, makeUser } from '../test/factories'

describe('TaskForm', () => {
  it('submits the trimmed title with the default priority', async () => {
    const onSubmit = vi.fn()
    render(<TaskForm users={[]} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Title'), '  Write the report  ')
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Write the report', priority: 'Medium' }),
    )
  })

  it('blocks submission and shows an error when the title is blank', async () => {
    const onSubmit = vi.fn()
    render(<TaskForm users={[]} onSubmit={onSubmit} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required.')
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true')
  })

  it('clears the error once a valid title is submitted', async () => {
    const onSubmit = vi.fn()
    render(<TaskForm users={[]} onSubmit={onSubmit} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))
    await userEvent.type(screen.getByLabelText('Title'), 'Now valid')
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(onSubmit).toHaveBeenCalledOnce()
    expect(screen.queryByText('Title is required.')).not.toBeInTheDocument()
  })

  it('resets the fields after creating a task', async () => {
    render(<TaskForm users={[]} onSubmit={vi.fn()} />)

    const title = screen.getByLabelText('Title')
    await userEvent.type(title, 'Transient')
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(title).toHaveValue('')
  })

  it('submits every optional field that was filled in', async () => {
    const onSubmit = vi.fn()
    const user = makeUser({ id: 'user-7', displayName: 'Grace Hopper' })
    render(<TaskForm users={[user]} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Title'), 'Full task')
    await userEvent.type(screen.getByLabelText('Description'), 'All the detail')
    await userEvent.selectOptions(screen.getByLabelText('Priority'), 'High')
    await userEvent.type(screen.getByLabelText('Due date'), '2026-04-01')
    await userEvent.selectOptions(screen.getByLabelText('Assignee'), 'user-7')
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }))

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Full task',
      description: 'All the detail',
      status: 'Todo',
      priority: 'High',
      dueDate: '2026-04-01',
      assigneeId: 'user-7',
    })
  })

  it('hides the status field when creating a task', () => {
    render(<TaskForm users={[]} onSubmit={vi.fn()} />)

    expect(screen.queryByLabelText('Status')).not.toBeInTheDocument()
  })

  describe('in edit mode', () => {
    const task = makeTask({
      title: 'Existing task',
      description: 'Existing detail',
      status: 'InProgress',
      priority: 'High',
      dueDate: '2026-05-05',
    })

    it('pre-fills the form from the task', () => {
      render(<TaskForm task={task} users={[]} onSubmit={vi.fn()} />)

      expect(screen.getByLabelText('Title')).toHaveValue('Existing task')
      expect(screen.getByLabelText('Description')).toHaveValue('Existing detail')
      expect(screen.getByLabelText('Status')).toHaveValue('InProgress')
      expect(screen.getByLabelText('Priority')).toHaveValue('High')
      expect(screen.getByLabelText('Due date')).toHaveValue('2026-05-05')
    })

    it('lets the status be changed and submits it', async () => {
      const onSubmit = vi.fn()
      render(<TaskForm task={task} users={[]} onSubmit={onSubmit} />)

      await userEvent.selectOptions(screen.getByLabelText('Status'), 'Done')
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ status: 'Done' }))
    })

    it('keeps the entered values after submitting', async () => {
      render(<TaskForm task={task} users={[]} onSubmit={vi.fn()} />)

      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      expect(screen.getByLabelText('Title')).toHaveValue('Existing task')
    })

    it('calls onCancel from the cancel button', async () => {
      const onCancel = vi.fn()
      render(<TaskForm task={task} users={[]} onSubmit={vi.fn()} onCancel={onCancel} />)

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(onCancel).toHaveBeenCalledOnce()
    })

    it('re-initialises when a different task is passed in', () => {
      const { rerender } = render(<TaskForm task={task} users={[]} onSubmit={vi.fn()} />)

      rerender(
        <TaskForm task={makeTask({ title: 'Another task' })} users={[]} onSubmit={vi.fn()} />,
      )

      expect(screen.getByLabelText('Title')).toHaveValue('Another task')
    })
  })

  it('shows a server-side error and disables the button while submitting', () => {
    render(
      <TaskForm users={[]} onSubmit={vi.fn()} isSubmitting error="The assigned user does not exist." />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('The assigned user does not exist.')
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })
})
