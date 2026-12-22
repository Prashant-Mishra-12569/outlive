# Outlive

**The website died. Your money didn't.**

Outlive gets your money out of a Stellar wallet or app after its website is
gone. Your fingerprint is enough. Nothing has to be prepared before.

This is day one. What exists so far:

| Part | State |
|---|---|
| Exit contract (`contracts/exit`) | Written and tested, not deployed yet |
| Guides contract (`contracts/registry`) | Written and tested, not deployed yet |
| Full rescue test (`tests/rescue`) | Passes locally with a real passkey account |
| Wallet finder (`packages/core`) | Works, tested |
| Real fingerprint test (`gate-1`) | Ready to run |
| Website, extension, one-command demo | Not built yet |

## Run the tests

    cargo test        needs Rust, the right version installs itself
    npm install
    npm test          needs Node 22.12 or newer

MIT licence
