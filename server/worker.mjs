import { DurableObject } from 'cloudflare:workers'
import { handleAsNodeRequest } from 'cloudflare:node'
import { AsyncLocalStorage } from 'node:async_hooks'
import express from 'express'
import { createRoutes } from './routes.mjs'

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
    const { api, housekeeping } = createRoutes({ db: database(ctx.storage.sql), secure: true })
    this.api = api
    this.housekeeping = housekeeping
    this.cleanupAt = Date.now() + 86400000
  }

  fetch(request) {
    if (Date.now() >= this.cleanupAt) {
      this.housekeeping()
      this.cleanupAt = Date.now() + 86400000
    }
    return routes.run(this.api, () => handleAsNodeRequest(8080, request))
  }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.FLOOR.getByName('local').fetch(request)
  },
}
