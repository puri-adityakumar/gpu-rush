import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { workerClient } from '../client.mjs'
import abi from '../interface.json' with { type: 'json' }

test('Worker routes base-layer writes and checks the confirmed receipt before reporting settlement', async (t) => {
  const server = Keypair.generate()
  const original = abi.server
  abi.server = server.publicKey.toBase58()
  t.after(() => { abi.server = original })
  const client = workerClient(JSON.stringify([...server.secretKey]))
  const uuid = randomUUID()
  const id = Buffer.from(uuid.replaceAll('-', ''), 'hex')
  const [round] = PublicKey.findProgramAddressSync([Buffer.from('round'), id], new PublicKey(abi.program))
  const seed = Buffer.alloc(32, 7)
  const data = Buffer.concat([
    Buffer.from(abi.round), id, new PublicKey(abi.queue).toBuffer(), Buffer.of(1), seed, Buffer.alloc(40),
  ])
  let writes = 0
  let accounts
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'devnet-router.magicblock.app')
    const req = JSON.parse(options.body)
    const reply = result => Response.json({ jsonrpc: '2.0', id: req.id, result })
    if (req.method === 'getBlockhashForAccounts') {
      accounts = req.params[0]
      assert.ok(accounts.includes(round.toBase58()))
      assert.equal(accounts.includes(abi.queue), writes === 0)
      return reply({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 200 })
    }
    if (req.method === 'sendTransaction') {
      const tx = Transaction.from(Buffer.from(req.params[0], 'base64'))
      assert.ok(tx.verifySignatures())
      assert.equal(tx.feePayer.toBase58(), abi.server)
      const ix = tx.instructions[0]
      assert.deepEqual(ix.keys.filter(k => k.isWritable).map(k => k.pubkey.toBase58()), accounts)
      assert.deepEqual(ix.data.subarray(0, 8), Buffer.from(writes ? abi.settle : abi.request))
      if (writes) {
        data[56] = 2
        ix.data.copy(data, 89, 24)
      }
      return reply(`signature-${++writes}`)
    }
    assert.equal(req.method, 'getAccountInfo')
    assert.equal(req.params[0], round.toBase58())
    assert.equal(req.params[1].commitment, 'confirmed')
    return reply({
      context: { slot: 1 },
      value: { owner: abi.program, executable: false, lamports: 1000000, rentEpoch: 0, data: [data.toString('base64'), 'base64'] },
    })
  })
  assert.deepEqual(await client.draw(uuid), { seed: seed.toString('hex'), signature: 'signature-1' })
  assert.equal(await client.settle(uuid, 267, 199, '22'.repeat(32)), 'signature-2')
  assert.equal(writes, 2)
})
