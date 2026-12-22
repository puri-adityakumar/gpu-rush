import { createHash } from 'node:crypto'

export const WAVE = 15000
export const WAVES = 6
export const DURATION = WAVE * WAVES
export const CAPACITY = 4
const gpu = ['Spark', 'Vector']
const jobs = [
  ['Voice clone', [1, 0]],
  ['Image batch', [2, 0]],
  ['Model tuning', [1, 1]],
  ['Video render', [0, 1]],
  ['World simulation', [0, 2]],
  ['Agent swarm', [2, 1]],
  ['Data pipeline', [1, 2]],
  ['Speech model', [1, 0]],
  ['Climate model', [0, 1]],
]

export function market(seed, wave) {
  const r = createHash('sha256').update(`${seed}:${wave}`).digest()
  const prices = [9 + (r[0] % 11), 18 + (r[1] % 16)]
  const first = wave === 0 ? 0 : r[2] % jobs.length
  const second = wave === 0 ? 2 : (first + 1 + (r[3] % (jobs.length - 1))) % jobs.length
  const contracts = [first, second].map((id, index) => {
    const [title, needs] = jobs[id]
    const payout = needs[0] * 15 + needs[1] * 26 + 6 + (r[4 + index] % 12)
    return { title, needs, payout, filled: false }
  })
  const type = r[6] % 2
  return { prices, contracts, offer: { type, price: prices[type] + 3 + (r[7] % 8), filled: false } }
}

export function newGame(seed) {
  return {
    wave: 0,
    cash: 100,
    botCash: 100,
    bag: [0, 0],
    completed: 0,
    trades: 0,
    botPlayed: false,
    ledger: [],
    trend: [],
    ...market(seed, 0),
  }
}

function log(game, time, message, amount, bot = false) {
  game.ledger.push({ time: Math.floor(time / 1000), message, amount, bot })
}

function botTurn(game, time) {
  const options = game.contracts
    .map((c) => ({
      ...c,
      cost: c.needs.reduce((sum, n, i) => sum + n * game.prices[i], 0),
    }))
    .filter((c) => c.cost <= game.botCash)
    .sort((a, b) => b.payout - b.cost - (a.payout - a.cost))
  const best = options[0]
  if (best && best.payout > best.cost) {
    game.botCash += best.payout - best.cost
    log(game, time, `Byte ran ${best.title}`, best.payout - best.cost, true)
  }
  game.botPlayed = true
}

export function advance(game, seed, elapsed) {
  while (!game.done) {
    const offset = game.wave * WAVE
    if (!game.botPlayed && elapsed >= offset + 8500) botTurn(game, offset + 8500)
    if (elapsed < offset + WAVE) return
    if (game.wave === WAVES - 1) {
      const sale = resale(game)
      if (sale) log(game, DURATION, 'Auto-sold remaining passes', sale)
      game.cash += sale
      game.bag = [0, 0]
      game.done = true
    } else {
      game.trend.push(game.prices)
      game.wave++
      game.botPlayed = false
      Object.assign(game, market(seed, game.wave))
    }
  }
}

export function resale(game) {
  return game.bag.reduce((sum, count, type) => sum + count * (game.prices[type] - 2), 0)
}

export function act(game, action, elapsed) {
  if (game.done || elapsed >= DURATION) return 'The round has ended.'
  if (action.wave !== game.wave) return 'Prices refreshed. Check the new market.'
  const { kind, index } = action
  if (index !== 0 && index !== 1) return 'Invalid selection.'
  const price = game.prices[index]
  if (kind === 'buy') {
    if (game.bag[0] + game.bag[1] >= CAPACITY) return 'Your rack is full.'
    if (game.cash < price) return 'Not enough credits.'
    game.cash -= price
    game.bag[index]++
    log(game, elapsed, `Bought ${gpu[index]}`, -price)
  } else if (kind === 'sell' || kind === 'trade') {
    if (!game.bag[index]) return 'You need that pass first.'
    const trade = kind === 'trade'
    const value = trade ? game.offer.price : price - 2
    if (trade) {
      if (game.offer.filled || game.offer.type !== index || game.botCash < value) return 'Offer unavailable.'
      game.offer.filled = true
      game.botCash += 2
      game.trades++
    }
    game.cash += value
    game.bag[index]--
    log(game, elapsed, trade ? `Sold ${gpu[index]} to Byte` : `Sold ${gpu[index]}`, value)
  } else if (kind === 'run') {
    const job = game.contracts[index]
    if (job.filled) return 'Already completed.'
    if (job.needs.some((n, i) => n > game.bag[i])) return 'You need more GPU passes.'
    game.bag = game.bag.map((n, i) => n - job.needs[i])
    job.filled = true
    game.completed++
    game.cash += job.payout
    log(game, elapsed, `Completed ${job.title}`, job.payout)
  } else return 'Unknown move.'
  return null
}
