import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, mock, test } from 'node:test';
import {
  Connection, Keypair, PublicKey, SYSVAR_SLOT_HASHES_PUBKEY, SystemProgram, Transaction,
} from '@solana/web3.js';
import { draw, settle } from '../client.mjs';
import abi from '../interface.json' with { type: 'json' };

const uuid = '57ea8538-87ab-4d20-a21f-6567525afafb';
const id = Buffer.from(uuid.replaceAll('-', ''), 'hex');
const program = new PublicKey(abi.program);
const [round] = PublicKey.findProgramAddressSync([Buffer.from('round'), id], program);
const [identity] = PublicKey.findProgramAddressSync([Buffer.from('identity')], program);
const payer = Keypair.generate();
const seed = Buffer.alloc(32, 0xab);
const digest = 'ce'.repeat(32);
const sent = [];
const previous = process.env.GPU_RUSH_PAYER_PATH;
const originalServer = abi.server;
let dir;

function discriminator(name) {
  return createHash('sha256').update(name).digest().subarray(0, 8);
}

function receipt(phase = 1) {
  const data = Buffer.concat([
    discriminator('account:Round'), id, new PublicKey(abi.queue).toBuffer(), Buffer.of(phase),
    seed, Buffer.alloc(40),
  ]);
  return { owner: program, data };
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gpu-rush-'));
  const path = join(dir, 'temporary.json');
  await writeFile(path, JSON.stringify([...payer.secretKey]), { mode: 0o600 });
  process.env.GPU_RUSH_PAYER_PATH = path;
  abi.server = payer.publicKey.toBase58();
  mock.method(globalThis, 'fetch', () => assert.fail('Tests must not access the network'));
  mock.method(Connection.prototype, 'getLatestBlockhash', async () => ({
    blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 123,
  }));
  mock.method(Connection.prototype, 'sendRawTransaction', async function (raw, options) {
    assert.equal(this.rpcEndpoint, 'https://api.devnet.solana.com');
    assert.equal(options.preflightCommitment, 'confirmed');
    assert.ok(!options.skipPreflight);
    const tx = Transaction.from(raw);
    assert.ok(tx.verifySignatures());
    assert.ok(tx.feePayer.equals(payer.publicKey));
    assert.equal(tx.instructions.length, 1);
    assert.ok(tx.instructions[0].programId.equals(program));
    sent.push(tx.instructions[0]);
    return `signature-${sent.length}`;
  });
  mock.method(Connection.prototype, 'confirmTransaction', async (strategy, commitment) => {
    assert.equal(commitment, 'confirmed');
    assert.equal(strategy.signature, `signature-${sent.length}`);
    return { value: { err: null } };
  });
});

after(async () => {
  mock.restoreAll();
  abi.server = originalServer;
  if (previous === undefined) delete process.env.GPU_RUSH_PAYER_PATH;
  else process.env.GPU_RUSH_PAYER_PATH = previous;
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('draw signs the Anchor request and waits for a ready callback', async t => {
  let polls = 0;
  t.mock.method(Connection.prototype, 'getAccountInfo', async (address, commitment) => {
    assert.ok(round.equals(address));
    assert.equal(commitment, 'confirmed');
    return receipt(polls++);
  });
  const result = await draw(uuid.toUpperCase());
  assert.equal(polls, 2);
  assert.deepEqual(result, { seed: seed.toString('hex'), signature: `signature-${sent.length}` });
  const { keys, data } = sent.at(-1);
  assert.deepEqual(keys.map(k => k.pubkey.toBase58()), [
    abi.server, round.toBase58(), abi.queue, identity.toBase58(), abi.vrf,
    SYSVAR_SLOT_HASHES_PUBKEY.toBase58(), SystemProgram.programId.toBase58(),
  ]);
  assert.deepEqual(keys.map(k => k.isWritable), [true, true, true, false, false, false, false]);
  assert.deepEqual(keys.map(k => k.isSigner), [true, false, false, false, false, false, false]);
  assert.deepEqual(data.subarray(0, 24), Buffer.concat([discriminator('global:request'), id]));
  assert.equal(data.length, 40);
});

test('settle encodes a UUID, little-endian u32 scores and raw ledger digest', async () => {
  const signature = await settle(uuid, 277, 267, digest.toUpperCase());
  assert.equal(signature, `signature-${sent.length}`);
  const { keys, data } = sent.at(-1);
  assert.deepEqual(keys.map(k => k.pubkey.toBase58()), [abi.server, round.toBase58()]);
  assert.ok(keys[0].isSigner && keys[1].isWritable && !keys[1].isSigner);
  assert.deepEqual(data, Buffer.concat([
    discriminator('global:settle'), id, Buffer.from('150100000b010000', 'hex'), Buffer.from(digest, 'hex'),
  ]));
});

test('draw rejects spoofed, truncated, mismatched, settled and unknown receipts', async t => {
  let account;
  t.mock.method(Connection.prototype, 'getAccountInfo', async () => account);
  for (const offset of [0, 8, 24]) {
    account = receipt();
    account.data[offset] ^= 1;
    await assert.rejects(draw(uuid), /Invalid GPU Rush/);
  }
  account = { ...receipt(), owner: SystemProgram.programId };
  await assert.rejects(draw(uuid), /Invalid GPU Rush/);
  account = { ...receipt(), data: Buffer.alloc(89) };
  await assert.rejects(draw(uuid), /Invalid GPU Rush/);
  for (const phase of [2, 3]) {
    account = receipt(phase);
    await assert.rejects(draw(uuid), /already settled/);
  }
});

test('invalid game inputs cannot send a transaction', async () => {
  const count = sent.length;
  for (const bad of [42, '', uuid.slice(1), 'z' + uuid.slice(1)]) {
    await assert.rejects(draw(bad), /UUID/);
    await assert.rejects(settle(bad, 1, 2, digest), /UUID/);
  }
  for (const bad of [NaN, 2.5, -1, 2 ** 32, '0']) {
    await assert.rejects(settle(uuid, bad, 0, digest), /Scores/);
    await assert.rejects(settle(uuid, 0, bad, digest), /Scores/);
  }
  for (const bad of [null, 'zz'.repeat(32), digest.slice(1)]) {
    await assert.rejects(settle(uuid, 0, 0, bad), /digest/);
  }
  assert.equal(sent.length, count);
});

test('missing, malformed or unauthorized keypair fails closed before RPC', async () => {
  const count = sent.length;
  const path = process.env.GPU_RUSH_PAYER_PATH;
  try {
    delete process.env.GPU_RUSH_PAYER_PATH;
    await assert.rejects(draw(uuid), /GPU_RUSH_PAYER_PATH/);
    process.env.GPU_RUSH_PAYER_PATH = 'relative';
    await assert.rejects(draw(uuid), /absolute/);
    const malformed = join(dir, 'invalid.json');
    await writeFile(malformed, 'not-json');
    process.env.GPU_RUSH_PAYER_PATH = malformed;
    await assert.rejects(draw(uuid), { message: 'Cannot read a valid GPU Rush server keypair' });
    process.env.GPU_RUSH_PAYER_PATH = path;
    abi.server = originalServer;
    await assert.rejects(settle(uuid, 1, 2, digest), /program authority/);
  } finally {
    process.env.GPU_RUSH_PAYER_PATH = path;
    abi.server = payer.publicKey.toBase58();
  }
  assert.equal(sent.length, count);
});
