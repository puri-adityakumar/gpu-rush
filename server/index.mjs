import express from 'express'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApi } from './api.mjs'

const dev = process.argv.includes('--dev')
const mode = process.env.RUSH_MODE ?? 'local'
if (!['local', 'devnet'].includes(mode)) throw Error('RUSH_MODE must be local or devnet.')
const data = resolve(process.env.RUSH_DATA || 'data')
mkdirSync(data, { recursive: true, mode: 0o700 })
const chain = mode === 'devnet' ? await import('../chain/client.mjs') : null
const secure = process.env.SECURE_COOKIES === '1'
const { api } = createApi({ file: resolve(data, `${mode}.sqlite`), chain, secure })
const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Referrer-Policy', 'same-origin')
  if (!dev)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
    )
  next()
})
app.use('/api', api)
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true, host: '127.0.0.1' } })
  app.use(vite.middlewares)
} else {
  app.use(express.static('dist'))
  app.get('/{*path}', (req, res) => res.sendFile(resolve('dist/index.html')))
}
const port = Number(process.env.PORT || 4173)
app.listen(port, '0.0.0.0', () => console.log(`GPU Rush · ${mode} · port ${port}`))
