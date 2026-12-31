# BloodVault

**Blood Client reads every block with no RPC. BloodVault remembers what
matters to you in one sealed file nobody else can read.**

BloodVault is a Solana wallet tracker, alert engine and mini indexer built
for the Blood Client Hackathon (2 to 9 January 2027). It reads balances,
signatures, transactions and holder data from Blood Client hosted
JSON-RPC, classifies wallet events, fires user alert rules, and seals
watchlists, rules, indexed history, snapshots and alert receipts into one
encrypted `.rizz` file on the user device through the Rizzbase format.

No account. No hosted indexer. No watchlist handed to a server. Works
offline after sync. Portable by copying one file. Every fact carries the
slot it was exact at. Read only by design: public addresses only, no keys,
no signing, no trading, no token buying.

Build your backend. Own your database.

![BloodVault live web terminal](proof/web-terminal.svg)

![Rizzbase mascot holding a sealed file](web/mascot.svg)

## Run it

Web terminal, one click live demo:

```sh
npm start
# open http://localhost:4173 and press Run one click live demo
```

The terminal shows the live wallet feed, alerts firing, USDC holders
view and sealed vault proof, all read only through Blood Client.

CLI:

Node 20 or newer. No dependencies.

```sh
export BLOODVAULT_PASSPHRASE="your passphrase"
node src/cli.js init
node src/cli.js watch add <public wallet address> --label mine
node src/cli.js rule add <public wallet address> --type any_move --threshold 5
node src/cli.js sync
node src/cli.js feed
node src/cli.js alerts
node src/cli.js holders <mint address>
node src/cli.js status
node src/cli.js verify
```

Or the full live demo in one command:

```sh
bash demo.sh <public wallet address>
```

Tests, fully offline:

```sh
npm test
```

## How it works

1. Ingest, read only. `src/rpc.js` talks to
   `https://node.bloodclient.app/state/rpc` and the holders endpoint.
   Stale answers (error -32016) and empty balance arrays are labelled
   unknown, never dressed up as facts. That mirrors Blood Client own
   slot honesty: every balance is printed with the slot it is exact at.
2. Index and alerts. `src/engine.js` dedupes by signature, classifies
   SOL in, SOL out, touch, failed and unknown from pre and post balances,
   and evaluates data rules: any_move, sol_in_above, sol_out_above,
   balance_below, balance_above, each with a cooldown. Fired alerts seal
   a receipt into the vault.
3. Vault. `src/vault.js` is a byte compatible Rizzbase V1 implementation:
   Brainrot text encoding, AES 256 GCM, PBKDF2 HMAC SHA256 at 600,000
   iterations, 36 byte header as additional authenticated data. The same
   `bloodvault.rizz` file opens in the Rizzbase Blood SDK
   (github.com/Rizzbase/blood), the Go engine and the other SDKs.
   Collections: wallets, rules, events, alerts, snapshots.
4. Blood module. `blood/vault_summary.blood` opens the same file through
   the Rizzbase Blood SDK and prints collections with record counts.
   Verified on Blood 0.0.23 on 31 December 2026: SDK check ok, SDK tests
   3 of 3, lint 0 findings, module check ok, and the module opened the
   terminal sealed demo vault printing wallets 1, rules 1, events 10,
   alerts 4, snapshots 1. Same file, two SDKs, one format.

`verify` proves the vault protects itself: wrong passphrase fails, a
one character tamper fails, and a copied file reopens offline with full
history and no network.

## Proof

Full terminal output from the live demo run on 31 December 2026 is in
`proof/demo-output.txt`: live slot stamped balance, 10 events indexed,
4 alerts fired and sealed, holders view, and the verify proof (right
passphrase opens, wrong passphrase fails, tamper fails, offline copy
reopens). Tests pass 7 of 7 offline with `npm test`.

## Reuse disclosure

Rizzbase and its Blood SDK are our own published experimental work, built
before the hackathon. BloodVault ingest, engine, terminal, tests and demo
were built for this entry. Blood Client is consumed through its public
hosted RPC and holders endpoints. We did not run our own node: full state
needs a snapshot above 130 GB, which is not a hackathon task.

## Honest limits

- Blood Client transaction outcomes lag while snapshots confirm, and some
  transactions return empty balance arrays. BloodVault labels those events
  unknown instead of guessing.
- Hosted endpoints are free today with no stated uptime promise. The vault
  caches everything indexed, so feed, alerts and status work offline.
- Rizzbase Blood SDK is experimental, pre alpha and unaudited. Weak
  passphrases can be guessed offline by anyone holding the file.
- No price data, no signals, no financial advice. Tracker and alerts only.

## Pitch

Hosted trackers make users hand their watchlist, alert rules and wallet
history to somebody else server, then pay indexer rent forever. Blood
Client ended the RPC bill. BloodVault ends the indexer bill and the
watchlist leak: chain access with no RPC provider, memory in one sealed
file only the owner can open. Your database. Your device. Your keys.
