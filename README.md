<h1 align="center"><a href="https://gpu-rush.kumar-adityapuri-ff7.workers.dev/"><img src="docs/banner.png" alt="GPU Rush — 90 seconds. 6 markets. Beat Byte." width="100%"></a></h1>

<p align="center">
  <a href="https://gpu-rush.kumar-adityapuri-ff7.workers.dev/"><strong>Play now</strong></a> &nbsp;·&nbsp;
  <a href="https://gpu-rush.kumar-adityapuri-ff7.workers.dev/demo/">Watch the 60-second demo</a> &nbsp;·&nbsp;
  <a href="#solana-devnet">Verify a round</a> &nbsp;·&nbsp;
  <a href="#run-locally">Run locally</a>
</p>

**Your best customer is also your opponent.** In GPU Rush, you buy Spark and Vector passes to run AI contracts. Byte, your bot rival, offers a premium for one pass per market. Take the deal and Byte earns a commission. Hold out and the price could fall.

Play as a guest without a wallet. The public game uses MagicBlock randomness on Solana devnet. Credits, jobs and GPU passes are simulated. No real money or compute changes hands.

![The trading floor in market two: Spark costs 13 credits, Vector costs 22, and the player leads Byte 153–110.](docs/gameplay.png)

## Your first round

1. **Start with 100 credits and four slots.** Select **Play now → Start round**, buy a Spark pass, then run **Voice clone**. The job consumes the pass and pays you immediately.
2. **Check the profit.** In the screenshot, **Data pipeline** pays 73 credits. One Spark and two Vectors cost 13 + 22 + 22 = 57. That’s a 16-credit profit.
3. **Beat Byte.** Every 15 seconds, prices, jobs and offers change. Byte takes the best profitable job it can afford and earns 2 credits whenever you accept its offer.

After six markets, unused passes sell at the final price minus 2 credits each. The higher balance wins. Leaving the page won’t pause the clock.

Sign up from your guest session to keep your runs and join the leaderboard. **My runs** shows your latest 20 results. Rankings use your best score, excluding forfeits.

## Solana devnet

One MagicBlock verifiable random function (VRF) draw sets all six markets. The clock starts only after the [program](https://explorer.solana.com/address/9xu6CtfVzaycKTx7EmP8XkzgWdbhjDdPgnnfgcc2ZUc6?cluster=devnet) authenticates the callback and the server reads the seed. If the draw fails, the round doesn’t start. There’s no fallback to simulated randomness.

![Devnet flow: the server requests a draw, MagicBlock calls back, six markets run off-chain, and the server settles the result.](docs/round-flow.svg)

### Follow a 297–206 win

<p align="center">
  <a href="chain/README.md#verified-devnet-round"><img src="docs/receipt.png" width="360" alt="Devnet result: 297 credits to Byte’s 206, with 12 contracts and 6 bot trades."></a>
</p>

| Solana Explorer | What to check |
| --- | --- |
| [1. Request](https://explorer.solana.com/tx/29gLmSnKYFLbtxRVCT9BbJERcZE94NutBKgUaVU7qNPdn7RJJkzQj3GFHzLp6zXQ15eKj5gq3N2sDzEvDtbPY3GZ?cluster=devnet) | The authorized server creates the [round account](https://explorer.solana.com/address/HDsRqqbvgkjxpCqTw6etJvGHo3NBDu9qzZMezmLsVahG?cluster=devnet) and requests randomness. |
| [2. Callback](https://explorer.solana.com/tx/2GgeSiA4tvt4qMzNTw7d5f6uGomrHqW6DrwGTbszaaUDjcGcUpMtcTaC8siFEtmMsh4fkiQUUA8dzTxcp8mDyfsM?cluster=devnet) | The program checks MagicBlock’s signer and stores the seed. |
| [3. Settlement](https://explorer.solana.com/tx/MmmC4LT5JTkGNUGXkmvTzAuqxWiydDn4bHpQ1eMVW9mJVEvN2yqMoB9xmk4HymVZrw8rasn3tQFB6tJmGrYdYD8?cluster=devnet) | The server records both scores and a digest of the final state. The program prevents a second settlement. |

**What’s verifiable?** Anyone can [recompute the markets](chain/README.md#what-the-receipt-proves) from the public seed, including future quotes. The server validates trades and calculates scores off-chain. The receipt records the server’s result; it doesn’t independently prove that every move was valid.

## Run locally

Use **Node.js 24.13+** and npm. Local simulation needs no signer, Solana tools or external services.

```sh
git clone https://github.com/puri-adityakumar/gpu-rush.git
cd gpu-rush
npm ci
npm run dev
```

Open [localhost:4173](http://localhost:4173). For the production build, stop the dev server and run `npm run build` followed by `npm start`. See [Contributing](CONTRIBUTING.md) for tests and browser setup.

## Architecture

![React talks to the Express game API on Node or a Cloudflare Worker with a Durable Object. Both store rounds in SQLite. Only devnet uses the Solana program.](docs/architecture.svg)

The [React client](src/) sends moves to [shared Express routes](server/routes.mjs). The server owns the clock, checks inventory and move order, and runs the [market engine](server/market.mjs). Local and devnet games use separate storage.

- **[Node.js](server/index.mjs)** stores SQLite files under `RUSH_DATA` (default `./data`). Keep that directory on persistent disk outside the web root. Set `SECURE_COOKIES=1` behind HTTPS. `PORT` defaults to `4173`.
- **[Cloudflare Worker](server/worker.mjs)** serves static assets and routes API calls to a SQLite-backed Durable Object per mode. It bundles the [chain client](chain/client.mjs) even for local simulation.

<details>
<summary><strong>Preview the Worker or deploy your own devnet game</strong></summary>

From the repository root, install both dependency sets, build the client and preview in simulation mode:

```sh
npm ci
(cd chain && npm ci --ignore-scripts)
npm run build
npx wrangler dev
```

**For devnet**, follow the [chain guide](chain/README.md#run-your-own-devnet-instance) to deploy your own program, regenerate its interface and fund its authorized server keypair. An arbitrary key can’t sign for the existing program.

- **Node:** Set `GPU_RUSH_PAYER_PATH` to the absolute path of the server keypair file, then run `RUSH_MODE=devnet npm start`.
- **Worker:** Choose a unique Worker name in [wrangler.jsonc](wrangler.jsonc) and confirm your Cloudflare account. Run the commands below from the root. At the secret prompt, enter the server keypair’s 64-byte JSON array, **not** its path. Never put the key in a command or configuration file.

```sh
npx wrangler secret put GPU_RUSH_SIGNER
npx wrangler deploy --var RUSH_MODE:devnet
```

Setting a secret can deploy a Worker version immediately. Repeat the mode override on each devnet deployment; the checked-in configuration defaults to `local`.

</details>

## Contributing and license

[Contribution guide](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Solana program and tests](chain/README.md)

Original GPU Rush code is [MIT licensed](LICENSE). The artwork, documentation images, screenshots and demo media (including audio) are **not** covered by that grant. Fonts, icons and dependencies retain their own licenses. Keep `LICENSE` and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with browser builds.
