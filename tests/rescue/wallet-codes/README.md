# The real codes

These files are copies from Stellar. The name of each file is its fingerprint (SHA-256), and a
test checks that. They are used in tests only.

| File | What it is |
|---|---|
| `1b5f4534…` | Smart Account Kit wallet, the oldest that we accept |
| `203e2970…` | The same, after the repair of [GHSA-jpg9-m7w4-c7wc](https://github.com/OpenZeppelin/stellar-contracts/security/advisories/GHSA-jpg9-m7w4-c7wc) |
| `c514d35e…` | Smart Account Kit wallet, the newest |
| `verifier-e63a030d…` | The contract that checks a passkey signature |

They are built from [Stellar contracts](https://github.com/OpenZeppelin/stellar-contracts) by OpenZeppelin (MIT).

The files that start with `passkey-kit` are wallets made with [passkey-kit](https://github.com/stellar/passkey-kit)
([MIT](LICENCE-passkey-kit.txt), Copyright (c) 2024 Tyler van der Hoeven). In the first four anybody can replace the passkey. The makers
[say so themselves](https://github.com/stellar/passkey-kit/blob/main/docs/legacy-wallet-upgrade.md).

| Files | How the wallet writes down a passkey |
|---|---|
| `0c0a264d…`, `19868df3…` | The oldest form |
| `b62f6221…`, `c5509dfa…` | The second form, also in the newer `c079d3a4…`, `ecd990f0…` and `e45c42b9…` |
| `fdefad64…`, `502ea4e7…`, `97ce0478…` | The newest form, with an end in seconds |
