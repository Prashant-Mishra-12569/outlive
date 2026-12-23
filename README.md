<div align="center">

<a href="https://outlive-stellar.vercel.app"><img src="apps/web/public/share.png" alt="The website died. Your money didn't. Outlive gets your money out of Stellar wallets and apps whose websites are gone." width="840"></a>

<h1>Outlive</h1>

**Gets your money out of a Stellar wallet or app after its website is gone.**<br>
Your passkey is enough. Nothing has to be prepared before.

[![Tests](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml/badge.svg)](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml)

### [Open Outlive](https://outlive-stellar.vercel.app) &nbsp;&nbsp; [Try a rescue in one minute](https://outlive-stellar.vercel.app/try)

[Get the extension](https://outlive-stellar.vercel.app/extension) &nbsp;|&nbsp; [Every transaction](EVIDENCE.md) &nbsp;|&nbsp; [Security](SECURITY.md)

</div>

## The problem

A passkey works only on the website that made it. When that website closes, the money is
still there on Stellar, and the passkey is still on your phone. But nothing asks for it
any more. Outlive does.

| You are here because | Go to |
|---|---|
| You want to see a real rescue, with nothing to install | [Try it](https://outlive-stellar.vercel.app/try) |
| The website of your passkey wallet is gone | [Rescue a wallet](https://outlive-stellar.vercel.app/rescue) |
| You have money in Phoenix, whose website is paused | [Leave Phoenix](https://outlive-stellar.vercel.app/phoenix) |
| You make a wallet: can your users leave if you close? | [For wallet teams](https://outlive-stellar.vercel.app/check) |

![A rescue on our website: the wallet is ready, its website is gone, the passkey finds the wallet again, the tokens are out](docs/images/try-a-rescue.png)

## How a rescue works

```mermaid
%%{init: {'theme': 'base', 'flowchart': {'wrappingWidth': 300, 'nodeSpacing': 30, 'rankSpacing': 42}, 'themeVariables': {'fontSize': '16px', 'primaryColor': '#ffffff', 'primaryTextColor': '#0e1f18', 'primaryBorderColor': '#7a8881', 'lineColor': '#7a8881', 'textColor': '#0e1f18', 'clusterBkg': '#f3f6f4', 'clusterBorder': '#c6d1cb', 'edgeLabelBackground': '#ffffff', 'titleColor': '#0e1f18'}}}%%
flowchart TD
    gone(["The website of your wallet is gone"]) --> page1

    subgraph page1 ["1. Our website"]
        direction LR
        connect["Connect a new wallet<br>that you control"] --> check["Check that it can pay<br>the network cost"]
    end

    page1 -- "only the new address" --> ext

    subgraph ext ["2. The Outlive extension"]
        direction LR
        site["Type the name of<br>the old website.<br>If it still answers,<br>we warn you"] --> find["<b>Use your passkey</b><br>It finds your<br>old wallet"]
        find --> trial["Try the whole exit<br>on Stellar.<br>Nothing moves"]
        trial --> approve["<b>Use your passkey</b><br>It approves one exit:<br>these tokens, amounts<br>and this new wallet"]
    end

    ext -- "the approval, good for about 5 minutes" --> page2

    subgraph page2 ["3. Our website"]
        direction LR
        again["Read the approval and<br>try the exit once more"] --> sign["Your new wallet signs<br>and pays the network cost"]
    end

    page2 -- "one transaction" --> chain

    subgraph chain ["4. Stellar"]
        direction LR
        exit["The exit contract moves<br>everything in one step"] --> compare["It compares the balances<br>before and after"]
    end

    chain --> out(["Your tokens are in your new wallet"])
    ext & page2 & chain -. "something is not right" .-> stop(["We stop. Nothing moved"])

    classDef good fill:#00784a,stroke:#00623c,color:#ffffff
    classDef key fill:#dff1e7,stroke:#00784a,color:#0e1f18
    classDef halt fill:#fce9e7,stroke:#b3261e,color:#0e1f18
    class out good
    class find,approve key
    class stop halt
```

- **Find.** The address of a passkey wallet follows from the passkey and a public name that
  the wallet kits use. So the passkey alone tells us the address.
- **Try.** We run the whole exit as a trial on Stellar first. Nothing moves in a trial.
- **Approve.** Your passkey signs one exact exit: these tokens, these amounts, this new wallet.
- **Move.** Our [exit contract](contracts/exit/src/lib.rs) compares the balances before and
  after. If one amount is too small, nothing moves.

There is no server and no fee. We never see a key.

## Run the whole story with one command

You need Node 22.12 or newer and internet. No keys, no wallet, no settings.

```sh
git clone https://github.com/Prashant-Mishra-12569/outlive
cd outlive
npm ci
npm run demo
```

It makes a passkey wallet on Stellar testnet, turns its website off, rescues the money with
the real extension, and shows three attacks that Stellar refused. Every transaction has a
link. It takes one to two minutes. The first run also downloads a test browser. On Linux it
may need `npx playwright install-deps chromium` once.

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

**A wallet of another website** needs our Chrome extension and a computer, because a browser
gives a passkey only to the site that made it. If your passkey is on your phone, turn on
Bluetooth on both.

1. Make a wallet on our small sample site, <https://tea-caddy-wallet.vercel.app>. Its money is not real.
2. Add the extension: <https://outlive-stellar.vercel.app/extension> shows how. Every page has
   this link at the top.
3. Go to <https://outlive-stellar.vercel.app/rescue> and follow the steps. The sample site is
   still there, so Outlive warns you first.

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
| Try page: make a wallet, lose its website, rescue it | Works on testnet with a virtual passkey reader. A person also did it with a finger on an Android phone, [without a saved transaction](EVIDENCE.md#the-try-page-a-rescue-that-anyone-can-do) | [transaction](https://stellar.expert/explorer/testnet/tx/fb6fd8d7bd2bf3e6502d94c71c4db561eb73f0fba50b4815abb55bded08afcf3), [script](demo/pages.mjs) |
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

## For developers

<details>
<summary><b>What is in which folder</b></summary>

| Folder | What it is |
|---|---|
| [apps/web](apps/web) | The website |
| [apps/extension](apps/extension) | The Chrome extension |
| [packages/core](packages/core) | Finds wallets, tries exits, builds and checks the approval. No screens |
| [packages/ui](packages/ui) | The parts that the website and the extension share |
| [contracts](contracts) | The exit contract, the guides contract and the sample app, in Rust |
| [demo](demo) | The demo, the browser tests and the sample wallet site |
| [deployments](deployments) | Every address on testnet |

</details>

<details>
<summary><b>More tests with a real browser</b></summary>

    npm run test:pages     all pages at several sizes, without 3D, with less movement,
                           for a screen reader, and with the Tab key alone
    npm run test:live      the same pages with the real Stellar. It does whole rescues on testnet
    npm run test:rescue    every screen of the extension, with every problem that we can cause
    npm run test:online    our page online, the extension it offers, a wallet of another site online
    npm run gate-2         a rescue without the screens, and three attacks

</details>

<details>
<summary><b>Put the contracts on testnet yourself</b></summary>

    npm run deploy              needs Rust and Stellar CLI 30.1 or newer
    npm run deploy -- sample    only the sample app, next to the exit contract that is there
    npm run deploy -- pool      only the sample pool with Phoenix's code

It makes its own free testnet account. It replaces `deployments/testnet.json`.

</details>

## Licence

[MIT](LICENSE). The packages and fonts that we use keep their own: [THIRD-PARTY.md](THIRD-PARTY.md)
