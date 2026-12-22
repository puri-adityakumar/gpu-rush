import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, Eye, EyeOff, LoaderCircle, Trophy, X } from 'lucide-react'
import { message, navigate, request, type Dialog, type Leader, type Open, type Player } from './lib'

export function HeroTitle() {
  const letters: Record<string, string> = {
    G: 'M2 0H11V1H12V4H8V3H4V11H8V9H6V6H12V13H11V14H1V13H0V2H1V1H2Z',
    P: 'M0 0H10V1H11V2H12V8H11V9H10V10H4V14H0ZM4 3V7H8V3Z',
    U: 'M0 0H4V11H8V0H12V12H11V13H10V14H2V13H1V12H0Z',
    R: 'M0 0H10V1H11V2H12V7H11V8H10V9H11V10H12V14H8V11H7V10H6V9H4V14H0ZM4 3V6H8V3Z',
    S: 'M2 0H12V3H4V5H10V6H11V7H12V12H11V13H10V14H0V11H8V9H2V8H1V7H0V2H1V1H2Z',
    H: 'M0 0H4V5H8V0H12V14H8V9H4V14H0Z',
  }
  return (
    <h1 className="hero-title" aria-label="GPU Rush">
      <svg viewBox="0 0 100 16.4" aria-hidden="true">
        {[1.6, 0.85, 0].map((y) => (
          <g key={y} transform={`translate(3 ${y}) skewX(-10)`}>
            {Array.from('GPURUSH', (letter, i) => (
              <path
                key={i}
                d={letters[letter]}
                fillRule="evenodd"
                fill={
                  i < 3
                    ? y === 0
                      ? '#f6f4ff'
                      : y > 1
                        ? '#665c85'
                        : '#afa5d1'
                    : y === 0
                      ? '#b794ff'
                      : y > 1
                        ? '#563994'
                        : '#8962d8'
                }
                transform={`translate(${i * 13.4 + (i > 2 ? 4.1 : 0)} 0)`}
              />
            ))}
          </g>
        ))}
      </svg>
    </h1>
  )
}

export function Logo() {
  return (
    <a className="logo" href="#/" aria-label="GPU Rush home">
      <img src="/bolt.svg" alt="" />
      GPU<span>RUSH</span>
    </a>
  )
}

export function PlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M2 1H5V3H8V5H11V7H14V9H11V11H8V13H5V15H2Z" />
    </svg>
  )
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <h2 className="title">
      <i aria-hidden="true" />
      {children}
    </h2>
  )
}

export function Modal({ children, close, label }: { children: ReactNode; close: () => void; label: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      aria-label={label}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-body">
        <button aria-label="Close dialog" className="icon close" onClick={close}>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

export function Auth({
  type,
  open,
  success,
  guest,
}: {
  type: 'login' | 'signup' | 'password'
  open: Open
  success: (player?: Player) => void
  guest: boolean
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const signup = type === 'signup'
  const change = type === 'password'
  const label = change ? 'Change password' : signup ? 'Create account' : 'Log in'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget))
      const data = await request<Player>(`/auth/${type}`, fields)
      success(change ? undefined : data)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal label={label} close={() => !busy && open(null)}>
      <div className="modal-logo">
        <img src="/bolt.svg" alt="" />
      </div>
      <h2>{change ? label : signup ? 'Join GPU Rush' : 'Welcome back'}</h2>
      <p className="subtle">
        {change
          ? 'Your other sessions will be signed out.'
          : signup
            ? guest
              ? 'Keep your guest results and compete on the leaderboard.'
              : 'Save your runs and climb the leaderboard.'
            : 'Log in to your player account.'}
      </p>
      <form onSubmit={submit}>
        {change ? (
          <label>
            Current password
            <input type="password" name="current" autoComplete="current-password" required />
          </label>
        ) : (
          <label>
            Player name
            <input
              name="handle"
              placeholder="Your player name"
              autoComplete="username"
              required
              minLength={3}
              maxLength={20}
              pattern="[A-Za-z0-9_]{3,20}"
              title="3–20 letters, numbers or underscores"
            />
          </label>
        )}
        <label>
          {change ? 'New password' : 'Password'}
          <span className="secret">
            <input
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete={signup || change ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={128}
              placeholder={signup || change ? 'At least 8 characters' : 'Your password'}
            />
            <button
              type="button"
              className="icon"
              aria-label={show ? 'Hide password' : 'Show password'}
              onClick={() => setShow(!show)}
            >
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy} className="btn primary wide">
          {busy && <LoaderCircle className="spin" size={17} />}
          {label}
          <ArrowRight size={18} />
        </button>
      </form>
      {!change && (
        <p className="switch">
          {signup ? 'Already have an account?' : 'New player?'}{' '}
          <button onClick={() => open(signup ? 'login' : 'signup')}>{signup ? 'Log in' : 'Sign up'}</button>
        </p>
      )}
    </Modal>
  )
}

