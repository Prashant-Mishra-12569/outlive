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
