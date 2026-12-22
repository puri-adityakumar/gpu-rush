export type Player = {
  handle: string | null
  mode: 'local' | 'devnet'
  active: string | null
  history: {
    id: string
    started: number
    score: number
    bot: number
    resigned: number
    draw: string | null
    receipt: string | null
  }[]
  stats?: { games: number; wins: number; best: number; average: number }
}
export type Leader = { handle: string; games: number; wins: number; best: number }
export type Round = {
  id: string
  started: number
  remaining: number
  waveMs: number
  wave: number
  waves: number
  revision: number
  worth: number
  cash: number
  botCash: number
  bag: number[]
  prices: number[]
  trend: number[][]
  trades: number
  completed: number
  done: boolean
  resigned?: boolean
  issue?: string
  contracts: { title: string; needs: number[]; filled: boolean; payout: number }[]
  offer: { type: number; price: number; filled: boolean }
  ledger: { time: number; message: string; amount: number; bot: boolean }[]
  draw: string | null
  receipt: string | null
}
export type Dialog = 'login' | 'signup' | 'password' | 'brief' | 'guide' | 'quit' | null
export type Open = (name: Dialog) => void
export type Move = (kind: string, index?: number) => Promise<void>
export const art = ['spark', 'vector']
export const models = ['Spark', 'Vector']
export const timecode = (secs: number) =>
  `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`
export const navigate = (path: string) => {
  location.hash = path
}
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Unable to connect.')

export async function request<T>(route: string, body?: object): Promise<T> {
  const response = await fetch(
    `/api${route}`,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Rush': '1' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Unable to connect.')
  return data
}

let audio: AudioContext | undefined
export function tone(kind: string, enabled: boolean) {
  if (!enabled || !window.AudioContext) return
  audio ??= new AudioContext()
  const ctx = audio
  if (ctx.state === 'suspended') void ctx.resume()
  const notes: Record<string, number[]> = {
    buy: [330, 440],
    sell: [523, 392],
    run: [523, 659, 784],
    trade: [494, 622, 831],
    start: [330, 494, 659],
    win: [392, 523, 659, 784, 1047],
    loss: [330, 294, 247],
    wave: [740],
  }
  ;(notes[kind] || [550]).forEach((hz, i) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime + i * 0.082
    osc.type = 'square'
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.028, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.16)
  })
}
