import { DatabaseSync } from 'node:sqlite'
import { createRoutes } from './routes.mjs'

export function createApi({ file, ...options }) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  const { api, settleExpired } = createRoutes({ db, ...options })
  const timer = setInterval(settleExpired, 5000)
  timer.unref()
  return {
    api,
    close: () => {
      clearInterval(timer)
      db.close()
    },
  }
}
