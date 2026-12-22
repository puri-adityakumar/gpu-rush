import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Connection, Keypair, PublicKey, SYSVAR_SLOT_HASHES_PUBKEY, SystemProgram,
  Transaction, TransactionInstruction, clusterApiUrl, sendAndConfirmTransaction,
} from '@solana/web3.js';
import abi from './interface.json' with { type: 'json' };

const programId = new PublicKey(abi.program);
const queue = new PublicKey(abi.queue);
const identity = PublicKey.findProgramAddressSync([Buffer.from('identity')], programId)[0];
const commitment = 'confirmed';
const options = {
  commitment,
  fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(10_000) }),
};

class WorkerConnection extends Connection {
  async submit(tx, payer, keys) {
    const accounts = keys.filter(k => k.isWritable || k.pubkey.equals(payer.publicKey)).map(k => k.pubkey.toBase58());
    const response = await options.fetch(this.rpcEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBlockhashForAccounts', params: [accounts] }),
    });
    const { result } = await response.json();
    if (!result?.blockhash) throw new Error('Router did not return a base-layer blockhash');
    tx.recentBlockhash = result.blockhash;
    tx.feePayer = payer.publicKey;
    tx.sign(payer);
    return this.sendRawTransaction(tx.serialize(), { preflightCommitment: commitment, maxRetries: 3 });
  }
}

async function loadPayer(secret) {
  const path = process.env.GPU_RUSH_PAYER_PATH;
  if (!secret && (!path || !isAbsolute(path))) {
    throw new Error('Set GPU_RUSH_PAYER_PATH to an absolute Solana keypair file path');
  }
  let payer;
  try {
    const bytes = JSON.parse(secret || await readFile(path, 'utf8'));
    if (!Array.isArray(bytes) || bytes.length !== 64 ||
        !bytes.every(x => Number.isInteger(x) && x >= 0 && x <= 255)) {
      throw new Error();
    }
    payer = Keypair.fromSecretKey(Uint8Array.from(bytes));
  } catch {
    throw new Error('Cannot read a valid GPU Rush server keypair');
  }
  if (payer.publicKey.toBase58() !== abi.server) {
    throw new Error('Server keypair does not match the program authority');
  }
  return payer;
}

function roundAddress(roundId) {
  if (typeof roundId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(roundId)) {
    throw new TypeError('Expected a round UUID');
  }
  const id = Buffer.from(roundId.replaceAll('-', ''), 'hex');
  const [address] = PublicKey.findProgramAddressSync([Buffer.from('round'), id], programId);
  return { id, address };
}

function meta(pubkey, isWritable = false, isSigner = false) {
  return { pubkey, isWritable, isSigner };
}

async function submit(rpc, payer, keys, data) {
  const tx = new Transaction().add(new TransactionInstruction({ programId, keys, data }));
  if (rpc instanceof WorkerConnection) return rpc.submit(tx, payer, keys);
  return sendAndConfirmTransaction(rpc, tx, [payer], {
    commitment, maxRetries: 3, abortSignal: AbortSignal.timeout(45_000),
  });
}

function readSeed({ owner, data }, id) {
  if (!owner.equals(programId) || data.length !== abi.size ||
      !data.subarray(0, 8).equals(Buffer.from(abi.round)) ||
      !data.subarray(8, 24).equals(id) ||
      !data.subarray(24, 56).equals(queue.toBuffer())) {
    throw new Error('Invalid GPU Rush round account');
  }
  switch (data[56]) {
    case 0: return null;
    case 1: return data.toString('hex', 57, 89);
    default: throw new Error('Round is already settled or has an invalid phase');
  }
}

async function requestDraw(rpc, secret, roundId) {
  const { id, address } = roundAddress(roundId);
  const payer = await loadPayer(secret);
  const signature = await submit(rpc, payer, [
    meta(payer.publicKey, true, true), meta(address, true), meta(queue, true),
    meta(identity), meta(new PublicKey(abi.vrf)), meta(SYSVAR_SLOT_HASHES_PUBKEY),
    meta(SystemProgram.programId),
  ], Buffer.concat([Buffer.from(abi.request), id, randomBytes(16)]));

  const deadline = Date.now() + 60_000;
  do {
    const account = await rpc.getAccountInfo(address, commitment);
    const seed = account && readSeed(account, id);
    if (seed) return { seed, signature };
    await sleep(750);
  } while (Date.now() < deadline);
  throw new Error(`MagicBlock callback timed out for ${roundId} (request ${signature})`);
}

async function recordScores(rpc, secret, roundId, playerScore, botScore, digestHex) {
  const { id, address } = roundAddress(roundId);
  for (const score of [playerScore, botScore]) {
    if (!Number.isInteger(score) || score < 0 || score > 0xffff_ffff) {
      throw new RangeError('Scores must be unsigned 32-bit integers');
    }
  }
  if (typeof digestHex !== 'string' || !/^[\da-f]{64}$/i.test(digestHex)) {
    throw new TypeError('Expected a 32-byte ledger digest in hex');
  }
  const scores = Buffer.alloc(8);
  scores.writeUInt32LE(playerScore);
  scores.writeUInt32LE(botScore, 4);
  const payer = await loadPayer(secret);
  const result = Buffer.concat([scores, Buffer.from(digestHex, 'hex')]);
  const signature = await submit(rpc, payer, [
    meta(payer.publicKey, false, true), meta(address, true),
  ], Buffer.concat([Buffer.from(abi.settle), id, result]));
  if (rpc instanceof WorkerConnection) {
    for (let i = 0; i < 15; i++) {
      await sleep(1000);
      const account = await rpc.getAccountInfo(address, commitment);
      if (account?.owner.equals(programId) && account.data[56] === 2 && account.data.subarray(89).equals(result)) {
        return signature;
      }
    }
    throw new Error('Settlement not confirmed');
  }
  return signature;
}

function client(rpc, secret) {
  return {
    draw: (id) => requestDraw(rpc, secret, id),
    settle: (id, player, bot, digest) => recordScores(rpc, secret, id, player, bot, digest),
  };
}

export function workerClient(secret) {
  if (!secret) throw new Error('Missing devnet signer');
  return client(new WorkerConnection('https://devnet-router.magicblock.app', options), secret);
}

export const { draw, settle } = client(new Connection(clusterApiUrl('devnet'), options));
