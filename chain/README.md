# GPU Rush · optional Solana devnet adapter

This directory is standalone. The public keys in `programs/gpu-rush/src/lib.rs`
are configured for GPU Rush devnet. No signing material is included. The local tests
do not connect to devnet, require a wallet, fund accounts, or request real randomness.

## Build and test locally

From `chain/` with Node 24, npm and stable Rust:

```sh
npm ci --ignore-scripts
npm test
cargo build --locked --release
cargo test --locked
ANCHOR_IDL_BUILD_PROGRAM_PATH="$PWD/programs/gpu-rush" cargo test --locked --features idl-build
```

Once dependencies are cached, add `--offline` to `npm ci` and Cargo commands.
Keep `Cargo.lock`: the Anchor language crate **and its macros** must stay aligned at
1.0.2. MagicBlock's `ephemeral-rollups-sdk` is pinned to 0.18.0 (`anchor`, `vrf`).

The native tests call the Anchor entrypoint with synthetic accounts and stubbed Solana
syscalls. They inspect the real SDK's signed CPI instruction, exercise the callback and
settlement guards, and verify the Node wire layout. Node tests generate a temporary
signer, verify signed transactions and mock RPC responses.

For a compiled-program check, install `cargo-build-sbf` 4.6.0 and run:

```sh
cargo build-sbf --arch v0 --manifest-path programs/gpu-rush/Cargo.toml -- --locked
npm run test:sbf
```

This runs the binary in LiteSVM against a pending account and fixed callback fixture.
The local VM simulates signer identities without validating signatures; the program
still enforces both addresses and round state. The test checks account bytes, the
ordinary instruction compute budget, rejected identities, replay protection and
single settlement. It does not run MagicBlock's external oracle or verify a live draw.

## Preparing a future devnet build

Use an Anchor 1.0.2 CLI and Solana CLI with `cargo-build-sbf` and compatible platform
tools. Keep all private files outside the application, web root and source archives.

1. Prepare **separate** devnet-only program, deployer and game-server keypairs. Never
   give the server deployment authority. Set `GPU_RUSH_PAYER_PATH` on the server to an
   absolute path to the game-server's 64-byte Solana JSON keypair file (permissions
   `0600`); never pass the bytes or a browser wallet. Obtain the public address with
   `solana-keygen pubkey "$GPU_RUSH_PAYER_PATH"`.
2. Put that **public address only** in `SERVER`. Set `declare_id!` and
   `[programs.devnet].gpu_rush` in `Anchor.toml` to the program keypair's public
   address. The deployer wallet in `Anchor.toml` is for the CLI only. The server
   address is enforced by the compiled program; rotation requires a program upgrade.
3. Run `npm run interface` to regenerate `interface.json` directly from the Rust
   program and MagicBlock constants. Rerun the tests above, then run
   `cargo build-sbf --arch v0 --manifest-path programs/gpu-rush/Cargo.toml -- --locked` with
   the Solana tools installed. Check the program address and signer again before any
   separately authorized devnet deployment. Do not distribute `target/`.
4. Only enable the game adapter after deployment and testing against **devnet**.
   The client uses `https://api.devnet.solana.com` with `confirmed` commitment.
   Program deployment, VRF requests, rent and transactions require devnet SOL.
   Nothing in this adapter takes deposits, moves player funds, or pays winners.

## Server contract

Import `draw` and `settle` from `chain/client.mjs` on the server only. Authenticate and
rate-limit the game endpoints. Generate a unique UUID per round on the server and keep
the matching action ledger and account mapping off-chain.

- `await draw(roundId)` returns `{ seed, signature }`. The lowercase 64-hex-character
  seed is available **only** after an authenticated callback; the signature identifies
  the confirmed **request**, not the separate fulfillment transaction.
- `await settle(roundId, playerScore, botScore, digestHex)` returns the confirmed
  settlement signature. Both scores are unsigned 32-bit integers. Supply the
  64-character SHA-256 hex digest of the game's canonical action ledger, not raw actions
  or personal data. Preserve the exact ledger bytes to verify the digest later.

`draw` waits up to roughly 60 seconds after request confirmation for the callback.
Timeout is not cancellation. Do not silently substitute local randomness, retry a draw
under the same ID, or grant repeated rerolls. Reconcile uncertain transactions by
checking the round PDA and transaction history. A late callback can still fulfill a
pending round. There is no reset/close instruction; one persistent receipt and its rent
are retained per requested UUID.

## What the receipt proves

The PDA seeds are `["round", UUID as 16 bytes]` under the GPU Rush program. Anchor
`init` and the fixed server signer allow one request. Its caller seed hashes the UUID
and a fresh 16-byte server nonce. The only allowed queue is MagicBlock's base-layer
`DEFAULT_QUEUE`, not a delegated rollup or local test queue. An Anchor signer constraint
requires the SDK's scoped identity derived from `["identity", GPU Rush program ID]`
under MagicBlock's VRF program. The address is explicitly calculated at compile time
to stay inside the normal compute budget. The callback checks the pending ID, PDA and queue,
then stores `SHA256("gpu-rush/seed/v1" || UUID bytes || VRF output)` for this round.

The 129-byte account holds an 8-byte Anchor discriminator, UUID (16), queue (32),
phase (1: `0` pending, `1` ready, `2` settled), derived seed (32), two little-endian
u32 scores and ledger digest (32). The server can settle only once after fulfillment.
The public seed is not a secret. The game server, not Solana, validates actions and
computes scores; the receipt commits to the server's claim, not a proof of fair play.

MagicBlock references: [VRF quickstart](https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/how-to-guide/quickstart),
[best practices](https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/how-to-guide/best-practices),
[security](https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/introduction/security).
