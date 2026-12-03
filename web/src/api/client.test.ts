import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  buildQuery,
  request,
  setUnauthorizedHandler,
  tokenStore,
} from './client'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('buildQuery', () => {
  it('returns an empty string when nothing is set', () => {
    expect(buildQuery({})).toBe('')
    expect(buildQuery({ status: undefined, search: '' })).toBe('')
  })

  it('includes only the populated parameters', () => {
    expect(buildQuery({ status: 'Todo', priority: undefined, search: '' })).toBe('?status=Todo')
  })

  it('encodes values', () => {
    expect(buildQuery({ search: 'quarterly report & notes' })).toBe(
      '?search=quarterly+report+%26+notes',
    )
  })
})

describe('tokenStore', () => {
  it('round-trips and clears the token', () => {
    expect(tokenStore.get()).toBeNull()

    tokenStore.set('abc123')
    expect(tokenStore.get()).toBe('abc123')

    tokenStore.clear()
    expect(tokenStore.get()).toBeNull()
  })
})

describe('request', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    setUnauthorizedHandler(undefined)
  })

  it('prefixes the gateway base path', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]))

    await request('/tasks')

    expect(fetchMock).toHaveBeenCalledWith('/api/tasks', expect.anything())
  })

  it('attaches the bearer token when one is stored', async () => {
    tokenStore.set('my-token')
    fetchMock.mockResolvedValue(jsonResponse([]))

    await request('/tasks')

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.Authorization).toBe('Bearer my-token')
  })

  it('omits the token for unauthenticated calls', async () => {
    tokenStore.set('my-token')
    fetchMock.mockResolvedValue(jsonResponse({}))

    await request('/auth/login', { method: 'POST', body: {}, authenticated: false })

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.Authorization).toBeUndefined()
  })

  it('serialises the body and sets the content type', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}))

    await request('/tasks', { method: 'POST', body: { title: 'Write tests' } })

    const [, init] = fetchMock.mock.calls[0]
    expect(init.body).toBe('{"title":"Write tests"}')
    expect(init.headers['Content-Type']).toBe('application/json')
  })

  it('returns the parsed body', async () => {
    fetchMock.mockResolvedValue(jsonResponse([{ id: 'task-1' }]))

    await expect(request('/tasks')).resolves.toEqual([{ id: 'task-1' }])
  })

  it('returns undefined for a 204 response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(request('/tasks/task-1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('surfaces the detail from a problem document', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ title: 'Validation failed', detail: 'Title is required.' }, 400),
    )

    await expect(request('/tasks', { method: 'POST', body: {} })).rejects.toThrow(
      'Title is required.',
    )
  })

  it('falls back to the title when a problem document has no detail', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ title: 'Conflict' }, 409))

    await expect(request('/tasks')).rejects.toThrow('Conflict')
  })

  it('throws an ApiError carrying the status code', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Not found' }, 404))

    const error = await request('/tasks/missing').catch((caught) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(404)
  })

  it('clears the token and notifies the handler on a 401', async () => {
    tokenStore.set('expired-token')
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const error = await request('/tasks').catch((caught) => caught)

    expect((error as ApiError).isUnauthorized).toBe(true)
    expect(tokenStore.get()).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('does not trigger the unauthorized handler for a sign-in failure', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Incorrect e-mail or password.' }, 401))

    await expect(
      request('/auth/login', { method: 'POST', body: {}, authenticated: false }),
    ).rejects.toThrow('Incorrect e-mail or password.')

    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})
