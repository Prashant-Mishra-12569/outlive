# Credits

Outlive has the [MIT licence](LICENSE). It stands on the work of these people.

## Thank you

- **OpenZeppelin** for the [Stellar account contracts](https://github.com/OpenZeppelin/stellar-contracts) (MIT).
  The wallets that we rescue run on them. [Our rescue test](tests/rescue/src/lib.rs) uses them and
  repeats two short examples of theirs. Two small [test files](contracts/registry/testdata/README.md) are theirs too.
- **[Smart Account Kit](https://github.com/stellar/smart-account-kit)** (Apache-2.0), which makes the
  passkey wallets in our sample sites and helps us build the approval.
- **[passkey-kit](https://github.com/stellar/passkey-kit)** (MIT). [A test](tests/finder/passkey-kit.test.js)
  compares our wallet finder with it.
- **[CopeyBara](https://ethglobal.com/showcase/copeybara-a74m0)**, which showed a fire exit for
  Ethereum apps before us.
- **[Phoenix](https://github.com/Phoenix-Protocol-Group/phoenix-contracts)** (GPL-3.0) for keeping its contract
  code public. Our sample pool on testnet is an unchanged copy of that code. It is ours, it holds
  test money, and Phoenix has nothing to do with it.

## Fonts

All three have the SIL Open Font License 1.1 and come from [Fontsource](https://fontsource.org).

| Font | Made by |
|---|---|
| Funnel Display, Funnel Sans | [The Funnel Project Authors](https://github.com/Dicotype/Funnel) |
| JetBrains Mono | [The JetBrains Mono Project Authors](https://github.com/JetBrains/JetBrainsMono) |

## Packages for the website, the extension and the scripts

These are the ones we chose ourselves. Each brings packages of its own, all listed in
[package-lock.json](package-lock.json).

| Package | Version | Licence |
|---|---|---|
| @stellar/stellar-sdk | 17.5.0, and 16.4.1 in one test | Apache-2.0 |
| smart-account-kit | 0.11.1 | Apache-2.0 |
| @stellar/freighter-api | 6.0.2 | Apache-2.0 |
| react, react-dom | 19.3.1 | MIT |
| passkey-kit (test only) | 0.20.1 | MIT |
| wxt | 0.21.5 | MIT |
| @wxt-dev/module-react | 1.2.2 | MIT |
| vite | 8.4.5 | MIT |
| @vitejs/plugin-react | 6.4.0 | MIT |
| vitest | 5.1.2 | MIT |
| esbuild | 0.28.2 | MIT |
| playwright | 1.66.1 | Apache-2.0 |
| axe-core (test only) | 4.14.1 | MPL-2.0 |
| typescript | 7.1.2 | Apache-2.0 |
| @types/node | 24.19.5 | MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-dom | 19.3.0 | MIT |

## Packages for the contracts

Only the first one is part of the contracts. The others are used in tests.

| Package | Version | Licence |
|---|---|---|
| [soroban-sdk](https://github.com/stellar/rs-soroban-sdk) | 30.1.0 | Apache-2.0 |
| [stellar-accounts](https://github.com/OpenZeppelin/stellar-contracts) | 0.8.0, commit `fccc8857` | MIT |
| [proptest](https://github.com/proptest-rs/proptest) | 1.12.0 | MIT or Apache-2.0 |
| [p256](https://github.com/RustCrypto/elliptic-curves) | 0.13.2 | Apache-2.0 or MIT |
| [sha2](https://github.com/RustCrypto/hashes) | 0.10.9 | MIT or Apache-2.0 |
| [base64](https://github.com/marshallpierce/rust-base64) | 0.22.1 | MIT or Apache-2.0 |
