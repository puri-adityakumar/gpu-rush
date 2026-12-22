import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { act, advance, DURATION, newGame, resale, WAVE, WAVES } from './market.mjs'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const salt = () => randomBytes(16).toString('hex')
const derive = (password, nonce) =>
  promisify(scrypt)(password, nonce, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
const month = 30 * 86400000
const fail = (res, status, error) => res.status(status).json({ error })
const validPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128

export function createApi({ file, clock = Date.now, chain = null, secure = false }) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, handle TEXT UNIQUE COLLATE NOCASE, salt TEXT, digest BLOB, joined INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rounds (
      id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users, seed TEXT NOT NULL, started INTEGER NOT NULL,
      state TEXT NOT NULL, score INTEGER, bot INTEGER, draw TEXT, receipt TEXT, resigned INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS recent ON rounds(user,started DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS active ON rounds(user) WHERE score IS NULL;
  `)
  const sql = (text) => db.prepare(text)
  const api = express.Router()
  const attempts = new Map()
  const starting = new Set()
  const settling = new Set()
  const mode = chain ? 'devnet' : 'local'
  const findRound = (id) => sql('SELECT * FROM rounds WHERE id=?').get(id)
  const active = (uid) => sql('SELECT * FROM rounds WHERE user=? AND score IS NULL').get(uid)

  function limit(key, n, ms) {
    const now = clock()
    if (attempts.size > 500) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k)
    let record = attempts.get(key)
    if (!record || record.until <= now) {
      record = { count: 0, until: now + ms }
      attempts.set(key, record)
    }
    return ++record.count > n
  }
  function session(res, uid, previous) {
    const token = randomBytes(32).toString('hex')
    sql('DELETE FROM sessions WHERE token=? OR expires<=?').run(previous, clock())
    sql('INSERT INTO sessions VALUES(?,?,?)').run(hash(token), uid, clock() + month)
    res.cookie('rush', token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: month })
  }
  async function settle(row) {
    if (!chain || !row.draw || row.receipt || settling.has(row.id)) return
    settling.add(row.id)
    try {
      const sig = await chain.settle(row.id, row.score, row.bot, hash(row.state))
      sql('UPDATE rounds SET receipt=? WHERE id=?').run(sig, row.id)
    } catch {
      console.warn(`Devnet settlement pending for ${row.id}`)
    } finally {
      settling.delete(row.id)
    }
  }
  function save(row, state) {
    row.state = JSON.stringify(state)
    if (state.done) {
      row.score = state.resigned ? 0 : state.cash
      row.bot = state.botCash
      row.resigned = state.resigned ? 1 : 0
    }
    sql('UPDATE rounds SET state=?, score=?, bot=?, resigned=? WHERE id=?').run(
      row.state,
      row.score,
      row.bot,
      row.resigned,
      row.id,
    )
    if (state.done) void settle(row)
  }
  function readRound(row, action) {
    const now = clock()
    const elapsed = Math.max(0, now - row.started)
    const state = JSON.parse(row.state)
    let issue
    if (!state.done) {
      advance(state, row.seed, elapsed)
      if (action && !state.done) {
        if (action.kind === 'resign') {
          state.done = state.resigned = true
        } else if (action.revision !== state.ledger.length) {
          issue = 'The market changed. Try that move again.'
        } else issue = act(state, action, elapsed)
      }
      if (JSON.stringify(state) !== row.state) save(row, state)
    }
    const round = {
      ...state,
      done: !!state.done,
      id: row.id,
      started: row.started,
      remaining: Math.max(0, DURATION - elapsed),
      waveMs: WAVE,
      waves: WAVES,
      worth: state.resigned ? 0 : state.cash + resale(state),
      draw: row.draw,
      receipt: row.receipt,
      revision: state.ledger.length,
      ledger: state.ledger.slice(-80).reverse(),
      issue,
    }
    return round
  }
  function settleExpired() {
    for (const row of sql('SELECT * FROM rounds WHERE score IS NULL AND started<=?').all(clock() - DURATION))
      readRound(row)
  }
  function profile(user) {
    const ongoing = active(user.id)
    const round = ongoing && readRound(ongoing)
    const stats = sql(`SELECT count(*) games, sum(score>bot) wins, max(score) best, round(avg(score)) average
      FROM rounds WHERE user=? AND score IS NOT NULL`).get(user.id)
    const history = sql(`SELECT id,started,score,bot,resigned,draw,receipt FROM rounds
      WHERE user=? AND score IS NOT NULL ORDER BY started DESC LIMIT 20`).all(user.id)
    return { handle: user.handle, mode, stats, history, active: round && !round.done ? round.id : null }
  }
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'POST', 'HEAD'].includes(req.method)) return fail(res, 405, 'Method not allowed.')
    if (
      req.method === 'POST' &&
      (req.get('X-Rush') !== '1' || !req.is('application/json') || req.get('Sec-Fetch-Site') === 'cross-site')
    ) {
      return fail(res, 403, 'Invalid request origin.')
    }
    if (req.path.startsWith('/auth/') && limit(`auth:${req.ip}`, 30, 60000))
      return fail(res, 429, 'Too many attempts. Try again in a minute.')
    req.key = hash(req.headers.cookie?.match(/(?:^|;\s*)rush=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
    req.user = sql(
      'SELECT u.* FROM users u JOIN sessions s ON s.user=u.id WHERE s.token=? AND expires>?',
    ).get(req.key, clock())
    next()
  })
  api.use(express.json({ limit: '4kb' }))
  api.get('/me', (req, res) =>
    res.json(req.user ? profile(req.user) : { mode, handle: null, active: null, history: [] }),
  )
  api.get('/leaders', (req, res) => {
    settleExpired()
    const after = req.query.period === 'week' ? clock() - 7 * 86400000 : 0
    const rows = sql(`SELECT handle,max(score) best,count(*) games,sum(score>bot) wins FROM rounds
      JOIN users ON users.id=rounds.user WHERE handle IS NOT NULL AND score IS NOT NULL AND started>=?
      AND resigned=0 AND (draw IS NOT NULL)=? GROUP BY user ORDER BY best DESC,wins DESC,handle LIMIT 50`).all(
      after,
      chain ? 1 : 0,
    )
    res.json(rows)
  })
  api.post('/auth/:op', async (req, res) => {
    const { op } = req.params
    if (op === 'logout') {
      sql('DELETE FROM sessions WHERE token=?').run(req.key)
      res.clearCookie('rush', { path: '/' }).json({ ok: true })
      return
    }
    const { handle, password, current } = req.body || {}
    if (!validPassword(password)) return fail(res, 400, 'Use a password between 8 and 128 characters.')
    if (op === 'password') {
      if (
        !req.user?.handle ||
        !validPassword(current) ||
        !timingSafeEqual(req.user.digest, await derive(current, req.user.salt))
      ) {
        return fail(res, 400, 'Current password is incorrect.')
      }
      const nonce = salt()
      const digest = await derive(password, nonce)
      sql('UPDATE users SET salt=?,digest=? WHERE id=?').run(nonce, digest, req.user.id)
      sql('DELETE FROM sessions WHERE user=?').run(req.user.id)
      session(res, req.user.id, req.key)
      return res.json({ ok: true })
    }
    if (typeof handle !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(handle))
      return fail(res, 400, 'Use 3–20 letters, numbers or underscores.')
    let user
    if (op === 'signup') {
      const nonce = salt()
      const digest = await derive(password, nonce)
      if (sql('SELECT 1 FROM users WHERE handle=?').get(handle))
        return fail(res, 409, 'That player name is taken.')
      if (req.user && !req.user.handle) {
        if (
          !sql('UPDATE users SET handle=?,salt=?,digest=? WHERE id=? AND handle IS NULL').run(
            handle,
            nonce,
            digest,
            req.user.id,
          ).changes
        )
          return fail(res, 409, 'Please refresh your session.')
      } else sql('INSERT INTO users VALUES(?,?,?,?,?)').run(randomUUID(), handle, nonce, digest, clock())
      user = sql('SELECT * FROM users WHERE handle=?').get(handle)
    } else if (op === 'login') {
      user = sql('SELECT * FROM users WHERE handle=?').get(handle)
      const key = await derive(password, user?.salt ?? salt())
      if (!user || !timingSafeEqual(user.digest, key))
        return fail(res, 401, 'Incorrect player name or password.')
    } else return fail(res, 404, 'Unknown operation.')
    session(res, user.id, req.key)
    res.json(profile(user))
  })
  api.post('/rounds', async (req, res) => {
    if (limit(`create:${req.ip}`, chain ? 6 : 40, 60000))
      return fail(res, 429, 'Too many rounds. Try again in a minute.')
    let uid = req.user?.id
    if (!uid) {
      uid = randomUUID()
      sql('INSERT INTO users (id,joined) VALUES (?,?)').run(uid, clock())
      session(res, uid, req.key)
    }
    const live = active(uid)
    if (live) {
      const current = readRound(live)
      if (!current.done) return res.json(current)
    }
    if (starting.has(uid)) return fail(res, 409, 'Another round is loading.')
    starting.add(uid)
    try {
      const id = randomUUID()
      const { seed, signature } = chain ? await chain.draw(id) : { seed: randomBytes(32).toString('hex') }
      if (!/^[a-f0-9]{64}$/i.test(seed) || (chain && !signature)) throw Error('Invalid seed')
      sql('INSERT INTO rounds(id,user,seed,started,state,draw) VALUES(?,?,?,?,?,?)').run(
        id,
        uid,
        seed,
        clock(),
        JSON.stringify(newGame(seed)),
        signature ?? null,
      )
      res.json(readRound(findRound(id)))
    } catch (err) {
      if (!chain) throw err
      fail(res, 503, 'MagicBlock draw unavailable. Check the devnet setup and retry.')
    } finally {
      starting.delete(uid)
    }
  })
  api.route('/rounds/:id').all((req, res) => {
    const row = findRound(req.params.id)
    if (!row || row.user !== req.user?.id)
      return fail(res, 404, 'Round unavailable. Return home to start a new one.')
    if (req.method === 'POST' && req.body?.kind === 'retry' && row.score !== null && row.draw) {
      if (limit(`retry:${row.id}`, 2, 60000)) return fail(res, 429, 'Wait a minute before retrying.')
      void settle(row)
    }
    const round = readRound(row, req.method === 'POST' ? req.body : null)
    res.json(round)
  })
  api.use((req, res) => fail(res, 404, 'Not found.'))
  api.use((err, req, res, next) => {
    if (err.status === 400 || err.status === 413) return fail(res, err.status, 'Invalid request.')
    console.error('Request failed:', err.name, err.code)
    fail(res, 500, 'Something went wrong. Please try again.')
  })
  function housekeeping() {
    settleExpired()
    sql('DELETE FROM sessions WHERE expires<=?').run(clock())
    sql(
      'DELETE FROM rounds WHERE started < ? AND user IN (SELECT id FROM users WHERE handle IS NULL AND NOT EXISTS (SELECT 1 FROM sessions WHERE user=users.id))',
    ).run(clock() - month)
    sql(
      'DELETE FROM users WHERE handle IS NULL AND joined < ? AND NOT EXISTS (SELECT 1 FROM sessions WHERE user=users.id) AND NOT EXISTS (SELECT 1 FROM rounds WHERE user=users.id)',
    ).run(clock() - month)
  }
  housekeeping()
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
