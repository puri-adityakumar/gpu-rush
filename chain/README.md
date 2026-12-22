# GPU Rush · Solana devnet

[Back to the game](../README.md) · [Anchor program](programs/gpu-rush/src/lib.rs) · [Node client](client.mjs) · [Wire interface](interface.json)

One MagicBlock VRF request sets the six markets for a round. A second server transaction records the result. Players don't need wallets, and individual trades stay off-chain. The Node client uses the Solana devnet RPC. The Cloudflare Worker uses MagicBlock’s devnet router with `getBlockhashForAccounts` and reads the round account over HTTP to confirm the callback and settlement. Both use the base layer, not delegated rollups.

## Verified devnet round

**Program:** [`9xu6CtfVzaycKTx7EmP8XkzgWdbhjDdPgnnfgcc2ZUc6`](https://explorer.solana.com/address/9xu6CtfVzaycKTx7EmP8XkzgWdbhjDdPgnnfgcc2ZUc6?cluster=devnet) · deployed at [slot 535751791](https://explorer.solana.com/block/535751791?cluster=devnet) with Agave CLI 4.5.0. The deployed program bytes matched the `--arch v3` build.

Round `11c9ed89-393b-4070-9a5f-03d92fe3cc7d` finished **297–206**. Its [round account](https://explorer.solana.com/address/HDsRqqbvgkjxpCqTw6etJvGHo3NBDu9qzZMezmLsVahG?cluster=devnet) was verified at finalized commitment in phase 2, with a matching seed and final-state digest.

| Transaction | What changed |
| --- | --- |
| [1. Request](https://explorer.solana.com/tx/29gLmSnKYFLbtxRVCT9BbJERcZE94NutBKgUaVU7qNPdn7RJJkzQj3GFHzLp6zXQ15eKj5gq3N2sDzEvDtbPY3GZ?cluster=devnet) | The authorized server created the round account and requested randomness from MagicBlock's base-layer queue. |
| [2. Callback](https://explorer.solana.com/tx/2GgeSiA4tvt4qMzNTw7d5f6uGomrHqW6DrwGTbszaaUDjcGcUpMtcTaC8siFEtmMsh4fkiQUUA8dzTxcp8mDyfsM?cluster=devnet) | The program checked the scoped VRF signer and pending round, stored the derived seed and marked the round ready. |
| [3. Settlement](https://explorer.solana.com/tx/MmmC4LT5JTkGNUGXkmvTzAuqxWiydDn4bHpQ1eMVW9mJVEvN2yqMoB9xmk4HymVZrw8rasn3tQFB6tJmGrYdYD8?cluster=devnet) | The server submitted both scores and the final-state digest. The program prevents a second settlement. |

### Public Cloudflare match

The same flow ran through the [public site](https://gpu-rush.kumar-adityapuri-ff7.workers.dev/) in a fresh guest session. Round `275efc5a-02a6-4b0c-93f0-3b3e8d100d83` finished **267–199**. The [round account](https://explorer.solana.com/address/FL4Vr3KCQ5fmn2kv2gPtZ8u2JaBSPojYsUWw84vkBtDi?cluster=devnet) holds both scores in phase 2.

[VRF request](https://explorer.solana.com/tx/5bPMcSW4GJdYievn2bm24RRiWn1jP4rqzeixUpkaXBJSFAKWjNib1Lg6u3NQ92iiwvsCkmBFVQWGRfQ393cjvTJz?cluster=devnet) → [authenticated callback](https://explorer.solana.com/tx/3DVAEdjSkJtbpLSuqS9J4KPvxPtEzpnc8dFUD4kmYyBwBiQSdeGxwBo9uEkq16ZPENzWAPbaSUT8fJ6pRC8JkhGK?cluster=devnet) → [settlement](https://explorer.solana.com/tx/2aQ23dCFQrpoKwrky8dvh6hGdjSzQXWgYoELTpUih6ELQZgVbeWysWurK6q2jh9LWKjoSmzefwAyrxV57xjS5YD?cluster=devnet).

The Worker sponsors up to 24 draw attempts per rolling hour across all players. Requests consume devnet SOL even when someone leaves a game. A Durable Object alarm settles expired rounds even if the browser is closed. This is a devnet demonstration with a finite sponsor balance, not a production payments service.

## What the receipt proves

The round account is a program-derived address (PDA) with seeds `["round", UUID as 16 bytes]`. Only the compiled `SERVER` signer can initialize and settle it. Only MagicBlock's scoped VRF identity can fulfill it. The program checks the round ID, phase and `DEFAULT_QUEUE`.

The seed is `SHA256("gpu-rush/seed/v1" || UUID bytes || VRF output)`. Use its lowercase hex representation with [`market(seed, wave)`](../server/market.mjs) for waves `0` through `5`. Anyone can compute future quotes as soon as the seed is public.

The 129-byte account has the following layout:

| Byte offsets (inclusive) | Value |
| --- | --- |
| 0–7, 8–23, 24–55 | Anchor discriminator, round UUID, queue public key |
| 56 | Phase: `0` pending, `1` ready, `2` settled |
| 57–88 | Derived seed |
| 89–92, 93–96 | Player and Byte scores, little-endian `u32` |
| 97–128 | SHA-256 digest of the final serialized game state |

The [game server](../server/routes.mjs) validates actions and computes scores. It hashes the exact UTF-8 bytes of the stored `JSON.stringify(state)` value, including the action ledger. Verifying that digest requires the original serialized state, not just the visible action history. The chain records the server's claim; it doesn't replay trades or prove fair play.

## Test locally

Run from `chain/` with Node.js 24.13+, npm and stable Rust. No wallet, SOL or live oracle is required.

```sh
npm ci --ignore-scripts
npm test
cargo test --locked
ANCHOR_IDL_BUILD_PROGRAM_PATH="$PWD/programs/gpu-rush" cargo test --locked --features idl-build
```

Node tests sign transactions with a temporary keypair and mock RPC responses. Native Rust tests stub Solana syscalls, inspect the SDK request, check callback and settlement guards, and compare the Rust and Node interfaces. Keep `Cargo.lock` aligned with Anchor 1.0.2 and `ephemeral-rollups-sdk` 0.18.0.

### LiteSVM only: build v0

The pinned LiteSVM tests require a separate **v0** binary. **Do not deploy it.** With `cargo-build-sbf` installed, run:

```sh
cargo build-sbf --arch v0 --manifest-path programs/gpu-rush/Cargo.toml -- --locked
npm run test:sbf
```

LiteSVM loads `target/deploy/gpu_rush.so` and simulates signer identities with signature verification disabled. It checks a fixed callback fixture, rejected signers, replay protection and single settlement, not the live oracle. Both build commands write to the same path. Always rebuild for **v3** before deploying.

## Run your own devnet instance

The deployed program only accepts its configured server key. For an independent instance, deploy your own program with your own signer. No private keys are included.

1. Prepare separate devnet-only program, deployer and server keypairs. Keep private files outside the repository and web root. Fund the deployer and server with devnet SOL for deployment, requests, transactions and account rent. Never grant the game server upgrade authority.
2. Set `declare_id!` in [the program](programs/gpu-rush/src/lib.rs) and `programs.devnet.gpu_rush` in [Anchor.toml](Anchor.toml) to the new program public key. Set `SERVER` to the server **public key**. Rotating it requires a program upgrade.
3. From `chain/`, run `npm run interface` to regenerate `interface.json`, then rerun the local tests. With Agave CLI and SBF tools installed, build the **v3** binary required by devnet:

   ```sh
   cargo build-sbf --arch v3 --manifest-path programs/gpu-rush/Cargo.toml -- --locked
   ```

4. Deploy `target/deploy/gpu_rush.so` to **devnet** with the matching program keypair and separate deployer. Verify the address and deployed bytes. On the server, set `GPU_RUSH_PAYER_PATH` to the absolute path of the server's 64-byte Solana JSON keypair file (permissions `0600`). Protect funded endpoints with rate limits before exposing them publicly.
5. From the repository root, [install and build the game](../README.md#run-locally), then run `RUSH_MODE=devnet npm start`. The adapter connects to Solana devnet at `confirmed` commitment. The game keeps local and devnet data separate.

## Server behavior

- `draw(roundId)` submits a request for a fresh UUID, polls the round account for about 60 seconds after confirmation and returns `{ seed, signature }`. The signature identifies the **request**, not the callback. The game starts only after fulfillment and never substitutes server randomness on failure.
- `settle(roundId, playerScore, botScore, digestHex)` returns the confirmed settlement signature. Both scores are unsigned 32-bit integers, and `digestHex` is a 64-character SHA-256 hex string.

A timeout doesn't cancel a transaction. Check the PDA and transaction history before retrying: a late callback can still fulfill a pending request. There is no reset or close instruction, so each request retains a rent-funded account.

[MagicBlock VRF quickstart](https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/how-to-guide/quickstart) · [Security](https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/introduction/security)
