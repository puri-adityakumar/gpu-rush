import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import express from 'express'
import { createApi } from '../server/api.mjs'

const account = () => ({
  handle: `Player_${randomBytes(5).toString('hex')}`,
  password: randomBytes(10).toString('hex'),
})
async function setup(t, chain) {
  let now = Date.now()
  const { api, close } = createApi({ file: ':memory:', clock: () => now, chain })
  const server = express().use('/api', api).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    close()
  })
  const client = () => {
    let cookie = ''
    return async (route, body, status = 200, custom = {}) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api${route}`, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'Content-Type': 'application/json', 'X-Rush': '1', ...custom },
        body: body ? JSON.stringify(body) : undefined,
      })
      const set = response.headers.get('set-cookie')
      if (set) {
        if (!set.startsWith('rush=;')) assert.match(set, /HttpOnly; SameSite=Lax/)
        cookie = set.split(';')[0]
      }
      const json = await response.json()
      assert.equal(response.status, status, `${route}: ${json.error}`)
      return json
    }
  }
  return {
    client,
    tick: (ms) => {
      now += ms
    },
  }
}

test('guest isolation, no forged scores, no double execution, expiry and promotion to ranked account', async (t) => {
  const { client, tick } = await setup(t)
  const guest = client()
  const r = await guest('/rounds', {})
  const url = `/rounds/${r.id}`
  assert.equal('seed' in r, false)
  assert.equal((await guest('/rounds', {})).id, r.id)
  await client()(url, undefined, 404)
  const action = { revision: 0, wave: 0, index: 0, kind: 'buy', cash: 9999999, done: true }
  const [first, second] = await Promise.all([guest(url, action), guest(url, action)])
  assert.equal(Number(!!first.issue) + Number(!!second.issue), 1)
  const current = await guest(url)
  assert.equal(current.cash, 100 - r.prices[0])
  assert.equal(current.done, false)
  assert.equal(current.bag[0], 1)
  tick(90000)
  const finished = await guest(url, { ...action, revision: 1 })
  assert.equal(finished.done, true)
  assert.equal(finished.bag[0], 0)
  assert.deepEqual(await guest('/leaders'), [])
  const user = account()
  const profile = await guest('/auth/signup', user)
  assert.equal(profile.stats.best, finished.worth)
  assert.equal(profile.history[0].id, r.id)
  assert.equal((await guest('/leaders'))[0].handle, user.handle)
  tick(8 * 86400000)
  assert.deepEqual(await guest('/leaders?period=week'), [])
  assert.equal((await guest('/leaders')).length, 1)
})

test('authentication validates input, rotates sessions, rejects cross-site mutations and expires sessions', async (t) => {
  const { client, tick } = await setup(t)
  const user = account()
  const me = client()
  const alt = client()
  await me('/auth/signup', user, 403, { 'X-Rush': '' })
  await me('/auth/signup', { ...user, handle: 'invalid user' }, 400)
  await me('/auth/signup', { ...user, password: 'bad' }, 400)
  await me('/auth/signup', user)
  await alt('/auth/signup', { ...user, handle: user.handle.toLowerCase() }, 409)
  await alt('/auth/login', user)
  const password = account().password
  await me('/auth/password', { current: user.password, password })
  assert.equal((await alt('/me')).handle, null)
  await alt('/auth/login', user, 401)
  await me('/auth/logout', {})
  await me('/auth/login', { ...user, password })
  tick(31 * 86400000)
  assert.equal((await me('/me')).handle, null)
})

test('devnet-shaped flow uses draw and settlement once, keeps digest and signatures', async (t) => {
  const calls = []
  const { client, tick } = await setup(t, {
    draw: async (id) => {
      calls.push(id)
      return { seed: 'ff'.repeat(32), signature: 'draw-sig' }
    },
    settle: async (...args) => {
      calls.push(args)
      return 'receipt-sig'
    },
  })
  const me = client()
  const r = await me('/rounds', {})
  assert.equal(r.draw, 'draw-sig')
  tick(93000)
  const p = await me('/me')
  const finished = await me(`/rounds/${r.id}`)
  assert.equal(finished.receipt, 'receipt-sig')
  assert.equal(p.active, null)
  assert.equal(calls.length, 2)
  assert.equal(calls[0], r.id)
  assert.deepEqual(calls[1].slice(0, 3), [r.id, finished.worth, finished.botCash])
  assert.match(calls[1][3], /^[a-f0-9]{64}$/)
})

test('failed oracle does not silently create a simulated game', async (t) => {
  const { client } = await setup(t, {
    draw: async () => {
      throw Error('VRF unavailable')
    },
  })
  const me = client()
  await me('/rounds', {}, 503)
  assert.equal((await me('/me')).active, null)
})
