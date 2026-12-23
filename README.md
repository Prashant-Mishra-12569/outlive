# Outlive

**The website died. Your money didn't.**

Outlive gets your money out of a Stellar wallet or app after its website is
gone. Your passkey is enough. Nothing has to be prepared before.

**Website: <https://outlive-stellar.vercel.app>**

## See a real rescue in one minute

Open <https://outlive-stellar.vercel.app/try>, on a computer or a phone. You need a browser with passkeys, and nothing else.
You make a real passkey wallet on Stellar testnet, with 100 test XLM. Then its
website disappears: the page loads again and knows nothing about the wallet. You
get the money out with the passkey alone.

The same page on your own computer:

    npm ci
    npm run web       then open http://localhost:4180/try

This passkey belongs to our own page. A passkey of another site opens only through
[our Chrome extension](#use-the-extension-yourself).

## What works and what does not

| Part | State on 23 December 2026 | Proof |
|---|---|---|
| A person rescues a wallet from a deleted website | Works on testnet. A finger on a phone found the wallet, and a laptop PIN approved the exit | [transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc), [the full story](EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website) |
| Full rescue by a script | Works on testnet after the wallet's website is off, with a virtual passkey reader | [transaction](https://stellar.expert/explorer/testnet/tx/dd8f300427584b0ed7bcb5fecb946b85057f9f2ce4e594e86d60c9c9e0d76089), [script](demo/gate-2.mjs) |
| Someone else's passkey, a changed amount, a changed address | All three refused by testnet, nothing moved | [three transactions](EVIDENCE.md#three-attacks-refused) |
| Exit contract | On testnet | [tests](contracts/exit/src/test.rs), [address](EVIDENCE.md#contracts) |
| Guides contract | On testnet, holds one guide | [tests](contracts/registry/src/test.rs), [address](EVIDENCE.md#contracts) |
| A real finger signs after the site is gone | Works with a phone, also for a real web address that we deleted. No money moved in that test | [pictures](EVIDENCE.md#a-real-finger-23-december-2026) |
| Wallet finder | Same address as the passkey-kit package and as a real Smart Account Kit wallet | [test](tests/finder/passkey-kit.test.js), [rescue script](demo/gate-2.mjs) |
| One saved passkey signature | Checked without internet | [test](packages/core/test/sample.test.ts) |
| Rescue extension and the page for the new wallet | Work together on testnet, also in a run that causes every problem it can | [transaction](https://stellar.expert/explorer/testnet/tx/e37a7081ad1dd98d25012a9bd6a939dfc1736ed71e9c43fd29c4664f3183d142), [script](demo/rescue.mjs), [tests](apps/extension/test) |
| Wallets made with passkey-kit | We find the address, but cannot move the tokens yet | [test](tests/finder/passkey-kit.test.js) |
| Try page: make a test wallet, lose its website, rescue it with the passkey alone. Nothing to install | Works on testnet with a virtual passkey reader. Not yet tried with a real finger | [transaction](https://stellar.expert/explorer/testnet/tx/abc2e1c510952c1387460aaccefa5d46b1a3869d7274553fec12f7fc9dd62e42), [script](demo/pages.mjs) |
| Sample app: a savings app of our own that never had a website | On testnet. Anyone can try the exit on our home page without a wallet | [real exit](https://stellar.expert/explorer/testnet/tx/c78145f1fe7958f885c46c2529daae9576d092174c6372230af8e2189f6b572e), [address](EVIDENCE.md#the-sample-app), [tests](contracts/sample-app/src/test.rs) |
| Home page: looks inside an address, tries an exit from every Phoenix pool | Works. It reads live from Stellar mainnet and moves nothing | [script](demo/pages.mjs), [tests](packages/core/test/phoenix.test.ts) |
| Page to leave Phoenix with your own wallet | On mainnet it was tried with trials only, no real exit was sent yet. On testnet a full exit works, stake included, in a pool that runs Phoenix's own code | [transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a), [the full story](EVIDENCE.md#leaving-phoenix), [tests](packages/core/test/phoenix-exit.test.ts) |
| Page for wallet teams, one-command demo | Not built yet | |
| Security audit | Not done. The contracts are on testnet only | |

Contract addresses and every transaction: [EVIDENCE.md](EVIDENCE.md)

We broke the contracts on purpose in 69 small ways, and the tests noticed all 69:
[docs/mutation-test.md](docs/mutation-test.md)

## Run the tests

    cargo test        needs Rust, the right version installs itself
    npm ci
    npm test          needs Node 22.12 or newer

GitHub runs the same tests from a fresh clone on every push:
[tests.yml](.github/workflows/tests.yml)

## Run the rescue yourself

    npm run gate-2    needs internet, takes about a minute

It makes a passkey wallet on testnet, switches its website off, tries the three
attacks, then moves the money. The first run downloads a test browser.

## Put the contracts on testnet yourself

    npm run deploy    needs Rust and Stellar CLI 30.1 or newer

It makes its own free testnet account. It replaces `deployments/testnet.json`.

    npm run deploy -- sample    only the sample app, next to the exit contract that is there
    npm run deploy -- pool      only the sample pool with Phoenix's code

## Use the extension yourself

    npm ci
    npm run build
    npm run web       keeps our page running on http://localhost:4180

1. In Chrome, open `chrome://extensions` and turn on Developer mode.
2. Press "Load unpacked" and choose `apps/extension/dist/chrome-mv3`.
3. Go to http://localhost:4180/rescue and follow the steps.

Without this repository: the same page online has a button that downloads the
extension, and shows these steps.

It works in Chrome, on Stellar testnet only.

To let a script click through every screen: `npm run test:rescue`

The home page is <http://localhost:4180>. Its numbers are read live by your browser,
from public Stellar connections. When none of them answers, it shows no numbers.

Every part of the site stands on one page, <http://localhost:4180/styleguide>.

    npm run test:pages    opens both pages at three sizes, on a device without 3D,
                          and for a person who asked for less movement
    npm run test:live     asks Stellar for real, and does the whole rescue of the try page
                          on testnet. Needs internet

MIT licence
