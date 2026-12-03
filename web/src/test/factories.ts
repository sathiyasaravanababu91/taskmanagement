import type { Task, TaskSummary, User } from '../api/types'

let counter = 0

export function makeTask(overrides: Partial<Task> = {}): Task {
  counter += 1

  return {
    id: `task-${counter}`,
    title: `Task ${counter}`,
    description: null,
    status: 'Todo',
    priority: 'Medium',
    dueDate: null,
    ownerId: 'owner-1',
    assigneeId: null,
    assigneeName: null,
    createdAt: '2026-03-10T09:00:00+00:00',
    updatedAt: '2026-03-10T09:00:00+00:00',
    completedAt: null,
    ...overrides,
  }
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'ada@example.com',
    displayName: 'Ada Lovelace',
    ...overrides,
  }
}

export function makeSummary(overrides: Partial<TaskSummary> = {}): TaskSummary {
  return { total: 0, todo: 0, inProgress: 0, done: 0, overdue: 0, ...overrides }
}
