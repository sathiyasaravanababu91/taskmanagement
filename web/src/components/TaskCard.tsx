import { STATUS_LABELS, type Task, type TaskPriority, type TaskStatus } from '../api/types'
import { Button, Select } from './ui'

const priorityStyles: Record<TaskPriority, string> = {
  Low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Medium: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  High: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
}

const statusStyles: Record<TaskStatus, string> = {
  Todo: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  InProgress: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  Done: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
}

/** True when an unfinished task's due date has already passed. */
export function isOverdue(task: Task, today = new Date()): boolean {
  if (task.dueDate === null || task.status === 'Done') return false

  const iso = today.toISOString().slice(0, 10)
  return task.dueDate < iso
}

function formatDueDate(dueDate: string): string {
  const date = new Date(`${dueDate}T00:00:00Z`)

  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

interface TaskCardProps {
  task: Task
  isBusy?: boolean
  onStatusChange: (status: TaskStatus) => void
  onEdit: () => void
  onDelete: () => void
}

export function TaskCard({ task, isBusy = false, onStatusChange, onEdit, onDelete }: TaskCardProps) {
  const overdue = isOverdue(task)

  return (
    <li
      data-testid="task-card"
      data-task-id={task.id}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3
            className={`font-medium break-words ${
              task.status === 'Done' ? 'text-slate-400 line-through dark:text-slate-500' : ''
            }`}
          >
            {task.title}
          </h3>

          {task.description && (
            <p className="mt-1 text-sm break-words text-slate-600 dark:text-slate-400">
              {task.description}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full px-2 py-0.5 font-medium ${statusStyles[task.status]}`}>
              {STATUS_LABELS[task.status]}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${priorityStyles[task.priority]}`}
            >
              {task.priority}
            </span>

            {task.dueDate && (
              <span
                className={
                  overdue
                    ? 'font-medium text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Due {formatDueDate(task.dueDate)}
                {overdue && ' · overdue'}
              </span>
            )}

            {task.assigneeName && (
              <span className="text-slate-500 dark:text-slate-400">· {task.assigneeName}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Select
            aria-label={`Status for ${task.title}`}
            value={task.status}
            disabled={isBusy}
            className="w-auto"
            onChange={(event) => onStatusChange(event.target.value as TaskStatus)}
          >
            {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Select>

          <Button
            variant="secondary"
            aria-label={`Edit ${task.title}`}
            disabled={isBusy}
            onClick={onEdit}
          >
            Edit
          </Button>

          <Button
            variant="danger"
            aria-label={`Delete ${task.title}`}
            disabled={isBusy}
            onClick={onDelete}
          >
            Delete
          </Button>
        </div>
      </div>
    </li>
  )
}
