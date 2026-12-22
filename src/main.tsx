import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  CircleHelp,
  Clock3,
  Gamepad2,
  LoaderCircle,
  Menu,
  Trophy,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { Account, Auth, Brief, HeroTitle, Leaderboard, Logo, PlayIcon, steps, Title } from './UI'
import { Game } from './Game'
import { message, navigate, request, tone, type Dialog, type Player, type Round } from './lib'
import './style.css'

function Home({ player, play }: { player: Player; play: () => void }) {
  return (
    <main>
      <section className="hero">
        <div className="city" aria-hidden="true" />
        <div className="shell hero-inside">
          <div className="hero-content">
            <div className="mode">
              <span className="signal" /> Single player <i /> <Clock3 size={14} /> 90 seconds
            </div>
            <HeroTitle />
            <p>Trade GPU passes, run AI contracts, and beat the bot in a 90-second market showdown.</p>
            <div className="hero-actions">
              <button className="btn primary" onClick={play}>
                <PlayIcon />
                {player.active ? 'Resume game' : 'Play now'}
              </button>
              <a
                className="btn secondary"
                href="#/how-to-play"
                onClick={() => document.getElementById('how-to-play')?.scrollIntoView()}
              >
                <BookOpen size={18} />
                How to play
              </a>
            </div>
            <div className="free">
              <Gamepad2 size={17} />
              {player.active
                ? 'Round in progress'
                : player.handle
                  ? 'Play for a new personal best'
                  : 'Free to play. No wallet required.'}
            </div>
          </div>
        </div>
      </section>
      <div className="shell">
        <section className="how" id="how-to-play">
          <div className="section-head">
            <Title>How to play</Title>
            <a href="#/rules" className="text-link">
              Full rules <ArrowRight size={16} />
            </a>
          </div>
          <div className="steps">
            {steps.map(([src, title, description], i) => (
              <article key={src}>
                <div className="step-art">
                  <img src={`/${src}.webp`} alt="" />
                  <span>0{i + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <Leaderboard player={player} play={play} compact />
      </div>
    </main>
  )
}

const path = () => location.hash.slice(1) || '/'

function App() {
  const [route, setRoute] = useState(path)
  const [player, setPlayer] = useState<Player | null>(null)
  const [problem, setProblem] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sound, setSound] = useState(localStorage.getItem('rush-sound') !== 'off')
  const [notice, setNotice] = useState('')
  const [startError, setStartError] = useState('')
  const previous = useRef('/')
  const roundId = route.match(/^\/round\/([a-f0-9-]+)$/)?.[1]
  const home = ['/', '/how-to-play', '/rules'].includes(route)
  async function refresh() {
    try {
      setPlayer(await request<Player>('/me'))
      setProblem('')
    } catch (e) {
      setProblem(message(e))
    }
  }
  useEffect(() => {
    void refresh()
    const change = () => {
      setRoute(path())
      setMenu(false)
      setDialog(null)
      if (!path().startsWith('/round/')) void refresh()
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const loaded = !!player
  useEffect(() => {
    if (!loaded) return
    if (route === '/how-to-play') document.getElementById('how-to-play')?.scrollIntoView()
    else if (route === '/rules') setDialog('guide')
    else window.scrollTo(0, 0)
    if (route !== '/rules') previous.current = route
    document.title =
      (roundId
        ? 'Trading floor'
        : route === '/leaderboard'
          ? 'Leaderboard'
          : route === '/account'
            ? 'Player profile'
            : 'Compute trading arcade') + ' · GPU Rush'
  }, [route, loaded, roundId])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 3000)
    return () => clearTimeout(t)
  }, [notice])
  useEffect(() => {
    if (!player?.active || roundId) return
    const interval = setInterval(refresh, 5000)
    return () => clearInterval(interval)
  }, [player?.active, roundId])
  function open(next: Dialog) {
    if (route === '/rules' && !next) {
      history.replaceState(null, '', `#${previous.current}`)
      setRoute(previous.current)
    }
    setMenu(false)
    setDialog(next)
  }
  function play() {
    setStartError('')
    if (player?.active) navigate(`/round/${player.active}`)
    else open('brief')
  }
  async function start() {
    if (busy) return
    setBusy(true)
    setStartError('')
    tone('start', sound)
    try {
      const round = await request<Round>('/rounds', {})
      setDialog(null)
      setPlayer((p) => p && { ...p, active: round.id })
      navigate(`/round/${round.id}`)
    } catch (e) {
      setStartError(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    try {
      await request('/auth/logout', {})
      setPlayer({ handle: null, mode: player!.mode, active: null, history: [] })
      setNotice('Logged out')
      navigate('/')
    } catch (e) {
      setNotice(message(e))
    }
  }
  function toggle() {
    setSound(!sound)
    localStorage.setItem('rush-sound', sound ? 'off' : 'on')
    tone('buy', !sound)
  }
  if (!player)
    return (
      <main className="loading">
        {problem ? (
          <>
            <p>Couldn’t reach the game server.</p>
            <button className="btn secondary" onClick={refresh}>
              Retry
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </main>
    )
  return (
    <div className="app">
      <header>
        <div className="shell topbar">
          <Logo />
          {!roundId && (
            <nav className={menu ? 'expanded' : ''} onClick={() => setMenu(false)}>
              <a href="#/" className={home && route === '/' ? 'selected' : ''}>
                Home
              </a>
              <a
                href="#/how-to-play"
                className={route === '/how-to-play' ? 'selected' : ''}
                onClick={() =>
                  route === '/how-to-play' && document.getElementById('how-to-play')?.scrollIntoView()
                }
              >
                How to play
              </a>
              <a href="#/leaderboard" className={route === '/leaderboard' ? 'selected' : ''}>
                Leaderboard
              </a>
              {player.handle && (
                <a href="#/account" className={route === '/account' ? 'selected' : ''}>
                  My runs
                </a>
              )}
            </nav>
          )}
          <div className="tools">
            {roundId && (
              <button
                className="icon"
                aria-label="Rules"
                title="Rules (clock keeps running)"
                onClick={() => open('guide')}
              >
                <CircleHelp size={20} />
              </button>
            )}
            <button
              className="icon volume"
              aria-label={sound ? 'Mute sound' : 'Enable sound'}
              title={sound ? 'Mute sound' : 'Enable sound'}
              onClick={toggle}
            >
              {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
            </button>
            <span className="divider" />
            {player.handle ? (
              <a href="#/account" className="user">
                <UserRound size={17} />
                <span>{player.handle}</span>
                <ChevronDown size={14} />
              </a>
            ) : (
              <>
                <button className="login" onClick={() => open('login')}>
                  Log in
                </button>
                <button className="btn primary small signup" onClick={() => open('signup')}>
                  Sign up <ArrowUpRight size={16} />
                </button>
              </>
            )}
            {!roundId && (
              <button
                aria-label={menu ? 'Close menu' : 'Open menu'}
                aria-expanded={menu}
                className="icon menu"
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X size={21} /> : <Menu size={21} />}
              </button>
            )}
          </div>
        </div>
      </header>
      {roundId ? (
        <Game
          key={roundId}
          id={roundId}
          player={player}
          refresh={refresh}
          open={open}
          sound={sound}
          play={play}
        />
      ) : route === '/account' ? (
        <Account player={player} play={play} open={open} logout={logout} />
      ) : route === '/leaderboard' ? (
        <main>
          <Leaderboard player={player} play={play} />
        </main>
      ) : (
        <Home player={player} play={play} />
      )}
      <footer>
        <div className="shell footer">
          <Logo />
          <span>{player.mode === 'local' ? 'Local simulation' : 'Solana devnet'} · No real funds</span>
          <a href="#/leaderboard">
            <Trophy size={15} />
            Leaderboard
          </a>
        </div>
      </footer>
      {(dialog === 'signup' || dialog === 'login' || dialog === 'password') && (
        <Auth
          key={dialog}
          type={dialog}
          open={open}
          guest={!!player.history.length}
          success={(p) => {
            if (p) setPlayer(p)
            if (dialog === 'login' && roundId) navigate('/account')
            setNotice(p ? `Signed in as ${p.handle}` : 'Password updated')
            open(null)
          }}
        />
      )}
      {(dialog === 'brief' || dialog === 'guide') && (
        <Brief
          open={open}
          guide={dialog === 'guide'}
          mode={player.mode}
          start={dialog === 'guide' ? () => open(null) : start}
          busy={busy}
          error={startError}
        />
      )}
      {notice && (
        <div role="status" className="notification">
          {notice}
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
