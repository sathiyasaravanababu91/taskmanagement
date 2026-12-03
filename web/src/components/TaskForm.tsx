import { useEffect, useState } from 'react'
import {
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type User,
} from '../api/types'
import { Button, ErrorMessage, Label, Select, TextArea, TextInput } from './ui'

export interface TaskFormValues {
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  dueDate: string
  assigneeId: string
}

interface TaskFormProps {
  /** Provide a task to edit it; omit to create a new one. */
  task?: Task
  users: User[]
  isSubmitting?: boolean
  error?: string | null
  onSubmit: (values: TaskFormValues) => void
  onCancel?: () => void
}

function initialValues(task?: Task): TaskFormValues {
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    status: task?.status ?? 'Todo',
    priority: task?.priority ?? 'Medium',
    dueDate: task?.dueDate ?? '',
    assigneeId: task?.assigneeId ?? '',
  }
}

export function TaskForm({
  task,
  users,
  isSubmitting = false,
  error,
  onSubmit,
  onCancel,
}: TaskFormProps) {
  const [values, setValues] = useState<TaskFormValues>(() => initialValues(task))
  const [titleError, setTitleError] = useState<string | null>(null)

  // Reset when switching which task is being edited.
  useEffect(() => {
    setValues(initialValues(task))
    setTitleError(null)
  }, [task])

  const isEditing = task !== undefined
  const idPrefix = isEditing ? `edit-${task.id}` : 'new'

  function update<K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (values.title.trim() === '') {
      setTitleError('Title is required.')
      return
    }

    setTitleError(null)
    onSubmit({ ...values, title: values.title.trim() })

    if (!isEditing) setValues(initialValues())
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <Label htmlFor={`${idPrefix}-title`}>Title</Label>
        <TextInput
          id={`${idPrefix}-title`}
          value={values.title}
          placeholder="What needs doing?"
          maxLength={200}
          aria-invalid={titleError !== null}
          aria-describedby={titleError ? `${idPrefix}-title-error` : undefined}
          onChange={(event) => update('title', event.target.value)}
        />
        {titleError && (
          <p
            id={`${idPrefix}-title-error`}
            role="alert"
            className="mt-1 text-sm text-rose-600 dark:text-rose-400"
          >
            {titleError}
          </p>
        )}
      </div>

      <div>
        <Label htmlFor={`${idPrefix}-description`}>Description</Label>
        <TextArea
          id={`${idPrefix}-description`}
          value={values.description}
          rows={2}
          placeholder="Optional detail"
          onChange={(event) => update('description', event.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isEditing && (
          <div>
            <Label htmlFor={`${idPrefix}-status`}>Status</Label>
            <Select
              id={`${idPrefix}-status`}
              value={values.status}
              onChange={(event) => update('status', event.target.value as TaskStatus)}
            >
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <Label htmlFor={`${idPrefix}-priority`}>Priority</Label>
          <Select
            id={`${idPrefix}-priority`}
            value={values.priority}
            onChange={(event) => update('priority', event.target.value as TaskPriority)}
          >
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-due`}>Due date</Label>
          <TextInput
            id={`${idPrefix}-due`}
            type="date"
            value={values.dueDate}
            onChange={(event) => update('dueDate', event.target.value)}
          />
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-assignee`}>Assignee</Label>
          <Select
            id={`${idPrefix}-assignee`}
            value={values.assigneeId}
            onChange={(event) => update('assigneeId', event.target.value)}
          >
            <option value="">Unassigned</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <ErrorMessage>{error}</ErrorMessage>

      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : isEditing ? 'Save changes' : 'Add task'}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
