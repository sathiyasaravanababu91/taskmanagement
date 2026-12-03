import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

function renderDialog(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()

  render(
    <ConfirmDialog
      open
      title="Delete task?"
      confirmLabel="Delete"
      cancelLabel="Cancel"
      confirmVariant="danger"
      pendingLabel="Deleting…"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    >
      {props.children ?? 'Body text'}
    </ConfirmDialog>,
  )

  return { onConfirm, onCancel }
}

/** Hosts a trigger button and the dialog so focus restoration can be observed. */
function Host() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <main data-testid="behind">
        <button onClick={() => setOpen(true)}>Open</button>
      </main>
      <ConfirmDialog
        open={open}
        title="Delete task?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        confirmVariant="danger"
        pendingLabel="Deleting…"
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      >
        Body text
      </ConfirmDialog>
    </div>
  )
}

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exposes dialog semantics labelled and described by its content (AC9)', () => {
    renderDialog()

    const dialog = screen.getByRole('dialog', { name: 'Delete task?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('Body text')
    expect(screen.getByRole('heading', { level: 2, name: 'Delete task?' })).toBeInTheDocument()
  })

  it('makes content behind the dialog inert, then restores it (AC9)', async () => {
    render(<Host />)
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))

    expect(screen.getByTestId('behind').closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByTestId('behind').closest('[inert]')).toBeNull()
  })

  it('calls onCancel on Escape (AC4)', async () => {
    const { onCancel, onConfirm } = renderDialog()

    await userEvent.keyboard('{Escape}')

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('calls onCancel on backdrop click but not on clicks inside the dialog (AC5)', async () => {
    const { onCancel } = renderDialog()

    await userEvent.click(screen.getByText('Body text'))
    expect(onCancel).not.toHaveBeenCalled()

    await userEvent.click(screen.getByTestId('confirm-backdrop'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('does not cancel when a press starts inside and ends on the backdrop', async () => {
    const { onCancel } = renderDialog()

    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: screen.getByText('Body text') },
      { keys: '[/MouseLeft]', target: screen.getByTestId('confirm-backdrop') },
    ])

    expect(onCancel).not.toHaveBeenCalled()
  })

  it('cannot be dismissed while pending, and the buttons are disabled (AC7)', async () => {
    const { onCancel, onConfirm } = renderDialog({ isPending: true })

    const confirm = screen.getByRole('button', { name: 'Deleting…' })
    expect(confirm).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    await userEvent.click(confirm)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('confirm-backdrop'))

    expect(onCancel).not.toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('focuses Cancel when opened (AC8)', () => {
    renderDialog()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('cycles Tab and Shift+Tab only between Cancel and Delete (AC8)', async () => {
    renderDialog()
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    const confirm = screen.getByRole('button', { name: 'Delete' })

    await userEvent.tab()
    expect(confirm).toHaveFocus()
    await userEvent.tab()
    expect(cancel).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(confirm).toHaveFocus()
  })

  it.each([
    ['Cancel', () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['backdrop', () => userEvent.click(screen.getByTestId('confirm-backdrop'))],
  ])('returns focus to the opener after closing by %s (AC8)', async (_name, close) => {
    render(<Host />)
    const opener = screen.getByRole('button', { name: 'Open' })

    await userEvent.click(opener)
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await close()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('renders markup-like content as literal text (AC11)', () => {
    renderDialog({ children: '<img src>' })

    expect(screen.getByText('<img src>')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
  })

  it('shows an error inside the dialog with role="alert"', () => {
    renderDialog({ error: 'Nope.' })
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'))
    expect(screen.getByRole('alert')).toHaveTextContent('Nope.')
  })

  it('uses custom labels and variant, and confirms on click (AC12)', async () => {
    const { onConfirm } = renderDialog({
      title: 'Discard draft?',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      confirmVariant: 'primary',
    })

    expect(screen.getByRole('heading', { name: 'Discard draft?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeInTheDocument()
    const confirm = screen.getByRole('button', { name: 'Discard' })
    expect(confirm.className).toContain('bg-indigo-600')

    await userEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('applies the danger style for the danger variant', () => {
    renderDialog()
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('rose')
  })
})
