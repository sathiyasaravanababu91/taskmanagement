import { vi } from 'vitest'
import type { Task, TaskStatus, User } from '../api/types'
import { makeSummary } from './factories'

interface FakeGatewayState {
  tasks: Task[]
  users: User[]
  me: User
  /** When set, DELETE /tasks/{id} answers with this problem document instead of deleting. */
  deleteFailure?: { status: number; detail: string }
  /** When set, DELETE /tasks/{id} waits for this promise, keeping the request in flight. */
  holdDelete?: Promise<void>
}

/**
 * Minimal in-memory stand-in for the gateway, installed over `fetch`.
 * Lets page-level tests exercise the real hooks and client code without a server.
 */
export function installFakeGateway(state: FakeGatewayState) {
  const calls: { method: string; url: string; body?: unknown }[] = []

  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString()
    const method = init?.method ?? 'GET'
    const body = init?.body === undefined ? undefined : JSON.parse(init.body as string)
    calls.push({ method, url, body })

    const [path, query = ''] = url.replace('/api', '').split('?')
    const params = new URLSearchParams(query)

    if (path === '/auth/me') return json(state.me)
    if (path === '/users') return json(state.users)

    if (path === '/tasks/summary') {
      return json(
        makeSummary({
          total: state.tasks.length,
          todo: state.tasks.filter((t) => t.status === 'Todo').length,
          inProgress: state.tasks.filter((t) => t.status === 'InProgress').length,
          done: state.tasks.filter((t) => t.status === 'Done').length,
        }),
      )
    }

    if (path === '/tasks' && method === 'GET') {
      const status = params.get('status')
      const search = params.get('search')?.toLowerCase()

      return json(
        state.tasks.filter(
          (task) =>
            (status === null || task.status === status) &&
            (search === undefined || task.title.toLowerCase().includes(search)),
        ),
      )
    }

    if (path === '/tasks' && method === 'POST') {
      const input = body as { title: string; priority?: string }
      const created: Task = {
        id: `task-${state.tasks.length + 1}`,
        title: input.title,
        description: null,
        status: 'Todo',
        priority: (input.priority as Task['priority']) ?? 'Medium',
        dueDate: null,
        ownerId: state.me.id,
        assigneeId: null,
        assigneeName: null,
        createdAt: '2026-03-10T09:00:00+00:00',
        updatedAt: '2026-03-10T09:00:00+00:00',
        completedAt: null,
      }
      state.tasks = [created, ...state.tasks]
      return json(created, 201)
    }

    const statusMatch = /^\/tasks\/([^/]+)\/status$/.exec(path)
    if (statusMatch !== null && method === 'PATCH') {
      const status = (body as { status: TaskStatus }).status
      state.tasks = state.tasks.map((task) =>
        task.id === statusMatch[1] ? { ...task, status } : task,
      )
      return json(state.tasks.find((task) => task.id === statusMatch[1]))
    }

    const idMatch = /^\/tasks\/([^/]+)$/.exec(path)
    if (idMatch !== null && method === 'DELETE') {
      if (state.holdDelete !== undefined) await state.holdDelete
      if (state.deleteFailure !== undefined) {
        const { status, detail } = state.deleteFailure
        return json({ title: 'Conflict', status, detail }, status)
      }

      state.tasks = state.tasks.filter((task) => task.id !== idMatch[1])
      return new Response(null, { status: 204 })
    }

    return json({ title: 'Not found', detail: `No fake route for ${method} ${path}` }, 404)
  })

  vi.stubGlobal('fetch', fetchMock)
  return { calls, state }
}
