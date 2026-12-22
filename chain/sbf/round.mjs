import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { FailedTransactionMetadata, LiteSVM } from 'litesvm'
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import abi from '../interface.json' with { type: 'json' }

test('SBF: consume a fixture callback, reject other signers and settle exactly once', () => {
  const vm = new LiteSVM().withSigverify(false)
  const payer = Keypair.generate()
  const programId = new PublicKey(abi.program)
  const server = new PublicKey(abi.server)
  const id = Buffer.alloc(16, 5)
  const [round] = PublicKey.findProgramAddressSync([Buffer.from('round'), id], programId)
  const [oracle] = PublicKey.findProgramAddressSync(
    [Buffer.from('identity'), programId.toBuffer()],
    new PublicKey(abi.vrf),
  )
  vm.airdrop(payer.publicKey, 2000000000n)
  vm.addProgramFromFile(programId, 'target/deploy/gpu_rush.so')
  const data = Buffer.concat([
    Buffer.from(abi.round),
    id,
    new PublicKey(abi.queue).toBuffer(),
    Buffer.alloc(73),
  ])
  vm.setAccount(round, { data, owner: programId, lamports: 10000000, executable: false, rentEpoch: 0 })
  function run(signer, payload, ok) {
    vm.expireBlockhash()
    const tx = new VersionedTransaction(
      new TransactionMessage({
        payerKey: payer.publicKey,
        recentBlockhash: vm.latestBlockhash(),
        instructions: [
          {
            programId,
            data: payload,
            keys: [
              { pubkey: signer, isWritable: false, isSigner: true },
              { pubkey: round, isWritable: true, isSigner: false },
            ],
          },
        ],
      }).compileToV0Message(),
    )
    tx.sign([payer])
    const result = vm.sendTransaction(tx)
    if (result instanceof FailedTransactionMetadata) {
      assert.ok(!ok, result.meta().logs().join('\n'))
    } else assert.ok(ok)
    return Buffer.from(vm.getAccount(round).data)
  }
  const random = Buffer.alloc(32, 8)
  const consume = Buffer.concat([
    createHash('sha256').update('global:consume').digest().subarray(0, 8),
    random,
    id,
  ])
  const scores = Buffer.from([210, 0, 0, 0, 176, 0, 0, 0])
  const settle = Buffer.concat([Buffer.from(abi.settle), id, scores, Buffer.alloc(32, 11)])
  assert.equal(run(server, settle, false)[56], 0)
  assert.equal(run(server, consume, false)[56], 0)
  const ready = run(oracle, consume, true)
  assert.equal(ready[56], 1)
  assert.deepEqual(
    ready.subarray(57, 89),
    createHash('sha256').update('gpu-rush/seed/v1').update(id).update(random).digest(),
  )
  assert.deepEqual(run(oracle, consume, false), ready)
  assert.deepEqual(run(oracle, settle, false), ready)
  const receipt = run(server, settle, true)
  assert.equal(receipt[56], 2)
  assert.deepEqual(receipt.subarray(89, 97), scores)
  assert.deepEqual(run(server, settle, false), receipt)
})
