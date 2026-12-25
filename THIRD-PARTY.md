# Licences of other people's software

Outlive's own code has the [MIT licence](LICENSE). This page lists what comes from others,
because their licences ask for it.

## Code in this repository that is not ours

- [Our rescue test](tests/rescue/src/lib.rs) repeats two short examples from OpenZeppelin's
  [Stellar contracts](https://github.com/OpenZeppelin/stellar-contracts) (MIT). They are used in that test only.
- [The wallet codes](tests/rescue/wallet-codes) are copies from Stellar, used in tests only. Four are built from the same
  project (MIT). The ten that start with `passkey-kit` are built from [passkey-kit](https://github.com/stellar/passkey-kit):
  MIT License, Copyright (c) 2024 Tyler van der Hoeven. [The licence text](tests/rescue/wallet-codes/LICENCE-passkey-kit.txt)

Our sample pool on testnet runs an unchanged copy of
[Phoenix's contracts](https://github.com/Phoenix-Protocol-Group/phoenix-contracts) (GPL-3.0). It is
ours, it holds test money, and Phoenix has nothing to do with it.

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
| [ed25519-dalek](https://github.com/dalek-cryptography/curve25519-dalek) | 2.2.0 | BSD-3-Clause |
| [p256](https://github.com/RustCrypto/elliptic-curves) | 0.13.2 | Apache-2.0 or MIT |
| [sha2](https://github.com/RustCrypto/hashes) | 0.10.9 | MIT or Apache-2.0 |
| [base64](https://github.com/marshallpierce/rust-base64) | 0.22.1 | MIT or Apache-2.0 |
