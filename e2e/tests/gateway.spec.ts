import { expect, test } from '@playwright/test'
import { newAccount } from './fixtures'
import { GATEWAY_URL as GATEWAY } from '../urls'

/**
 * Exercises the public API surface directly, so a routing or auth regression in the
 * gateway is caught independently of the React app.
 */
test.describe('gateway routing', () => {
  test('the gateway reports healthy', async ({ request }) => {
    const response = await request.get(`${GATEWAY}/health`)

    expect(response.status()).toBe(200)
  })

  test('an unknown path is not routed anywhere', async ({ request }) => {
    const response = await request.get(`${GATEWAY}/api/nonexistent`)

    expect(response.status()).toBe(404)
  })

  test('task endpoints require a bearer token', async ({ request }) => {
    const response = await request.get(`${GATEWAY}/api/tasks`)

    expect(response.status()).toBe(401)
  })

  test('user endpoints require a bearer token', async ({ request }) => {
    const response = await request.get(`${GATEWAY}/api/users`)

    expect(response.status()).toBe(401)
  })

  test('a token minted by Identity is accepted by the Tasks service', async ({ request }) => {
    const account = newAccount('api')

    // /api/auth/* is routed to the Identity microservice.
    const registered = await request.post(`${GATEWAY}/api/auth/register`, {
      data: {
        email: account.email,
        displayName: account.displayName,
        password: account.password,
      },
    })
    expect(registered.status()).toBe(201)
    const { accessToken, user } = await registered.json()

    const headers = { Authorization: `Bearer ${accessToken}` }

    // /api/tasks/* is routed to the Tasks microservice, which validates the same token.
    const created = await request.post(`${GATEWAY}/api/tasks`, {
      headers,
      data: { title: 'Cross-service task', priority: 'High' },
    })
    expect(created.status()).toBe(201)

    const task = await created.json()
    expect(task.title).toBe('Cross-service task')
    expect(task.status).toBe('Todo')
    expect(task.priority).toBe('High')
    expect(task.ownerId).toBe(user.id)

    const listed = await request.get(`${GATEWAY}/api/tasks`, { headers })
    expect(listed.status()).toBe(200)
    expect(await listed.json()).toHaveLength(1)
  })

  test('the Tasks service resolves an assignee through the Identity service', async ({
    request,
  }) => {
    const account = newAccount('assignee')
    const registered = await request.post(`${GATEWAY}/api/auth/register`, {
      data: {
        email: account.email,
        displayName: account.displayName,
        password: account.password,
      },
    })
    const { accessToken, user } = await registered.json()
    const headers = { Authorization: `Bearer ${accessToken}` }

    const created = await request.post(`${GATEWAY}/api/tasks`, {
      headers,
      data: { title: 'Assigned task', assigneeId: user.id },
    })

    expect(created.status()).toBe(201)
    // The display name is only available if the Tasks service called Identity.
    expect((await created.json()).assigneeName).toBe(account.displayName)
  })

  test('the Tasks service rejects an assignee Identity does not know', async ({ request }) => {
    const account = newAccount('ghost')
    const registered = await request.post(`${GATEWAY}/api/auth/register`, {
      data: {
        email: account.email,
        displayName: account.displayName,
        password: account.password,
      },
    })
    const { accessToken } = await registered.json()

    const created = await request.post(`${GATEWAY}/api/tasks`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { title: 'Assigned to nobody', assigneeId: '00000000-0000-4000-8000-000000000123' },
    })

    expect(created.status()).toBe(400)
    expect((await created.json()).detail).toContain('does not exist')
  })

  test('validation errors come back as problem documents', async ({ request }) => {
    const account = newAccount('validation')
    const registered = await request.post(`${GATEWAY}/api/auth/register`, {
      data: {
        email: account.email,
        displayName: account.displayName,
        password: account.password,
      },
    })
    const { accessToken } = await registered.json()

    const response = await request.post(`${GATEWAY}/api/tasks`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { title: '   ' },
    })

    expect(response.status()).toBe(400)
    expect(response.headers()['content-type']).toContain('application/problem+json')
    expect((await response.json()).detail).toContain('Title is required')
  })

  test('one account cannot read another account task', async ({ request }) => {
    async function registerAndGetHeaders(label: string) {
      const account = newAccount(label)
      const response = await request.post(`${GATEWAY}/api/auth/register`, {
        data: {
          email: account.email,
          displayName: account.displayName,
          password: account.password,
        },
      })
      const { accessToken } = await response.json()
      return { Authorization: `Bearer ${accessToken}` }
    }

    const ownerHeaders = await registerAndGetHeaders('owner')
    const intruderHeaders = await registerAndGetHeaders('intruder')

    const created = await request.post(`${GATEWAY}/api/tasks`, {
      headers: ownerHeaders,
      data: { title: 'Private task' },
    })
    const { id } = await created.json()

    expect((await request.get(`${GATEWAY}/api/tasks/${id}`, { headers: ownerHeaders })).status())
      .toBe(200)
    expect(
      (await request.get(`${GATEWAY}/api/tasks/${id}`, { headers: intruderHeaders })).status(),
    ).toBe(404)
    expect(
      (await request.delete(`${GATEWAY}/api/tasks/${id}`, { headers: intruderHeaders })).status(),
    ).toBe(404)
  })
})
