import { buildQuery, request } from './client'
import type {
  AuthResponse,
  CreateTaskInput,
  Task,
  TaskFilters,
  TaskStatus,
  TaskSummary,
  UpdateTaskInput,
  User,
} from './types'

export const authApi = {
  register: (email: string, displayName: string, password: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: { email, displayName, password },
      authenticated: false,
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
      authenticated: false,
    }),

  me: () => request<User>('/auth/me'),
}

export const usersApi = {
  list: () => request<User[]>('/users'),
}

export const tasksApi = {
  list: (filters: TaskFilters = {}) =>
    request<Task[]>(
      `/tasks${buildQuery({
        status: filters.status || undefined,
        priority: filters.priority || undefined,
        search: filters.search?.trim() || undefined,
      })}`,
    ),

  summary: () => request<TaskSummary>('/tasks/summary'),

  create: (input: CreateTaskInput) => request<Task>('/tasks', { method: 'POST', body: input }),

  update: (id: string, input: UpdateTaskInput) =>
    request<Task>(`/tasks/${id}`, { method: 'PUT', body: input }),

  changeStatus: (id: string, status: TaskStatus) =>
    request<Task>(`/tasks/${id}/status`, { method: 'PATCH', body: { status } }),

  remove: (id: string) => request<void>(`/tasks/${id}`, { method: 'DELETE' }),
}
