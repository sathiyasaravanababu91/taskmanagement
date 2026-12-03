import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, ErrorMessage, type ButtonVariant } from './ui'

interface ConfirmDialogProps {
  open: boolean
  title: string
  /** The body text; it becomes the dialog's accessible description. */
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  confirmVariant: ButtonVariant
  isPending?: boolean
  pendingLabel: string
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * A generic modal confirmation. It knows nothing about what is being confirmed:
 * the caller owns the open/pending/error state and supplies every string.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  confirmVariant,
  isPending = false,
  pendingLabel,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId()
  const bodyId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const pressStartedOnBackdrop = useRef(false)

  // Held in refs so the effects below do not re-run (and re-steal focus) when the
  // parent re-renders with new callbacks or a new pending state.
  const pendingRef = useRef(isPending)
  const onCancelRef = useRef(onCancel)
  useLayoutEffect(() => {
    pendingRef.current = isPending
    onCancelRef.current = onCancel
  })

  // Focus management, background inertness and Escape, for as long as the dialog is open.
  useLayoutEffect(() => {
    if (!open) return

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    if (dialog === null) return

    const root = dialog.closest('[data-confirm-dialog-root]')
    const inerted: Element[] = []
    for (const child of Array.from(document.body.children)) {
      if (child !== root && !child.hasAttribute('inert')) {
        child.setAttribute('inert', '')
        inerted.push(child)
      }
    }

    cancelRef.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!pendingRef.current) onCancelRef.current()
        return
      }

      if (event.key !== 'Tab' || dialog === null) return

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (!dialog.contains(active) || (event.shiftKey && (active === first || active === dialog))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      for (const element of inerted) element.removeAttribute('inert')
      if (opener?.isConnected) opener.focus()
    }
  }, [open])

  // Disabling the focused button drops focus to <body>; keep it inside the dialog.
  useEffect(() => {
    if (isPending && !dialogRef.current?.contains(document.activeElement)) {
      dialogRef.current?.focus()
    }
  }, [isPending])

  if (!open) return null

  return createPortal(
    <div data-confirm-dialog-root="">
      <div
        data-testid="confirm-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        onMouseDown={(event) => {
          pressStartedOnBackdrop.current = event.target === event.currentTarget
        }}
        onClick={(event) => {
          const startedHere = pressStartedOnBackdrop.current
          pressStartedOnBackdrop.current = false
          if (event.target === event.currentTarget && startedHere && !isPending) onCancel()
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          tabIndex={-1}
          className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xl focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>

          <div id={bodyId} className="text-sm text-slate-600 dark:text-slate-400">
            {children}
          </div>

          <ErrorMessage>{error}</ErrorMessage>

          <div className="flex justify-end gap-2">
            <Button ref={cancelRef} variant="secondary" disabled={isPending} onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button variant={confirmVariant} disabled={isPending} onClick={onConfirm}>
              {isPending ? pendingLabel : confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
