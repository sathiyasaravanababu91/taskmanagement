import { useEffect, useRef, useState } from 'react'
import type { Task, TaskFilters as Filters, TaskStatus } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SummaryBar } from '../components/SummaryBar'
import { TaskCard } from '../components/TaskCard'
import { TaskFilters } from '../components/TaskFilters'
import { TaskForm, type TaskFormValues } from '../components/TaskForm'
import { Button, Card, ErrorMessage, Spinner } from '../components/ui'
import {
  useChangeTaskStatus,
  useCreateTask,
  useDeleteTask,
  useTaskSummary,
  useTasks,
  useUpdateTask,
  useUsers,
} from '../hooks/useTasks'

function errorText(error: unknown): string | null {
  if (error === null || error === undefined) return null
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export function TasksPage() {
  const { user, logout } = useAuth()
  const [filters, setFilters] = useState<Filters>({ status: '', priority: '', search: '' })
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  // A snapshot, so the dialog survives a background refetch that drops the card.
  const [taskPendingDelete, setTaskPendingDelete] = useState<Task | null>(null)
  const focusListAfterDelete = useRef(false)
  const tasksSectionRef = useRef<HTMLElement>(null)

  const tasksQuery = useTasks(filters)
  const summaryQuery = useTaskSummary()

  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const changeStatus = useChangeTaskStatus()
  const deleteTask = useDeleteTask()

  // The assignee list comes from the Identity service. An outage there must not
  // block task management, so a failed query collapses to an empty picker.
  const usersQuery = useUsers()
  const users = usersQuery.data ?? []

  function handleCreate(values: TaskFormValues) {
    createTask.mutate({
      title: values.title,
      description: values.description || null,
      priority: values.priority,
      dueDate: values.dueDate || null,
      assigneeId: values.assigneeId || null,
    })
  }

  function handleUpdate(values: TaskFormValues) {
    if (editingTask === null) return

    updateTask.mutate(
      {
        id: editingTask.id,
        input: {
          title: values.title,
          description: values.description || null,
          status: values.status,
          priority: values.priority,
          dueDate: values.dueDate || null,
          assigneeId: values.assigneeId || null,
        },
      },
      { onSuccess: () => setEditingTask(null) },
    )
  }

  function handleStatusChange(task: Task, status: TaskStatus) {
    if (status !== task.status) changeStatus.mutate({ id: task.id, status })
  }

  function handleConfirmDelete() {
    if (taskPendingDelete === null || deleteTask.isPending) return

    deleteTask.mutate(taskPendingDelete.id, {
      onSuccess: () => {
        setTaskPendingDelete(null)
        focusListAfterDelete.current = true
      },
    })
  }

  function handleCancelDelete() {
    setTaskPendingDelete(null)
    deleteTask.reset()
  }

  const tasks = tasksQuery.data ?? []

  // The "Delete <title>" button that opened the dialog is gone once its task is deleted,
  // so focus would fall to <body>; park it on the task list instead.
  useEffect(() => {
    if (!focusListAfterDelete.current) return
    if (document.activeElement === null || document.activeElement === document.body) {
      tasksSectionRef.current?.focus()
      focusListAfterDelete.current = false
    }
  })

  const mutationError =
    errorText(createTask.error) ??
    errorText(changeStatus.error) ??
    errorText(tasksQuery.error)

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <h1 className="text-lg font-semibold">Task Manager</h1>

          <div className="flex items-center gap-3 text-sm">
            <span data-testid="current-user" className="text-slate-600 dark:text-slate-400">
              {user?.displayName}
            </span>
            <Button variant="secondary" onClick={logout}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        {summaryQuery.data && <SummaryBar summary={summaryQuery.data} />}

        <Card>
          <h2 className="mb-4 text-base font-semibold">New task</h2>
          <TaskForm
            users={users}
            isSubmitting={createTask.isPending}
            error={errorText(createTask.error)}
            onSubmit={handleCreate}
          />
        </Card>

        <Card>
          <TaskFilters filters={filters} onChange={setFilters} />
        </Card>

        {editingTask && (
          <Card>
            <h2 className="mb-4 text-base font-semibold">Edit task</h2>
            <TaskForm
              task={editingTask}
              users={users}
              isSubmitting={updateTask.isPending}
              error={errorText(updateTask.error)}
              onSubmit={handleUpdate}
              onCancel={() => setEditingTask(null)}
            />
          </Card>
        )}

        <section
          ref={tasksSectionRef}
          aria-label="Tasks"
          tabIndex={-1}
          className="space-y-3 focus:outline-none"
        >
          {tasksQuery.isPending && <Spinner label="Loading tasks" />}

          <ErrorMessage>{mutationError}</ErrorMessage>

          {!tasksQuery.isPending && tasks.length === 0 && (
            <Card>
              <p data-testid="empty-state" className="text-sm text-slate-600 dark:text-slate-400">
                No tasks match the current filters.
              </p>
            </Card>
          )}

          <ul className="space-y-3">
            {tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                isBusy={
                  (changeStatus.isPending && changeStatus.variables?.id === task.id) ||
                  (deleteTask.isPending && deleteTask.variables === task.id)
                }
                onStatusChange={(status) => handleStatusChange(task, status)}
                onEdit={() => setEditingTask(task)}
                onDelete={() => {
                  deleteTask.reset()
                  setTaskPendingDelete(task)
                }}
              />
            ))}
          </ul>
        </section>
      </main>

      <ConfirmDialog
        open={taskPendingDelete !== null}
        title="Delete task?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        confirmVariant="danger"
        pendingLabel="Deleting…"
        isPending={deleteTask.isPending}
        error={errorText(deleteTask.error)}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
      >
        “<strong>{taskPendingDelete?.title}</strong>” will be permanently deleted. This cannot be
        undone.
      </ConfirmDialog>
    </div>
  )
}
