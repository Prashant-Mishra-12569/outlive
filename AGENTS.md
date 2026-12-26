# Running Outlive

One command starts the demo:

    npm ci && npm run demo

- Needs: Node 22.12 or newer, and internet. No keys and no environment variables.
- Uses: Stellar testnet. It makes its own accounts and gets free test money for them.
- Takes: about 2 minutes. The first run also downloads a test browser.
- Prints: a link for every transaction.

Other commands:

| Command | What it does | Needs |
|---|---|---|
| `npm test` | Type checks and tests of the packages, the extension and the wallet finder | Nothing else |
| `cargo test` | Contract tests | Rust. `rust-toolchain.toml` installs the right version |
| `npm run web` | Keeps the website running on http://localhost:4180 | Nothing else |
| `npm run build` | Builds the website, and the extension into `apps/extension/dist/chrome-mv3` | Nothing else |
| `npm run check -- --wallet C...` | Tells wallet teams if their users could leave without them | Internet |
| `npm run test:pages` | Opens the pages at several sizes | Test browser |
| `npm run test:rescue` | A rescue through every screen of the extension, on testnet | Internet, test browser |
| `npm run test:one-by-one` | The way for real money, with test money: one token at a time, without our contract | Internet, test browser |
| `npm run test:own-money` | A wallet with 5 XLM, its website deleted, and a rescue, with test money | Internet, test browser |
| `npm run test:real-money` | The screens for real money on a private network, and the switch that pauses them | Docker, test browser |
| `npm run test:kit-wallets` | Rescues of old passkey-kit wallets, on testnet | Internet, test browser |
| `npm run test:no-screens` | A rescue without the screens, and three refused attacks, on testnet | Internet, test browser |
| `npm run build:site -w @outlive/demo` | Builds the sample wallet site into `demo/dist/wallet-site` | Nothing else |

Where things are:

| Folder | What is in it |
|---|---|
| `contracts/` | The rescue contract, an older exit contract and a sample app |
| `packages/core/` | Finds a wallet, tries a rescue, builds and checks the approval |
| `apps/extension/` | The Chrome extension that uses the passkey of the old site |
| `apps/web/` | The website, where the new wallet signs |
| `demo/` | The scripts, and a sample wallet site of its own |
| `deployments/testnet.json` | Contract addresses and transactions |

Known limits: "What works and what does not" in [EVIDENCE.md](EVIDENCE.md), and [SECURITY.md](SECURITY.md).

Rescues with real money are beta. One setting pauses them, `packages/ui/src/real-rescues.ts`.
