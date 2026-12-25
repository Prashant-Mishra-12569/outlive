<div align="center">

<a href="https://outlive-stellar.vercel.app"><img src="apps/web/public/share.png" alt="The website died. Your money didn't. Outlive gets your tokens out of a Stellar passkey wallet when its website is gone." width="840"></a>

<h1>Outlive</h1>

**Gets your tokens out of a Stellar passkey wallet when its website is gone.**<br>
Other recovery wallets need a setup before something goes wrong. Outlive needs none, only your passkey.

**Built for Stellar Hacks: Full Orbit**

[![Tests](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml/badge.svg)](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml)

### [Open Outlive](https://outlive-stellar.vercel.app) &nbsp;&nbsp; [Try a rescue in one minute](https://outlive-stellar.vercel.app/try)

<!-- VIDEO: replace this line with the link. --> Video: coming soon

[Test it yourself](#test-it-yourself) &nbsp;|&nbsp; [Get the extension](https://outlive-stellar.vercel.app/extension) &nbsp;|&nbsp; [Every transaction](EVIDENCE.md) &nbsp;|&nbsp; [Security](SECURITY.md)

</div>

## The problem

A passkey works only on the website that made it. When that website closes, the money is
still there on Stellar, and the passkey is still on your phone. But nothing asks for it
any more. Outlive does.

| You are here because | Go to |
|---|---|
| You want to see a real rescue, with nothing to install | [Try it](https://outlive-stellar.vercel.app/try) |
| The website of your passkey wallet is gone | [Rescue a wallet](https://outlive-stellar.vercel.app/rescue) |
| Phoenix's own website does not work for you, and you have money there | [Leave Phoenix](https://outlive-stellar.vercel.app/phoenix) |
| You make a wallet: can your users leave if you close? | [For wallet teams](https://outlive-stellar.vercel.app/check) |

![A rescue on our website: the wallet is ready, its website is gone, the passkey finds the wallet again, the tokens are out](docs/images/try-a-rescue.png)

## What Outlive can rescue today

| | |
|---|---|
| **Yes** | Passkey wallets made with Smart Account Kit, with one passkey that may approve everything. **On the test network** |
| **Yes** | Passkey wallets made with passkey-kit, [ten published versions](tests/rescue/wallet-codes), with a passkey that has no limits and has not run out. **On the test network** |
| **Yes, beta** | Money in Phoenix's pools, with your own Stellar wallet. For real money, but we have only run trials there |
| **Not yet** | Real money in a passkey wallet |
| **No** | Money in other apps. Each app needs its own way out |
| **No** | Money on an exchange. The exchange holds the keys |
| **No** | A wallet whose passkey was deleted from every device. Outlive cannot break into anything |

**About Phoenix, our second example.** Try [Phoenix's own website](https://app.phoenix-hub.io) first, and use our page if it
does not work for you. Their website was paused on 22 and 23 December 2026. It is back. On 25 December 2026 we opened it
without a wallet: its Pools page showed "Active Pools 0" and "No pools found", and the page of the XLM and USDC pool said that
the pool does not exist. Its contracts on Stellar still answer.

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
        find --> trial["Try the whole rescue<br>on Stellar.<br>Nothing moves"]
        trial --> approve["<b>Use your passkey</b><br>It approves one rescue:<br>these tokens, amounts<br>and this new wallet"]
    end

    ext -- "the approval, good for about 5 minutes" --> page2

    subgraph page2 ["3. Our website"]
        direction LR
        again["Read the approval and<br>try the rescue once more"] --> sign["Your new wallet signs<br>and pays the network cost"]
    end

    page2 -- "one transaction" --> chain

    subgraph chain ["4. Stellar"]
        direction LR
        move["The rescue contract moves<br>everything in one step"] --> compare["It compares the balances<br>before and after"]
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
- **Try.** We run the whole rescue as a trial on Stellar first. Nothing moves in a trial.
- **Approve.** Your passkey signs one exact rescue: these tokens, these amounts, this new wallet.
- **Move.** Our [rescue contract](contracts/rescue/src/lib.rs) can only move tokens from the old
  wallet to the new one. It compares the balances before and after. If one token does not
  arrive in full, nothing moves.

There is no server and no fee. We never see your keys. One key of ours can stop the contract, and
it can never move money: [the guard key](SECURITY.md#the-guard-key).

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

## Test it yourself

All money in these tests is test money. The wallets, passkeys and transactions are real.

| Test | You need | Shows |
|---|---|---|
| [1. A rescue on our own page](#test-1-a-rescue-on-our-own-page) | A phone or computer with a finger, a face or a PIN | The passkey alone gets the money out |
| [2. A wallet of another website](#test-2-a-wallet-of-another-website) | Chrome on a computer. The passkey can be on your phone | The real case, with the extension |
| [`npm run demo`](#run-the-whole-story-with-one-command) | Node | The same as test 2 by itself, and three attacks |

No passkey at all? Press "Try the sample app" on [the first page](https://outlive-stellar.vercel.app).

### Test 1: a rescue on our own page

Nothing to install, and no wallet app needed.

| | Do this | You see |
|---|---|---|
| 1 | Open <https://outlive-stellar.vercel.app/try> and press "Make a wallet with my passkey" | "Your wallet is ready", with 100.00 XLM. Remember the last 6 characters of its address |
| 2 | Press "Make the website disappear" | The page starts from zero. It no longer knows the wallet |
| 3 | Press "Use your passkey". If you see more than one, choose the newest "Test wallet" | "We found your wallet", with the same last 6 characters |
| 4 | Press "Move these tokens" and use the same passkey | "Your tokens are out". The old wallet has 0.00 XLM, the new one has 100 more, minus the network cost |
| 5 | Press "See the transaction" | The same on a Stellar website that is not ours |

### Test 2: a wallet of another website

A browser gives a passkey only to the site that made it. So this test needs our Chrome
extension. If you use your phone for the passkey, turn on Bluetooth on the phone and the computer.

| | Do this | You see |
|---|---|---|
| 1 | Open <https://outlive-stellar.vercel.app/extension> and follow its three steps. Choose the unpacked folder with the file `manifest.json` in it | After "I added it, look again": "The Outlive extension is ready" |
| 2 | Open our sample wallet site, <https://tea-caddy-wallet.vercel.app>, and press "Make my wallet" | 100 XLM "in your caddy". Close this tab |
| 3 | Open <https://outlive-stellar.vercel.app/rescue> and press "Make a test wallet for me". Or connect Varial (formerly Freighter), set to its test network | "Your new wallet is connected" |
| 4 | Press "Use this wallet", then "Start the rescue" | A new tab: "Which site made your wallet?" |
| 5 | Type `tea-caddy-wallet.vercel.app`, press "Check this site" and allow it in Chrome | "This site still answers". That is right, we keep it online for you. Type the name again |
| 6 | Press "Use your passkey" and choose the passkey from step 2 | "We found your wallet", with 100 XLM, and "We tried it, and nothing moved" |
| 7 | Copy the address of your new wallet and paste it there. A test wallet shows it on the Outlive page. Press "Move these tokens" and use the passkey again | "Your passkey approved it". Nothing has moved yet |
| 8 | Go back to the Outlive page and press "Move these tokens" | "Your tokens are out", with a link to the transaction |

Afterwards you can remove the extension in `chrome://extensions`.

**If something is different:**

- **The computer asks for a PIN, not for a finger on the phone.** Your phone may share its passkeys with Chrome on
  the computer. It is the same passkey, so both are fine.
- **The code on the screen does not reach your phone.** Turn on Bluetooth on both and keep them close.
- **Chrome does not accept the folder.** Choose the folder one level deeper, with `manifest.json` in it.

To use the extension from this repository: `npm ci && npm run build`, then load the
folder `apps/extension/dist/chrome-mv3` in the same way.

## If you make a wallet: can your users leave?

    npm run check -- --wallet C...

It only reads from Stellar, and finds the network by itself. It ends with 0 when users can
leave, 1 when they cannot leave with Outlive, and 2 when it could not check. For automatic
tests: `npm run -s check -- --wallet C... --json`. The same check is a page:
<https://outlive-stellar.vercel.app/check>

## What works and what does not

State on 24 December 2026.

| Part | State | Proof |
|---|---|---|
| A person rescues a wallet from a deleted website | Works on testnet. A finger on a phone found the wallet, and a laptop PIN approved the exit | [transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc), [the full story](EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website) |
| The same, into the person's own Varial (formerly Freighter) wallet, with everything online | Works on testnet. The website was still there, so the extension warned first | [transaction](https://stellar.expert/explorer/testnet/tx/ceb962712e85b08786c9bf38c21cacbcef29a316230b4d3ecd14647ee0da188c), [the full story](EVIDENCE.md#a-person-rescues-a-wallet-into-varial-formerly-freighter) |
| One-command demo | Works on testnet with the real extension and a virtual passkey reader | [one run](EVIDENCE.md#one-command-shows-it-all), [script](demo/demo.mjs) |
| Someone else's passkey, a changed amount, a changed address | All three refused by testnet, nothing moved | [transactions](EVIDENCE.md#three-attacks-in-the-same-run-all-refused) |
| Every screen of the extension and the page for the new wallet | Works on testnet, also in a run that causes every problem it can | [transaction](https://stellar.expert/explorer/testnet/tx/9ace30f0835e9dfe3671de7e0eb2a4e66fb74c9185906e9c625b49dccc028420), [script](demo/rescue.mjs), [tests](apps/extension/test) |
| Only a browser: our page online, the extension from its download button, and a wallet of another website | Works on testnet with a virtual passkey reader | [transaction](https://stellar.expert/explorer/testnet/tx/51788fdf1a7bc21e6fcb5fed865ff173773680b3bf8624dcfd5a37139c9bb8dd), [script](demo/online.mjs) |
| Try page: make a wallet, lose its website, rescue it | Works on testnet with a virtual passkey reader. A person also did it with a finger on an Android phone, [without a saved transaction](EVIDENCE.md#the-try-page) | [transaction](https://stellar.expert/explorer/testnet/tx/fb6fd8d7bd2bf3e6502d94c71c4db561eb73f0fba50b4815abb55bded08afcf3), [script](demo/pages.mjs) |
| Leaving Phoenix with your own wallet | On mainnet we ran trials only and sent no real exit yet. On testnet a full exit works, stake included, in a pool that runs Phoenix's own code | [transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a), [the full story](EVIDENCE.md#leaving-phoenix), [tests](packages/core/test/phoenix-exit.test.ts) |
| Home page: looks inside an address, tries an exit from every Phoenix pool | Works. It reads live from Stellar mainnet and moves nothing | [script](demo/pages.mjs), [tests](packages/core/test/phoenix.test.ts) |
| Sample app: a savings app of our own that never had a website | On testnet. Anyone can try the exit on our home page without a wallet | [real exit](https://stellar.expert/explorer/testnet/tx/c78145f1fe7958f885c46c2529daae9576d092174c6372230af8e2189f6b572e), [address](EVIDENCE.md#the-sample-app), [tests](contracts/sample-app/src/test.rs) |
| Check for wallet teams | Works on testnet. It reads mainnet too, but we have not run it on a mainnet passkey wallet. It does not test the passkey itself | [our sample wallet](EVIDENCE.md#the-check-for-wallet-teams), [tests](packages/core/test/check.test.ts) |
| Wallet finder | Same address as the passkey-kit package and as a real Smart Account Kit wallet | [test](tests/finder/passkey-kit.test.js), [rescue script](demo/rescue-without-screens.mjs) |
| Rescue contract: moves tokens out of a passkey wallet, and can do nothing else | On testnet | [tests](contracts/rescue/src/test.rs), [tests with the real wallet codes](tests/rescue/src/real.rs), [address](EVIDENCE.md#contracts) |
| A wallet that nobody used for months, so Stellar put it to sleep | Found and rescued on a private network with the real Stellar software, for all three wallet codes that we accept | [script](tests/asleep/run.mjs), [one run](EVIDENCE.md#a-wallet-that-sleeps) |
| Exit contract: our older one, only for the sample app | On testnet. [Do not send tokens to it](SECURITY.md#the-older-exit-contract) | [tests](contracts/exit/src/test.rs), [address](EVIDENCE.md#contracts) |
| Every page works for a screen reader and with the Tab key alone | Tested by a script at two sizes, not yet by a person who needs it | [script](demo/pages.mjs) |
| Wallets made with passkey-kit | Works on testnet with the real extension and a virtual passkey reader, for two of the oldest codes. Ten codes pass our tests. [In four of them](EVIDENCE.md#wallets-made-with-passkey-kit) anybody can replace the passkey, and then nobody can help | [transaction](https://stellar.expert/explorer/testnet/tx/831f3e36bcbd3f807d56dbbc1b4e131ff4b29aea4d0b41ddc488d46e6198a9d2), [transaction](https://stellar.expert/explorer/testnet/tx/884501edde58381c6bc87c42d8876c770861c381802016025e88bf86987b67ef), [script](demo/kit-wallets.mjs), [tests](tests/rescue/src/real/kit.rs) |
| The rescue of another site's passkey on a phone | Not possible. Phone browsers do not run our extension | |
| Rescue of wallets on mainnet | Not yet. Our rescue contract is on testnet only | |
| Security audit | Not done | [what we did instead](docs/security-check.md), [every threat and its test](docs/threats.md) |

The rescues by a person, and the ones on our online pages, still ran with our older contract.
[EVIDENCE.md](EVIDENCE.md#contracts) says which run used which.

We broke the contracts on purpose in 84 small ways, and the tests noticed all 84:
[docs/mutation-test.md](docs/mutation-test.md)

## For developers

<details>
<summary><b>What is in which folder</b></summary>

| Folder | What it is |
|---|---|
| [apps/web](apps/web) | The website |
| [apps/extension](apps/extension) | The Chrome extension |
| [packages/core](packages/core) | Finds wallets, tries rescues, builds and checks the approval. No screens |
| [packages/ui](packages/ui) | The parts that the website and the extension share |
| [contracts](contracts) | The rescue contract, the older exit contract and the sample app, in Rust |
| [demo](demo) | The demo, the browser tests and the sample wallet site |
| [deployments](deployments) | Every address on testnet |

</details>

<details>
<summary><b>More tests with a real browser</b></summary>

    npm run test:pages     all pages at several sizes, without 3D, with less movement,
                           for a screen reader, and with the Tab key alone
    npm run test:live      the same pages with the real Stellar. It does whole rescues on testnet
    npm run test:rescue    every screen of the extension, with every problem that we can cause
    npm run test:kit-wallets   two old wallets of passkey-kit, and one that a stranger took over
    npm run test:online    our page online, the extension it offers, a wallet of another site online
    npm run test:no-screens    a rescue without the screens, and three attacks
    npm run test:asleep    a wallet that Stellar put to sleep. Needs Docker, not a browser
    npm run test:dead-site     by hand: does your own passkey work when its website is off?

</details>

<details>
<summary><b>Put the contracts on testnet yourself</b></summary>

    npm run deploy              needs Rust and Stellar CLI 30.1 or newer
    npm run deploy -- rescue    only the rescue contract, from the file in this repository
    npm run deploy -- sample    only the sample app, next to the exit contract that is there
    npm run deploy -- pool      only the sample pool with Phoenix's code

It makes its own free testnet account. It replaces `deployments/testnet.json`.

</details>

## Licence

[MIT](LICENSE). The packages and fonts that we use keep their own: [THIRD-PARTY.md](THIRD-PARTY.md)
