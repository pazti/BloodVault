#!/usr/bin/env bash
# BloodVault ninety second demo. Live Blood Client data, sealed vault proof.
set -e
cd "$(dirname "$0")"
export BLOODVAULT_PASSPHRASE="${BLOODVAULT_PASSPHRASE:-demo-passphrase-change-me}"
export BLOODVAULT_FILE="${BLOODVAULT_FILE:-bloodvault.rizz}"
WALLET="${1:-11111111111111111111111111111111}"
rm -f "$BLOODVAULT_FILE"
node src/cli.js init
node src/cli.js watch add "$WALLET" --label demo-wallet
node src/cli.js rule add "$WALLET" --type any_move --threshold 0.000001
node src/cli.js sync --limit 10
node src/cli.js feed --limit 10
node src/cli.js alerts
node src/cli.js holders EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
node src/cli.js status
node src/cli.js verify
echo "Blood Client ended the RPC bill. BloodVault ends the indexer bill and the watchlist leak."
echo "Build your backend. Own your database."
