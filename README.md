# Outlive

**The website died. Your money didn't.**

Outlive gets your money out of a Stellar wallet or app after its website is
gone. Your passkey is enough. Nothing has to be prepared before.

## What works and what does not

| Part | State on 23 December 2026 |
|---|---|
| Exit contract (`contracts/exit`) | On testnet, tested. It moved 100 XLM between two ordinary accounts |
| Guides contract (`contracts/registry`) | On testnet, tested. Holds one guide |
| A passkey signs after its site is gone (`gate-1`) | Works on `localhost` with a real finger on a phone |
| Full rescue with a passkey (`tests/rescue`) | Works in a local test only, not on testnet yet |
| Wallet finder (`packages/core`) | Same address as the official passkey-kit package. Smart Account Kit not compared yet |
| Website, extension, one-command demo | Not built yet |
| Security audit | Not done. The contracts are on testnet only |

Contract addresses and every transaction: [EVIDENCE.md](EVIDENCE.md)

We broke the contracts on purpose in 45 small ways, and the tests noticed all 45:
[docs/mutation-test.md](docs/mutation-test.md)

## Run the tests

    cargo test        needs Rust, the right version installs itself
    npm install
    npm test          needs Node 22.12 or newer

## Put the contracts on testnet yourself

    npm run deploy    needs Rust and Stellar CLI 30.1 or newer

It makes its own free testnet account. It replaces `deployments/testnet.json`.

MIT licence
