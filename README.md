<div align="center">

<a href="https://outlive-stellar.vercel.app"><img src="apps/web/public/share.png" alt="The website died. Your money didn't. Outlive gets your tokens out of a Stellar passkey wallet when its website is gone." width="840"></a>

<h1>Outlive</h1>

**Gets your tokens out of a Stellar passkey wallet when its website is gone.**<br>
Other recovery wallets need a setup before something goes wrong. Outlive needs none, only your passkey.

### [Try a rescue in one minute](https://outlive-stellar.vercel.app/try)

[Website](https://outlive-stellar.vercel.app) &nbsp;|&nbsp; [Chrome extension](https://outlive-stellar.vercel.app/extension) &nbsp;|&nbsp; [Every transaction](EVIDENCE.md) &nbsp;|&nbsp; [Security](SECURITY.md)

[**Watch the demo video**](https://youtu.be/8Dai-8vQOTU) (3 minutes, with real money on Stellar mainnet)

**Built for Stellar Hacks: Full Orbit** &nbsp; [![Tests](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml/badge.svg)](https://github.com/Prashant-Mishra-12569/outlive/actions/workflows/tests.yml)

</div>

## How it works

A passkey works only on the website that made it. When that website closes, the money is still on Stellar, and the
passkey is still on your phone. But nothing asks for it any more. Outlive does.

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
        trial --> approve["<b>Use your passkey</b><br>It approves one rescue:<br>the exact amounts<br>and this new wallet"]
    end

    ext -- "the approval, good for about 5 minutes" --> page2

    subgraph page2 ["3. Our website"]
        direction LR
        again["Read the approval and<br>try the rescue once more"] --> sign["Your new wallet signs<br>and pays the network cost"]
    end

    page2 --> chain

    subgraph chain ["4. Stellar"]
        direction LR
        real["<b>Real money, beta</b><br>The token itself moves.<br>One token, one approval"]
        test["<b>Test money</b><br>Our contract moves all<br>tokens in one step"]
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

The address of a passkey wallet follows from the passkey and a public name that the wallet kits use. So the passkey
alone tells us the address. There is no server and no fee, and we never see your keys.

## Which wallets it can rescue

| | |
|---|---|
| **Yes** | Passkey wallets made with Smart Account Kit, with one passkey that may approve everything. **Test money, and real money as beta** |
| **Yes** | Passkey wallets made with passkey-kit, [ten published versions](tests/rescue/wallet-codes), with a passkey that has no limits and has not run out. **Test money, and real money as beta** |
| **Yes, beta** | Money in Phoenix's pools, with your own Stellar wallet. For real money, but we have only run trials there |
| **What beta means** | Not audited. So far only [our own 5 XLM](EVIDENCE.md#real-money-after-the-website-was-deleted) moved, out of a Smart Account Kit wallet. With real money only XLM, USDC and EURC, at most 500 XLM, 100 USDC or 100 EURC in one move |
| **No** | Money in other apps. Each app needs its own way out |
| **No** | Money on an exchange. The exchange holds the keys |
| **No** | A wallet whose passkey was deleted from every device. Outlive cannot break into anything |

In [four old versions of passkey-kit](EVIDENCE.md#wallets-made-with-passkey-kit) anybody can replace the passkey. When
that has happened, we say so, and nobody can undo it.

**Phoenix is our second example.** Try [Phoenix's own website](https://app.phoenix-hub.io) first, and use
[our page](https://outlive-stellar.vercel.app/phoenix) if it does not work for you. Their website was paused on 22 and
23 December 2026. It is back. On 25 December 2026 we opened it without a wallet: its Pools page showed "Active Pools 0" and
"No pools found". Its contracts on Stellar still answer.

## Proof

The first row is real money, and it was our own. Everything else is test money. "Script" means that a script pressed the buttons, with a virtual passkey reader.
[EVIDENCE.md](EVIDENCE.md) has every transaction, and says which contract each run used.

| Claim | Who | Network | Date | Proof |
|---|---|---|---|---|
| **Real money comes out of a passkey wallet after its website was deleted:** 5 XLM of our own, without a contract of ours | A person, with their passkey and Varial (formerly Freighter) | **Mainnet** | 26 Dec 2026 | [first 1 XLM](https://stellar.expert/explorer/public/tx/dc02c4d5ff12eee2af8ca4a99a877ce247fc9c1c314afb6a3b1f9639b18913a9), [then 4 XLM](https://stellar.expert/explorer/public/tx/dddb5c613bf1b5c3de9ec18bbc83c43223a352281bff0758cbcd35bcb3d333d0), [story and the 404](EVIDENCE.md#real-money-after-the-website-was-deleted) |
| A wallet is rescued after its website was deleted, with our older contract | A person, with a phone and a laptop | Testnet | 23 Dec 2026 | [transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc), [story](EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website) |
| The tokens go into the person's own Varial (formerly Freighter), with our older contract | A person | Testnet | 23 Dec 2026 | [transaction](https://stellar.expert/explorer/testnet/tx/ceb962712e85b08786c9bf38c21cacbcef29a316230b4d3ecd14647ee0da188c), [story](EVIDENCE.md#a-person-rescues-a-wallet-into-varial-formerly-freighter) |
| The way for real money: one token, one approval, no contract of ours | A person, with a finger on a phone and Varial (formerly Freighter) | Testnet | 25 Dec 2026 | [first 1 XLM](https://stellar.expert/explorer/testnet/tx/22f2385fbd7e9609eb1a19450200ef36dbe4293b620c53ba0a9a907a3d5d7730), [then 99 XLM](https://stellar.expert/explorer/testnet/tx/d0f9e19fb564760ffd9915f22693da06c6167cc85716a42f4ea90f3c4eae9029), [story](EVIDENCE.md#a-person-moves-one-token-at-a-time) |
| The same screens for real money, with every problem that we can cause | Script | A private network with the name of mainnet | 25 Dec 2026 | [script](tests/real-money/run.mjs), [story](EVIDENCE.md#a-dress-rehearsal-for-real-money) |
| Old passkey-kit wallets are rescued | Script | Testnet | 25 Dec 2026 | [first](https://stellar.expert/explorer/testnet/tx/831f3e36bcbd3f807d56dbbc1b4e131ff4b29aea4d0b41ddc488d46e6198a9d2), [second](https://stellar.expert/explorer/testnet/tx/884501edde58381c6bc87c42d8876c770861c381802016025e88bf86987b67ef) |
| Somebody else's passkey, a changed amount and a changed address are refused | Script | Testnet | 23 Dec 2026 | [three refused transactions](EVIDENCE.md#three-attacks-in-the-same-run-all-refused) |
| A full exit from a pool with Phoenix's own code, stake included | Script | Testnet | 23 Dec 2026 | [transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a), [story](EVIDENCE.md#leaving-phoenix) |

[The whole list of what works and what does not](EVIDENCE.md#what-works-and-what-does-not) is longer.

## Security in short

Nobody outside this project has checked the code. This is what we did instead:

- **We attacked it ourselves.** [Every threat that we found](docs/threats.md) names the test that stops it, or says that
  nothing stops it. A [test](demo/test/threats.test.mjs) checks the list.
- **We broke our contracts on purpose** in 84 small ways, and the tests noticed [all 84](docs/mutation-test.md).
- **Eight review rounds**, each from zero. They are our own, not from outside. [What each one found](docs/security-check.md#the-attack-reviews).
- **The real wallet codes** from Stellar run in our [tests](tests/rescue/src/real.rs), with real passkey signatures.

What is still a risk:

- Rescues of real money are open to everybody since 26 December 2026, and nobody outside has checked them. [One setting](packages/ui/src/real-rescues.ts) pauses them.
- A stranger can buy the address of a dead website and ask your passkey there. Nobody can stop that, so move your tokens early.
- We may not see every token in your old wallet.
- With test money, one key of ours can stop our rescue contract. It can [never move money](SECURITY.md#the-guard-key).

[SECURITY.md](SECURITY.md) has the rules of the extension and the full list.

## What we learned and changed

- **Our first contract was too open.** It ran any call that it was given, so a stranger could take tokens that somebody sent to
  it by mistake. We found it ourselves and wrote [a stricter one](contracts/rescue/src/lib.rs) that can only move tokens from the
  old wallet to the new one. The rescues by a person above still used the first one. Only our sample app uses it now.
- **Real money needs no contract of ours.** The token's own contract can already move it, when the passkey approves exactly
  that. So with real money nothing of ours is in between: one token, one approval. [The code](packages/core/src/transfer.ts)
- **Our Phoenix page forgot people's rewards.** Phoenix deletes them when a stake ends, and our page did not say so. A review
  found it on 24 December 2026. Now [the rewards come out first](docs/security-check.md#round-3-from-zero-again-a-new-reviewer).
  We do not know of anybody who lost some.
- **Older wallets need help most.** So we added passkey-kit. Its makers counted
  [about 1,700 wallets](https://github.com/stellar/passkey-kit/blob/main/docs/legacy-wallet-upgrade.md) with the old codes on
  mainnet on 17 September 2026. We do not know how many hold money.

## What comes next: not built yet

- **A rescue on a phone.** Phone browsers do not run our extension. A website could allow Outlive in a small file,
  `/.well-known/webauthn`, before it closes.
- **Firefox.** The extension runs in Chrome.
- **Deposits inside other apps.** Phoenix is the only one now, and only with a normal Stellar wallet.
- **A backup key** that you add while the website still works.

## How to run it

You need Node 22.12 or newer and internet. No keys, no wallet, no settings.

```sh
git clone https://github.com/Prashant-Mishra-12569/outlive
cd outlive
npm ci
npm run demo
```

It makes a passkey wallet on testnet, turns its website off, rescues the money with the real extension, and shows three
attacks that Stellar refused, with a link for every transaction. It takes one to two minutes. The first run also downloads
a test browser. The passkey reader is virtual here, and a script presses the buttons. On Linux it may need `npx playwright install-deps chromium` once.

**By hand:** [Test it yourself](docs/test-it-yourself.md) goes step by step, with your own passkey.

| Other commands | |
|---|---|
| `npm run demo -- --show` | The same in a window that you can watch |
| `npm run verify` | Checks our saved transactions and contracts on Stellar again |
| `npm run web` | Opens the website on your computer, at <http://localhost:4180>. Varial does not sign on such a page at first. The page says which setting to change |
| `npm test` and `cargo test` | All tests. `cargo test` needs Rust, the right version installs itself |
| `npm run check -- --wallet C...` | For wallet teams: could your users leave if you close? [The same as a page](https://outlive-stellar.vercel.app/check) |

GitHub runs the tests and the demo [from a fresh clone](.github/workflows/tests.yml) on every push.
[For developers](docs/for-developers.md): the folders, the tests with a real browser, and how to put the contracts on testnet yourself.

[MIT](LICENSE). The packages and fonts that we use keep their own licences: [THIRD-PARTY.md](THIRD-PARTY.md)