export const steps = [
  [
    'vector',
    'Buy GPU passes',
    'Start with 100 credits. Pick up Spark and Vector passes when prices are low.',
  ],
  [
    'contract',
    'Run AI contracts',
    'Match passes to jobs for a payout, or sell them to Byte for a quick profit.',
  ],
  ['cup', 'Beat the bot', 'Finish with more credits than Byte when the 90-second clock runs out.'],
]
export function Brief({
  open,
  start,
  busy,
  error,
  guide,
  mode,
}: {
  open: Open
  start: () => void
  busy: boolean
  error: string
  guide: boolean
  mode: Player['mode']
}) {
  return (
    <Modal label="Round briefing" close={() => !busy && open(null)}>
      <img className="brief-bot" src="/bot.webp" alt="" />
      <div className="eyebrow">{guide ? 'Field guide' : 'Round briefing'}</div>
      <h2>{guide ? 'How to play' : 'You vs. Byte'}</h2>
      <p className="subtle">
        Both desks start with 100 credits. Finish ahead of Byte after six 15-second markets.
      </p>
      <div className="brief-list">
        <p>
          <img src="/vector.webp" alt="" />
          <span>
            <b>Buy low.</b> Your rack holds four GPU passes. Selling back to the market costs 2 credits per
            pass.
          </span>
        </p>
        <p>
          <img src="/contract.webp" alt="" />
          <span>
            <b>Run a job.</b> Collect the required passes, then spend them to earn the payout. Jobs and prices
            refresh every 15 seconds.
          </span>
        </p>
        <p>
          <img src="/coins.webp" alt="" />
          <span>
            <b>Trade with Byte.</b> Sell one requested pass per market at a premium. Byte earns 2 credits for
            brokering the deal.
          </span>
        </p>
      </div>
      <p className="fine">
        Unused passes auto-sell at the last sell price.{' '}
        {mode === 'local' ? 'Local simulation · No real funds.' : 'Solana devnet · Test credits only.'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary wide" disabled={busy} onClick={start}>
        {busy ? <LoaderCircle className="spin" size={19} /> : <PlayIcon />}
        {busy ? (mode === 'devnet' ? 'Drawing on devnet…' : 'Starting…') : guide ? 'Got it' : 'Start round'}
      </button>
    </Modal>
  )
}

export function Leaderboard({
  player,
  play,
  compact = false,
}: {
  player: Player
  play: () => void
  compact?: boolean
}) {
  const [period, setPeriod] = useState('all')
  const [rows, setRows] = useState<Leader[]>([])
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    request<Leader[]>(`/leaders?period=${period}`)
      .then((list) => {
        if (active) setRows(list)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [period, attempt, player.handle, player.stats?.games])
  return (
    <section className={`board ${compact ? 'compact' : 'shell page'}`}>
      <div className="section-head">
        <Title>Leaderboard</Title>
        {compact ? (
          <a className="text-link" href="#/leaderboard">
            View all <ArrowRight size={16} />
          </a>
        ) : (
          <div className="tabs">
            {[
              ['all', 'All time'],
              ['week', '7 days'],
            ].map(([value, text]) => (
              <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>
                {text}
              </button>
            ))}
          </div>
        )}
      </div>
      {!compact && (
        <p className="subtle">
          Top 50 players by highest final balance. Ties go to the player with more wins.
        </p>
      )}
      <div className="panel rankings">
        {loading ? (
          <div className="empty">
            <LoaderCircle className="spin" />
          </div>
        ) : error ? (
          <div className="empty">
            Unable to load rankings.{' '}
            <button className="text-link" onClick={() => retry(attempt + 1)}>
              Retry
            </button>
          </div>
        ) : !rows.length ? (
          <div className="empty">
            <img src="/cup.webp" alt="" />
            <div>
              <b>{period === 'all' ? 'The first spot is open' : 'No scores this week'}</b>
              <p>Finish a round with a player account to rank here.</p>
            </div>
            <button className="btn small secondary" onClick={play}>
              {player.active ? 'Resume' : 'Play now'}
              <ArrowRight size={15} />
            </button>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th className="extra">Rounds</th>
                <th>Wins</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, compact ? 5 : 50).map((r, i) => (
                <tr key={r.handle} className={r.handle === player.handle ? 'you' : ''}>
                  <td>{i < 3 ? <Trophy size={17} color={['#ffce73', '#cbcbd7', '#d88b58'][i]} /> : i + 1}</td>
                  <td>
                    {r.handle}
                    {r.handle === player.handle && <Check size={13} />}
                  </td>
                  <td className="extra">{r.games}</td>
                  <td>{r.wins}</td>
                  <td>{r.best} CR</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

export function Account({
  player,
  open,
  play,
  logout,
}: {
  player: Player
  open: (name: Dialog) => void
  play: () => void
  logout: () => void
}) {
  const stats = player.stats
  return (
    <main className="shell page account">
      <div className="section-head">
        <Title>{player.handle || 'Guest player'}</Title>
        <button className="btn primary small" onClick={play}>
          <PlayIcon />
          {player.active ? 'Resume' : 'Play now'}
        </button>
      </div>
      <div className="account-actions">
        {player.handle ? (
          <>
            <button onClick={() => open('password')}>Change password</button>
            <button onClick={logout}>Log out</button>
          </>
        ) : (
          <button onClick={() => open('signup')}>Create an account to save your results</button>
        )}
      </div>
      <div className="stat-grid">
        {[
          ['Rounds', stats?.games],
          ['Wins', stats?.wins],
          ['Best balance', stats?.best],
          ['Average', stats?.average],
        ].map(([label, value]) => (
          <div className="panel" key={label}>
            <div className="eyebrow">{label}</div>
            <b>{value || 0}</b>
          </div>
        ))}
      </div>
      <h3>Recent rounds</h3>
      <div className="panel">
        {!player.history.length ? (
          <div className="empty">Your finished rounds will appear here.</div>
        ) : (
          player.history.map((row) => (
            <button key={row.id} className="record" onClick={() => navigate(`/round/${row.id}`)}>
              <strong className={row.score > row.bot ? 'gain' : 'muted'}>
                {row.resigned ? 'Quit' : row.score > row.bot ? 'Win' : row.score < row.bot ? 'Loss' : 'Tie'}
              </strong>
              <span>
                {new Date(row.started).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <b>
                {row.score} <small>vs</small> {row.bot}
              </b>
              <ChevronRight size={17} />
            </button>
          ))
        )}
      </div>
    </main>
  )
}
