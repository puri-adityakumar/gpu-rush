# Security policy

## Report a vulnerability

Use **Security → Report a vulnerability** on the [repository’s Security tab](https://github.com/puri-adityakumar/gpu-rush/security) if available. If the button is missing, open an issue titled **Private security contact requested** with no technical details. Wait for a private channel before sending the report.

Do not post sensitive details in a public issue, pull request, screenshot or log. Never send passwords, session cookies, secret keys, recovery phrases or database files, even in a private report.

Please include:

- The affected commit or deployment, runtime (Node or Worker) and mode (local or devnet).
- The impact, steps to reproduce with test data, and expected versus actual behavior.
- Any relevant redacted errors or public devnet transaction signatures.

Use your own local instance and test accounts. Don’t access another player’s data, stress the public service or spend the public signer’s devnet balance.

## Security boundaries

The server validates actions and computes scores. A devnet receipt records the server’s claim, not a replay of each trade. A published seed makes future market prices computable. See [what the receipt proves](chain/README.md#what-the-receipt-proves).

For a self-hosted game, use HTTPS and secure cookies. Keep databases and keypair files outside the repository and web root. Store the Worker signer as a secret, use a dedicated devnet-only server key, and keep upgrade authority separate. Rate-limit funded endpoints: each draw consumes devnet resources even if the player leaves.

If a signer leaks, stop funded requests and protect any remaining funds. Changing the authorized server public key requires a [program upgrade](chain/README.md#run-your-own-devnet-instance), not just a new environment variable.
