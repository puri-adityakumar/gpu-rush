import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, DURATION, market, newGame, resale, WAVE } from '../server/market.mjs'

const seed = 'ab'.repeat(32)
function move(g, kind, index = 0, wave = g.wave) {
  return act(g, { kind, index, wave }, wave * WAVE + 1000)
}

test('deterministic draw, rotating markets and quotes with two-credit spreads', () => {
  const g = newGame(seed)
  assert.deepEqual(g, newGame(seed))
  const start = g.cash
  assert.equal(move(g, 'buy'), null)
  assert.equal(g.cash + resale(g), start - 2)
  assert.equal(move(g, 'sell'), null)
  assert.equal(g.cash, start - 2)
  assert.match(move(g, 'sell'), /need/)
  assert.equal(g.cash, start - 2)
  advance(g, seed, WAVE)
  assert.deepEqual(g.prices, market(seed, 1).prices)
  assert.equal(g.wave, 1)
  assert.match(move(g, 'buy', 0, 0), /refreshed/)
})

test('rack, affordability, contract inputs and only one completion per job', () => {
  const g = newGame(seed)
  assert.match(move(g, 'run'), /more GPU/)
  for (let i = 0; i < 4; i++) assert.equal(move(g, 'buy'), null)
  assert.match(move(g, 'buy', 1), /full/)
  const cash = g.cash
  assert.equal(move(g, 'run'), null)
  assert.equal(g.cash, cash + g.contracts[0].payout)
  assert.equal(g.bag[0], 3)
  assert.match(move(g, 'run'), /Already/)
  assert.equal(g.completed, 1)
  g.cash = 0
  assert.match(move(g, 'buy', 1), /credits/)
  assert.match(move(g, 'buy', -1), /Invalid/)
  assert.match(move(g, 'cheat'), /Unknown/)
})

test('dealer premium, commission and one matching pass per wave', () => {
  const g = newGame(seed)
  const { type, price } = g.offer
  move(g, 'buy', 1 - type)
  assert.match(move(g, 'trade', 1 - type), /unavailable/)
  move(g, 'buy', type)
  const cash = g.cash
  assert.equal(move(g, 'trade', type), null)
  assert.equal(g.cash, cash + price)
  assert.equal(g.botCash, 102)
  assert.equal(g.trades, 1)
  move(g, 'buy', type)
  assert.match(move(g, 'trade', type), /unavailable/)
  advance(g, seed, WAVE)
  assert.equal(g.offer.filled, false)
})

test('catch-up, bot decisions and automatic liquidation are independent of polling', () => {
  for (let i = 0; i < 150; i++) {
    const s = `game-${i}`
    const g = newGame(s)
    move(g, 'buy', 1)
    const replay = structuredClone(g)
    for (let t = 0; t < DURATION; t += 200) advance(replay, s, t)
    const worth = replay.cash + resale(replay)
    advance(g, s, DURATION)
    advance(replay, s, DURATION)
    assert.deepEqual(g, replay)
    assert.equal(g.cash, worth)
    assert.equal(g.done, true)
    assert.deepEqual(g.bag, [0, 0])
    assert.equal(g.wave, 5)
    assert.ok(g.botCash > 100)
    advance(g, s, DURATION * 2)
    assert.deepEqual(g, replay)
    assert.match(move(g, 'sell'), /ended/)
  }
})
