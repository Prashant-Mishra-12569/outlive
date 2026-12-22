# Guide format

A guide says how to leave one app. It is stored in the Outlive Guides contract
under the fingerprint (wasm hash) of the app's exact code, so it stops matching
when the app changes its code.

The files in `guides/` hold two things:

| Field | Meaning |
|---|---|
| `code` | The wasm hash the guide was written for, 64 hex characters |
| `body` | The guide itself. It is stored on Stellar as compact JSON, 4,096 bytes at most |

Inside `body`:

| Field | Meaning |
|---|---|
| `format` | Version of this format. Now `1` |
| `app` | Name for people to read |
| `network` | `mainnet` or `testnet`: where the app runs |
| `contract` | The app's contract address |
| `steps` | The calls to make, in order. Each has `call` and `args` |
| `args` | `name`, `type` (the contract's own type) and `value` (what to put there, in plain words) |
| `note` | Optional advice |

A guide is advice, not a command. Whoever uses it must check the fingerprint,
run a trial, and set a minimum to receive.
