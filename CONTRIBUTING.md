# Contributing to GPU Rush

For a bug, describe the smallest sequence that reproduces it. For a new game mechanic, explain how it would change a decision during a 15-second market. Please discuss changes to scoring, storage or the on-chain interface before starting a large patch.

Report suspected vulnerabilities [privately](SECURITY.md), not in a public issue or pull request.

## Start with simulation

Fork the repository, create a branch and follow the [local setup](README.md#run-locally). Use Node.js 24.13+ and npm. You don’t need devnet credentials to develop or test the game.

| Area | Start here | Check with |
| --- | --- | --- |
| Trading floor, accounts and navigation | [React client](src/) | [Browser tests](e2e/game.spec.mjs) |
| Prices, bot strategy and payouts | [Market engine](server/market.mjs) | [Market tests](test/market.test.mjs) |
| Sessions, round timing and persistence | [API routes](server/routes.mjs) | [API tests](test/api.test.mjs) |
| Worker bindings and SQLite adapter | [Worker](server/worker.mjs) | [Worker preview](README.md#architecture) |
| Draws and settlement | [Client](chain/client.mjs) and [program](chain/programs/gpu-rush/src/lib.rs) | [Chain tests](chain/README.md#test-locally) |

## Verify your change

Run these commands from the repository root for gameplay or UI changes:

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The build type-checks the client. The browser suite uses a production build, temporary data and port `4395`. It plays a full 90-second round. If Chromium is already installed, set `CHROMIUM_PATH` to its executable instead of downloading another copy.

- For a gameplay fix, add a regression test with a fixed seed or clock. Check what happens at the market boundary as well as during a market.
- For UI changes, check a phone-sized viewport and desktop. Include screenshots with any private account data removed.
- For chain changes, run the [separate SDK and Rust checks](chain/README.md#test-locally). Keep the generated interface in sync with the program. Don’t use a funded signer for tests.

## Open a pull request

Keep the change focused. Describe what players or operators will notice, link the issue if there is one, and list the checks you actually ran. Note anything you couldn’t verify.

Don’t include credentials, session cookies, local databases or build output. Submit only code you can license under [MIT](LICENSE). For new art, audio or video, document its source and permission to distribute it. Existing game art and demo media are excluded from the code license.
