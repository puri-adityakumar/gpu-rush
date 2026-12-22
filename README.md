# GPU Rush

[Play GPU Rush](https://gpu-rush.kumar-adityapuri-ff7.workers.dev/) · [Devnet integration](chain/README.md)

A 90-second, single-player GPU trading game. Play in a browser against Byte, an automated desk. The GPU passes, jobs, credits and payouts are simulated. No GPU rentals, real deposits or withdrawals take place.

**What makes a pass worth holding?** Every 15 seconds the market changes. Spend a pass on an AI job now, sell it to Byte, or keep it for a better price. Both players start with 100 credits. The hosted game uses server randomness. The separate Solana program and client have been tested locally, not yet verified against the live oracle.

## Run locally

Install Node.js 24.13 or newer with npm. In this folder run:

```sh
npm ci
npm run build
npm start
```

Open **http://localhost:4173**. The default mode is local; it needs no wallet, external services, environment variables or Solana installation. `npm run dev` runs the development server instead. All art and fonts are served locally.

Select **Play now → Start round**. In the first market, buy a Spark and run the Voice clone job. Check Byte's offer, then buy or save passes for the next market. You have four slots. Prices, jobs and the offer refresh every 15 seconds. A job consumes the required passes. The displayed net is the payout less the cost to buy those passes now. Byte independently runs its best profitable job each market, and earns a 2-credit commission on each deal it brokers for you. At 90 seconds, remaining inventory sells automatically. The higher balance wins.

Accounts use a player name and password. Registration from a guest session retains that guest's rounds. Logging into an existing account switches to that player's history instead. There is no email recovery. Signing out invalidates the current session; changing a password invalidates all other sessions. Account settings and the last 20 results are under **My runs**. Rankings show each registered player's best completed score, excluding forfeits. Leaving the page does not pause the game.

## Verify

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

The browser suite starts a separate local server on port 4395 with temporary data and plays a real 90-second round. Set `CHROMIUM_PATH` to use a system browser. The integration tests use an in-memory database and a simulated clock. For Anchor, SDK, devnet client and compiled-binary tests, see [chain/README.md](chain/README.md).

## Architecture and operations

- `src/`: React, TypeScript, Vite, responsive CSS, original pixel artwork, keyboard-accessible native dialogs and synthesized sound effects.
- `server/`: a single Node process serves the app and API. SQLite stores rounds, player accounts and hashed session tokens. All market quotes, inventory checks, time boundaries, trades, bot decisions and final scores run on the server. Passwords use salted scrypt.
- `PORT` defaults to `4173`. `RUSH_DATA` defaults to `./data`. Keep this location on persistent disk, outside the public directory. The server binds to `0.0.0.0`. Set `SECURE_COOKIES=1` when hosted behind HTTPS. The app expects same-origin API requests.
- For Node hosting, use one Node 24 instance with a persistent disk, not a static upload of `dist/`. Configure a trusted edge rate limiter before opening a funded devnet endpoint publicly. Don't distribute the SQLite database, cookies, keypair files or build directories.

## Cloudflare deployment

The public site serves the production build as Worker assets. `server/worker.mjs` sends API requests to one SQLite-backed Durable Object. The object uses the same Express routes and market logic as the Node server. It keeps player sessions, scores and rounds across requests and uses secure cookies. This deployment is simulation-only and needs no Solana signing key.

After `npm ci` and `npm run build`, use `npx wrangler dev` for a local preview or `npx wrangler deploy` to deploy to your Cloudflare account. The first deployment creates the storage class in `wrangler.jsonc`. Use a distinct Worker name for independent deployments.

## Solana status

The local mode uses server-generated random seeds. It never fabricates transaction signatures. The optional program and adapter are in `chain/`. **This archive does not contain a deployed program, private key, live transaction or Explorer proof.**

Follow [chain/README.md](chain/README.md) to configure fresh public addresses, build and test, fund separate devnet-only signers, and deploy. Install `chain/` dependencies separately. Then set `RUSH_MODE=devnet` and `GPU_RUSH_PAYER_PATH` on the server. Devnet and local data are stored separately. A round waits for the verified MagicBlock VRF callback before starting; an unsuccessful draw does not fall back to simulated randomness. The app displays Explorer links for confirmed requests and settlement receipts. The receipt records the scores and a SHA-256 digest of the final serialized game state including its action ledger. Pass inventory and individual trades remain server-side, not wallet-owned tokens. Scores are server-attested, not independently executed on-chain.

In devnet mode the server requests one draw per round rather than asking a player to sign each trade. The authenticated callback fixes a single seed for all six markets. An observer can use that seed and `server/market.mjs` to recompute the quotes. The settlement records the scores and a digest, not the full ledger. See [the receipt layout and trust boundaries](chain/README.md#what-the-receipt-proves).
