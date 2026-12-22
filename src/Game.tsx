import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  Flag,
  LoaderCircle,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react'
import {
  art,
  message,
  models,
  navigate,
  request,
  timecode,
  tone,
  type Move,
  type Open,
  type Player,
  type Round,
} from './lib'
import { Modal, PlayIcon, Title } from './UI'

function Feed({ round }: { round: Round }) {
  return (
    <section className="feed panel">
      <div className="feed-head">
        <Activity size={16} /> Trade log <span>{round.revision} events</span>
      </div>
      <div className="entries">
        {!round.ledger.length && <p>Market open. Buy a Spark pass to get started.</p>}
        {round.ledger.map((l, i) => (
          <div className="entry" key={round.revision - i}>
            <time>{timecode(l.time)}</time>
            <span>{l.message}</span>
            <b className={l.bot ? 'purple' : l.amount > 0 ? 'gain' : ''}>
              {l.amount > 0 ? '+' : ''}
              {l.amount} CR
            </b>
          </div>
        ))}
      </div>
    </section>
  )
}

function Proof({ round, move }: { round: Round; move: Move }) {
  if (!round.draw) return <div className="proof">Local simulation · Draws and trades run on this server.</div>
  const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
  return (
    <div className="proof">
      Solana devnet
      <a href={explorer(round.draw)} target="_blank" rel="noreferrer">
        VRF draw ↗
      </a>
      {round.done &&
        (round.receipt ? (
          <a href={explorer(round.receipt)} target="_blank" rel="noreferrer">
            Settlement ↗
          </a>
        ) : (
          <button onClick={() => move('retry')}>Settlement pending · Retry</button>
        ))}
    </div>
  )
}

function Results({
  round,
  player,
  open,
  play,
  move,
}: {
  round: Round
  player: Player
  open: Open
  play: () => void
  move: Move
}) {
  const win = round.worth > round.botCash
  return (
    <main className="shell results">
      <section className="panel result-card">
        <div className="eyebrow">Round complete</div>
        <img src={win ? '/cup.webp' : '/bot.webp'} alt="" />
        <h1>
          {round.resigned
            ? 'Round forfeited'
            : win
              ? 'You beat Byte!'
              : round.worth === round.botCash
                ? 'It’s a draw!'
                : 'Byte wins'}
        </h1>
        <div className="scores">
          <div>
            You{' '}
            <b>
              {round.worth} <small>CR</small>
            </b>
          </div>
          <span>vs</span>
          <div>
            Byte{' '}
            <b>
              {round.botCash} <small>CR</small>
            </b>
          </div>
        </div>
        <div className="subtle">
          {round.completed} {round.completed === 1 ? 'contract' : 'contracts'} · {round.trades}{' '}
          {round.trades === 1 ? 'bot trade' : 'bot trades'} · {round.worth - 100 > 0 ? '+' : ''}
          {round.worth - 100} CR net
        </div>
        <div className="result-actions">
          <button className="btn primary" onClick={play}>
            <PlayIcon />
            {player.active && player.active !== round.id ? 'Resume game' : 'Play again'}
          </button>
          <a href="#/leaderboard" className="btn secondary">
            Leaderboard
          </a>
        </div>
        {player.handle ? (
          <a className="text-link" href="#/account">
            My runs <ArrowRight size={15} />
          </a>
        ) : (
          <button className="text-link" onClick={() => open('signup')}>
            Sign up to keep your runs <ArrowRight size={15} />
          </button>
        )}
      </section>
      <Proof round={round} move={move} />
      <Feed round={round} />
    </main>
  )
}

