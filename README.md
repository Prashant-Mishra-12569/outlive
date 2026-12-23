# Outlive

**The website died. Your money didn't.**

Outlive gets your money out of a Stellar wallet or app after its website is
gone. Your passkey is enough. Nothing has to be prepared before.

[Website](https://outlive-stellar.vercel.app) · [Every transaction](EVIDENCE.md) · [Security](SECURITY.md)

![A rescue on our website: the wallet is ready, its website is gone, the passkey finds the wallet again, the tokens are out](docs/images/try-a-rescue.png)

## Who it is for

- **People** whose wallet or app website disappeared. A passkey works only on the
  website that made it. When that site is gone, the money is still on Stellar, but the door is not.
- **Wallet teams** who want to know today: if we shut down, can our users leave?

## How to run

You need Node 22.12 or newer and internet. No keys, no wallet, no settings.

    git clone https://github.com/Prashant-Mishra-12569/outlive
    cd outlive
    npm ci
    npm run demo

This one command makes a passkey wallet on Stellar testnet, turns its website off,
rescues the money with the real extension, and shows three attacks that Stellar refused.
Every transaction has a link. It takes one to two minutes. The first run also downloads a
test browser. On Linux it may need `npx playwright install-deps chromium` once.

The passkey reader is virtual here, and a script presses the buttons.
[A person did it by hand too](EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website).

| Other commands | |
|---|---|
| `npm run demo -- --show` | The same in a window that you can watch |
| `npm run verify` | Checks our saved transactions and contracts on Stellar again |
| `npm run web` | Opens the website on your computer, at <http://localhost:4180> |
| `npm run check -- --wallet C...` | Can users leave this wallet? |
| `npm test` and `cargo test` | All tests. `cargo test` needs Rust, the right version installs itself |

GitHub runs the tests, and the demo on Linux, from a fresh clone on every push: [tests.yml](.github/workflows/tests.yml)

## Try it with your own passkey

**In one minute, on a computer or a phone:** open
<https://outlive-stellar.vercel.app/try>. You make a real passkey wallet with 100 test
XLM. Then its website disappears: the page loads again and knows nothing about the
wallet. You get the money out with the passkey alone. There is nothing to install,
because this passkey belongs to our own page.

**A wallet of another website** needs our Chrome extension, because a browser gives a
passkey only to the site that made it. A passkey on your phone needs Bluetooth on the phone
and the computer.

1. Make a wallet on our small sample site, <https://tea-caddy-wallet.vercel.app>. Its money is not real.
2. Go to <https://outlive-stellar.vercel.app/rescue> on a computer. It gives you the
   extension and shows how to add it to Chrome.
3. Follow the steps. The sample site is still there, so Outlive warns you first.

To use the extension from this repository: `npm ci && npm run build`, then load the
folder `apps/extension/dist/chrome-mv3` in `chrome://extensions` with Developer mode on.

## If you make a wallet: can your users leave?

    npm run check -- --wallet C...

It only reads from Stellar, and finds the network by itself. It ends with 0 when users can
leave, 1 when they cannot leave with Outlive, and 2 when it could not check. For automatic
tests: `npm run -s check -- --wallet C... --json`. The same check is a page:
<https://outlive-stellar.vercel.app/check>

## What works and what does not

State on 23 December 2026.

| Part | State | Proof |
|---|---|---|
| A person rescues a wallet from a deleted website | Works on testnet. A finger on a phone found the wallet, and a laptop PIN approved the exit | [transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc), [the full story](EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website) |
| One-command demo | Works on testnet with the real extension and a virtual passkey reader | [one run](EVIDENCE.md#one-command-shows-it-all), [script](demo/demo.mjs) |
| Someone else's passkey, a changed amount, a changed address | All three refused by testnet, nothing moved | [transactions](EVIDENCE.md#three-attacks-in-the-same-run-all-refused) |
| Every screen of the extension and the page for the new wallet | Works on testnet, also in a run that causes every problem it can | [transaction](https://stellar.expert/explorer/testnet/tx/39b05d8b8da1927707fed8f7de6501003bf01827c9441fc8bd8a51ba8175401d), [script](demo/rescue.mjs), [tests](apps/extension/test) |
| Only a browser: our page online, the extension from its download button, and a wallet of another website | Works on testnet with a virtual passkey reader | [transaction](https://stellar.expert/explorer/testnet/tx/51788fdf1a7bc21e6fcb5fed865ff173773680b3bf8624dcfd5a37139c9bb8dd), [script](demo/online.mjs) |
| Try page: make a wallet, lose its website, rescue it | Works on testnet with a virtual passkey reader. Not yet tried with a real finger | [transaction](https://stellar.expert/explorer/testnet/tx/fb6fd8d7bd2bf3e6502d94c71c4db561eb73f0fba50b4815abb55bded08afcf3), [script](demo/pages.mjs) |
| Leaving Phoenix with your own wallet | On mainnet we ran trials only and sent no real exit yet. On testnet a full exit works, stake included, in a pool that runs Phoenix's own code | [transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a), [the full story](EVIDENCE.md#leaving-phoenix), [tests](packages/core/test/phoenix-exit.test.ts) |
| Home page: looks inside an address, tries an exit from every Phoenix pool | Works. It reads live from Stellar mainnet and moves nothing | [script](demo/pages.mjs), [tests](packages/core/test/phoenix.test.ts) |
| Sample app: a savings app of our own that never had a website | On testnet. Anyone can try the exit on our home page without a wallet | [real exit](https://stellar.expert/explorer/testnet/tx/c78145f1fe7958f885c46c2529daae9576d092174c6372230af8e2189f6b572e), [address](EVIDENCE.md#the-sample-app), [tests](contracts/sample-app/src/test.rs) |
| Check for wallet teams | Works on testnet. It reads mainnet too, but we have not run it on a mainnet passkey wallet. It does not test the passkey itself | [our sample wallet](EVIDENCE.md#the-check-for-wallet-teams), [tests](packages/core/test/check.test.ts) |
| Wallet finder | Same address as the passkey-kit package and as a real Smart Account Kit wallet | [test](tests/finder/passkey-kit.test.js), [rescue script](demo/gate-2.mjs) |
| Exit contract and guides contract | On testnet. The guides contract holds one guide | [exit tests](contracts/exit/src/test.rs), [guides tests](contracts/registry/src/test.rs), [addresses](EVIDENCE.md#contracts) |
| Every page works for a screen reader and with the Tab key alone | Tested by a script at two sizes, not yet by a person who needs it | [script](demo/pages.mjs) |
| Wallets made with passkey-kit | We find the address, but cannot move the tokens yet | [test](tests/finder/passkey-kit.test.js) |
| The rescue of another site's passkey on a phone | Not possible. Phone browsers do not run our extension | |
| Rescue of wallets on mainnet | Not yet. Our exit contract is on testnet only, until experts have checked it | |
| Security audit | Not done | [what we did instead](SECURITY.md) |

We broke the contracts on purpose in 69 small ways, and the tests noticed all 69:
[docs/mutation-test.md](docs/mutation-test.md)

## How it works

1. **Find.** A passkey wallet's address follows from the passkey and a public name that
   the wallet kits use. So the passkey alone tells us the address.
2. **Try.** We run the whole exit as a trial on Stellar. Nothing moves. If anything is
   not as expected, we stop.
3. **Approve.** Your passkey signs one exact exit: these tokens, these amounts, this new
   wallet, for about 5 minutes.
4. **Move.** Your new wallet signs too and pays the network cost. Our
   [exit contract](contracts/exit/src/lib.rs) moves everything in one step and compares the
   balances. If one amount is too small, nothing moves.

There is no server and no fee. We never see a key.

## Put the contracts on testnet yourself

    npm run deploy              needs Rust and Stellar CLI 30.1 or newer
    npm run deploy -- sample    only the sample app, next to the exit contract that is there
    npm run deploy -- pool      only the sample pool with Phoenix's code

It makes its own free testnet account. It replaces `deployments/testnet.json`.

## More tests with a real browser

    npm run test:pages     all pages at several sizes, without 3D, with less movement,
                           for a screen reader, and with the Tab key alone
    npm run test:live      the same pages with the real Stellar. It does whole rescues on testnet
    npm run test:rescue    every screen of the extension, with every problem that we can cause
    npm run test:online    our page online, the extension it offers, a wallet of another site online
    npm run gate-2         a rescue without the screens, and three attacks

## Thanks

To OpenZeppelin for the account contracts, to the makers of Smart Account Kit and
passkey-kit, and to CopeyBara, which showed a fire exit for Ethereum apps before us.
Everyone is in [CREDITS.md](CREDITS.md).

MIT licence
