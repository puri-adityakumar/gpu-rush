import { DurableObject } from 'cloudflare:workers'
import { handleAsNodeRequest } from 'cloudflare:node'
import { AsyncLocalStorage } from 'node:async_hooks'
import express from 'express'
import { createRoutes } from './routes.mjs'
import { workerClient } from '../chain/client.mjs'

const routes = new AsyncLocalStorage()
const app = express()
app.disable('x-powered-by')
app.use('/api', (req, res, next) => routes.getStore()(req, res, next))
app.listen(8080)

function database(sql) {
  return {
    exec: (text) => sql.exec(text),
    prepare(text) {
      return {
        get: (...args) => sql.exec(text, ...args).toArray()[0],
        all: (...args) => sql.exec(text, ...args).toArray(),
        run: (...args) => ({ changes: sql.exec(text, ...args).rowsWritten }),
      }
    },
  }
}

export class TradingFloor extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const { sql } = ctx.storage
    let chain = null
    if (env.RUSH_MODE === 'devnet') {
      const client = workerClient(env.GPU_RUSH_SIGNER)
      sql.exec('CREATE TABLE IF NOT EXISTS requests (at INTEGER NOT NULL)')
      chain = {
        async draw(id) {
          const now = Date.now()
          sql.exec('DELETE FROM requests WHERE at<?', now - 3600000)
          if (sql.exec('SELECT count(*) AS n FROM requests').one().n >= 24)
            throw new Error('Hourly devnet limit reached')
          sql.exec('INSERT INTO requests VALUES (?)', now)
          const draw = await client.draw(id)
          if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 92000)
          return draw
        },
        settle: client.settle,
      }
    }
    const { api, housekeeping, settleExpired } = createRoutes({
      db: database(sql), secure: true, chain, waitUntil: (promise) => ctx.waitUntil(promise),
    })
    this.api = api
    this.housekeeping = housekeeping
    this.settleExpired = settleExpired
    this.cleanupAt = Date.now() + 86400000
  }

  async alarm() {
    this.settleExpired()
    const { next } = this.ctx.storage.sql.exec('SELECT min(started) AS next FROM rounds WHERE score IS NULL').one()
    if (next !== null) await this.ctx.storage.setAlarm(next + 92000)
  }

  fetch(request) {
    if (Date.now() >= this.cleanupAt) {
      this.housekeeping()
      this.cleanupAt = Date.now() + 86400000
    }
    return routes.run(this.api, () => handleAsNodeRequest(8080, request))
  }
}

async function demoVideo(request, assets) {
  const response = await assets.fetch(new Request(request.url))
  if (!response.ok) return response
  const headers = new Headers(response.headers)
  headers.set('Accept-Ranges', 'bytes')
  const range = request.headers.get('Range')?.match(/^bytes=(\d+)-(\d*)$/)
  if (!range || request.method === 'HEAD') {
    return new Response(request.method === 'HEAD' ? null : response.body, { headers })
  }
  const bytes = await response.arrayBuffer()
  const start = Number(range[1])
  const end = Math.min(bytes.byteLength - 1, range[2] ? Number(range[2]) : Infinity)
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.byteLength}` } })
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${bytes.byteLength}`)
  return new Response(bytes.slice(start, end + 1), { status: 206, headers })
}

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname
    if (path === '/demo/gpu-rush.mp4') return demoVideo(request, env.ASSETS)
    if (!path.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.FLOOR.getByName(env.RUSH_MODE || 'local').fetch(request)
  },
}