function Floor({
  round: r,
  ms,
  move,
  busy,
  quit,
}: {
  round: Round
  ms: number
  move: Move
  busy: boolean
  quit: () => void
}) {
  const { prices, bag, cash, wave, offer } = r
  const next = Math.ceil(Math.max(0, ms - (r.waves - wave - 1) * r.waveMs) / 1000)
  const held = bag[0] + bag[1]
  const blocked = busy || !next
  return (
    <main className="shell floor">
      <div className="game-heading">
        <Title>Trading floor</Title>
        <div className={'clock' + (ms <= 15000 ? ' urgent' : '')}>
          <Clock3 size={19} />
          {timecode(Math.ceil(ms / 1000))}
        </div>
        <button className="icon" onClick={quit} title="Forfeit round" aria-label="Forfeit round">
          <Flag size={16} />
        </button>
      </div>
      <div className="panel scoreboard">
        <div>
          <span>Credits</span>
          <b key={cash} className="gain balance">
            {cash} <small>CR</small>
          </b>
        </div>
        <div>
          <span>Your worth</span>
          <b>
            {r.worth} <small>CR</small>
          </b>
        </div>
        <div>
          <span>
            Byte <em>BOT</em>
          </span>
          <b>
            {r.botCash} <small>CR</small>
          </b>
        </div>
        <div className="wave">
          <div>
            <span>
              Market {wave + 1}/{r.waves}
            </span>
            <span>
              {wave === r.waves - 1 ? 'Closes' : 'Refresh'} in {next}s
            </span>
          </div>
          <div className="meter">
            <i
              style={{ width: `${(Math.max(0, ms - (r.waves - wave - 1) * r.waveMs) / r.waveMs) * 100}%` }}
            />
          </div>
        </div>
      </div>
      <div className="arena">
        <section>
          <div className="desk-head">
            <h3>GPU market</h3>
            <span>Rack {held}/4</span>
          </div>
          {prices.map((price, i) => {
            const diff = price - (r.trend.at(-1)?.[i] ?? price)
            return (
              <article className="panel listing" key={i}>
                <img key={bag[i]} src={`/${art[i]}.webp`} alt="" />
                <div className="item">
                  <h4>{models[i]}</h4>
                  <span>{bag[i]} owned</span>
                  <div className="rack" aria-hidden="true">
                    {[0, 1, 2, 3].map((n) => (
                      <i key={n} className={n < bag[i] ? art[i] : ''} />
                    ))}
                  </div>
                </div>
                <div className="price">
                  <b>{price} CR</b>
                  <span className={diff > 0 ? 'gain' : diff < 0 ? 'loss' : 'muted'}>
                    {diff !== 0 ? diff > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} /> : ''}
                    {diff ? Math.abs(diff) : '—'}
                  </span>
                </div>
                <div className="listing-actions">
                  <button
                    className="btn secondary"
                    aria-label={`Sell ${models[i]} for ${price - 2}`}
                    disabled={blocked || !bag[i]}
                    onClick={() => move('sell', i)}
                  >
                    <Minus size={15} />
                    Sell {price - 2}
                  </button>
                  <button
                    className="btn primary"
                    aria-label={`Buy ${models[i]} for ${price}`}
                    disabled={blocked || cash < price || held === 4}
                    onClick={() => move('buy', i)}
                  >
                    <Plus size={15} />
                    Buy {price}
                  </button>
                </div>
              </article>
            )
          })}
        </section>
        <section>
          <div className="desk-head">
            <h3>AI contracts</h3>
            <span>{r.completed} done</span>
          </div>
          {r.contracts.map(({ title, needs, payout, filled }, i) => {
            const ready = needs.every((n, j) => bag[j] >= n)
            const margin = payout - needs.reduce((sum, n, j) => sum + n * prices[j], 0)
            return (
              <article className={'panel job' + (filled ? ' filled' : '')} key={`${wave}-${i}`}>
                <div>
                  <h4>{title}</h4>
                  <b className="gain">+{payout} CR</b>
                </div>
                <div className="needs">
                  {needs.map(
                    (n, j) =>
                      n > 0 && (
                        <span key={j} className={bag[j] >= n || filled ? 'met' : ''}>
                          {bag[j] >= n || filled ? <Check size={13} /> : ''}
                          {n}× {models[j]}
                        </span>
                      ),
                  )}
                  {!filled && (
                    <small
                      title="Payout minus today's market cost of the required passes"
                      className={margin < 0 ? 'loss' : 'muted'}
                    >
                      {margin > 0 ? '+' : ''}
                      {margin} net
                    </small>
                  )}
                </div>
                <button
                  className={'btn ' + (ready && !filled ? 'primary' : 'secondary')}
                  disabled={blocked || !ready || filled}
                  onClick={() => move('run', i)}
                >
                  {filled ? (
                    <>
                      <Check size={15} />
                      Completed
                    </>
                  ) : ready ? (
                    <>
                      Run contract
                      <ArrowRight size={15} />
                    </>
                  ) : (
                    'Passes needed'
                  )}
                </button>
              </article>
            )
          })}
        </section>
        <section className="side">
          <div className="desk-head">
            <h3>Byte’s offer</h3>
            <span>1 per market</span>
          </div>
          <article className="panel offer">
            <img src="/bot.webp" alt="Byte" />
            <div>
              <p>
                {offer.filled ? (
                  '“Good trade, human.”'
                ) : (
                  <>
                    “I’ll pay <b>{offer.price} CR</b> for one {models[offer.type]}.”
                  </>
                )}
              </p>
              <span>
                {offer.filled ? 'New offer next market' : `Market buy price: ${prices[offer.type]} CR`}
              </span>
            </div>
            <button
              className="btn secondary"
              disabled={blocked || offer.filled || !bag[offer.type]}
              onClick={() => move('trade', offer.type)}
            >
              {offer.filled ? 'Sold to Byte' : `Sell ${models[offer.type]} to Byte`}
            </button>
          </article>
          <Feed round={r} />
        </section>
      </div>
      <p className="hint">
        {held === 4
          ? 'Rack full. Run a job or sell a pass to make room.'
          : 'Your worth includes the sell value of your rack. Unused passes sell automatically at the end.'}
      </p>
      <Proof round={r} move={move} />
    </main>
  )
}

