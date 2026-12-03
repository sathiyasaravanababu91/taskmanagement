import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskCard, isOverdue } from './TaskCard'
import { makeTask } from '../test/factories'

const noop = {
  onStatusChange: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
}

describe('isOverdue', () => {
  const today = new Date('2026-03-10T12:00:00Z')

  it('is true for an open task with a past due date', () => {
    expect(isOverdue(makeTask({ dueDate: '2026-03-09' }), today)).toBe(true)
  })

  it('is false on the due date itself', () => {
    expect(isOverdue(makeTask({ dueDate: '2026-03-10' }), today)).toBe(false)
  })

  it('is false for a future due date', () => {
    expect(isOverdue(makeTask({ dueDate: '2026-03-11' }), today)).toBe(false)
  })

  it('is false without a due date', () => {
    expect(isOverdue(makeTask({ dueDate: null }), today)).toBe(false)
  })

  it('is false for a completed task, however late', () => {
    expect(isOverdue(makeTask({ dueDate: '2020-01-01', status: 'Done' }), today)).toBe(false)
  })
})

describe('TaskCard', () => {
  it('renders the title, status and priority', () => {
    render(
      <TaskCard task={makeTask({ title: 'Ship it', priority: 'High', status: 'InProgress' })} {...noop} />,
    )

    expect(screen.getByRole('heading', { name: 'Ship it' })).toBeInTheDocument()
    // Scoped to the badge: the same labels also appear as <option>s in the status select.
    expect(screen.getByText('In progress', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('High', { selector: 'span' })).toBeInTheDocument()
  })

  it('renders the description when present and omits it otherwise', () => {
    const { unmount } = render(<TaskCard task={makeTask({ description: 'The detail' })} {...noop} />)
    expect(screen.getByText('The detail')).toBeInTheDocument()
    unmount()

    render(<TaskCard task={makeTask({ title: 'No detail', description: null })} {...noop} />)
    expect(screen.queryByText('The detail')).not.toBeInTheDocument()
  })

  it('marks a past-due open task as overdue', () => {
    vi.setSystemTime(new Date('2026-03-10T12:00:00Z'))

    render(<TaskCard task={makeTask({ dueDate: '2026-03-01' })} {...noop} />)

    expect(screen.getByText(/overdue/)).toBeInTheDocument()
  })

  it('shows the assignee name when the Identity service resolved one', () => {
    render(<TaskCard task={makeTask({ assigneeName: 'Grace Hopper' })} {...noop} />)

    expect(screen.getByText(/Grace Hopper/)).toBeInTheDocument()
  })

  it('reports the chosen status through onStatusChange', async () => {
    const onStatusChange = vi.fn()
    const task = makeTask({ title: 'Move me' })
    render(<TaskCard task={task} {...noop} onStatusChange={onStatusChange} />)

    await userEvent.selectOptions(screen.getByLabelText('Status for Move me'), 'Done')

    expect(onStatusChange).toHaveBeenCalledWith('Done')
  })

  it('calls onEdit and onDelete from their buttons', async () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    render(<TaskCard task={makeTask({ title: 'Act on me' })} {...noop} onEdit={onEdit} onDelete={onDelete} />)

    await userEvent.click(screen.getByRole('button', { name: 'Edit Act on me' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete Act on me' }))

    expect(onEdit).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('disables its controls while a mutation is in flight', () => {
    render(<TaskCard task={makeTask({ title: 'Busy' })} isBusy {...noop} />)

    expect(screen.getByLabelText('Status for Busy')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Edit Busy' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete Busy' })).toBeDisabled()
  })
})
