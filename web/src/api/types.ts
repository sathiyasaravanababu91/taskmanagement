export type TaskStatus = 'Todo' | 'InProgress' | 'Done'
export type TaskPriority = 'Low' | 'Medium' | 'High'

export const TASK_STATUSES: TaskStatus[] = ['Todo', 'InProgress', 'Done']
export const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High']

export const STATUS_LABELS: Record<TaskStatus, string> = {
  Todo: 'To do',
  InProgress: 'In progress',
  Done: 'Done',
}

export interface User {
  id: string
  email: string
  displayName: string
}

export interface AuthResponse {
  accessToken: string
  expiresAt: string
  user: User
}

export interface Task {
  id: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  dueDate: string | null
  ownerId: string
  assigneeId: string | null
  assigneeName: string | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface TaskSummary {
  total: number
  todo: number
  inProgress: number
  done: number
  overdue: number
}

export interface CreateTaskInput {
  title: string
  description?: string | null
  priority?: TaskPriority
  dueDate?: string | null
  assigneeId?: string | null
}

export interface UpdateTaskInput {
  title: string
  description?: string | null
  status: TaskStatus
  priority: TaskPriority
  dueDate?: string | null
  assigneeId?: string | null
}

export interface TaskFilters {
  status?: TaskStatus | ''
  priority?: TaskPriority | ''
  search?: string
}