export function Game({
  id,
  player,
  open,
  play,
  sound,
  refresh,
}: {
  id: string
  player: Player
  open: Open
  play: () => void
  sound: boolean
  refresh: () => Promise<void>
}) {
  const [round, setRound] = useState<Round>()
  const [busy, setBusy] = useState(false)
  const [quitting, setQuitting] = useState(false)
  const [error, setError] = useState('')
  const [ms, setMs] = useState(0)
  const ref = useRef<Round | undefined>(undefined)
  const end = useRef(0)
  const sequence = useRef(0)
  const acting = useRef(false)
  const muted = useRef(false)
  muted.current = !sound
  async function sync(kind?: string, index = 0) {
    if (acting.current || (kind && !ref.current)) return
    const num = ++sequence.current
    if (kind) {
      acting.current = true
      setBusy(true)
    }
    try {
      const r = await request<Round>(
        `/rounds/${id}`,
        kind ? { kind, index, wave: ref.current?.wave, revision: ref.current?.revision } : undefined,
      )
      if (num !== sequence.current) return
      end.current = performance.now() + r.remaining
      setMs(r.remaining)
      if (r.done && !ref.current?.done) {
        setQuitting(false)
        if (ref.current) tone(r.worth > r.botCash ? 'win' : 'loss', !muted.current)
        void refresh()
      } else if (kind && !r.issue) tone(kind, !muted.current)
      else if (ref.current && ref.current.wave !== r.wave) tone('wave', !muted.current)
      ref.current = r
      setRound(r)
      setError(r.issue || '')
    } catch (e) {
      if (num === sequence.current) setError(message(e))
    } finally {
      if (kind) {
        acting.current = false
        setBusy(false)
      }
    }
  }
  useEffect(() => {
    void sync()
    let running = false
    let last = performance.now()
    const tick = setInterval(() => {
      const r = ref.current
      if (!r || (r.done && (!r.draw || r.receipt))) return
      const now = performance.now()
      const left = Math.max(0, end.current - now)
      if (!r.done) setMs(left)
      const elapsed = r.waveMs * r.waves - left
      const boundary =
        !r.done &&
        (elapsed >= (r.wave + 1) * r.waveMs ||
          (elapsed >= r.wave * r.waveMs + 8500 && r.remaining > (r.waves - r.wave) * r.waveMs - 8500))
      if (
        !running &&
        !acting.current &&
        (now - last >= (r.done ? 4000 : 3000) || (boundary && now - last > 150))
      ) {
        running = true
        last = now
        void sync().finally(() => {
          running = false
        })
      }
    }, 100)
    return () => {
      clearInterval(tick)
      sequence.current++
    }
  }, [id])
  if (!round)
    return (
      <main className="loading">
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn secondary" onClick={() => navigate('/')}>
              Return home
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </main>
    )
  return (
    <>
      {round.done ? (
        <Results round={round} player={player} open={open} play={play} move={sync} />
      ) : (
        <Floor round={round} ms={ms} move={sync} busy={busy} quit={() => setQuitting(true)} />
      )}
      {error && (
        <button className="notification" role="alert" onClick={() => sync()}>
          {error} <RotateCcw size={14} />
        </button>
      )}
      {quitting && (
        <Modal label="Forfeit round" close={() => setQuitting(false)}>
          <h2>Forfeit this round?</h2>
          <p className="subtle">This counts as a loss with zero credits. The clock is still running.</p>
          <div className="result-actions">
            <button className="btn secondary" onClick={() => setQuitting(false)}>
              Keep playing
            </button>
            <button disabled={busy} className="btn primary" onClick={() => sync('resign')}>
              Forfeit
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
