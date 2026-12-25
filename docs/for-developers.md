# For developers

## What is in which folder

| Folder | What it is |
|---|---|
| [apps/web](../apps/web) | The website |
| [apps/extension](../apps/extension) | The Chrome extension |
| [packages/core](../packages/core) | Finds wallets, tries rescues, builds and checks the approval. No screens |
| [packages/ui](../packages/ui) | The parts that the website and the extension share |
| [contracts](../contracts) | The rescue contract, the older exit contract and the sample app, in Rust |
| [demo](../demo) | The demo, the browser tests and the sample wallet site |
| [deployments](../deployments) | Every address on testnet |

## Use the extension from this repository

`npm ci && npm run build`, then load the folder `apps/extension/dist/chrome-mv3` in `chrome://extensions`.

## More tests with a real browser

    npm run test:pages     all pages at several sizes, without 3D, with less movement,
                           for a screen reader, and with the Tab key alone
    npm run test:live      the same pages with the real Stellar. It does whole rescues on testnet
    npm run test:rescue    every screen of the extension, with every problem that we can cause
    npm run test:kit-wallets   two old wallets of passkey-kit, and one that a stranger took over
    npm run test:one-by-one    the way for real money, with test money: no contract of ours
    npm run test:own-money     our own small story: a wallet, 5 XLM, its website deleted, a rescue
    npm run test:real-money    the same screens with real rescues switched on, on a private network. Needs Docker
    npm run test:online    our page online, the extension it offers, a wallet of another site online
    npm run test:no-screens    a rescue without the screens, and three attacks
    npm run test:asleep    a wallet that Stellar put to sleep. Needs Docker, not a browser
    npm run test:dead-site     by hand: does your own passkey work when its website is off?

## Put the contracts on testnet yourself

    npm run deploy              needs Rust and Stellar CLI 30.1 or newer
    npm run deploy -- rescue    only the rescue contract, from the file in this repository
    npm run deploy -- sample    only the sample app, next to the exit contract that is there
    npm run deploy -- pool      only the sample pool with Phoenix's code

It makes its own free testnet account. It replaces `deployments/testnet.json`.

## The check for wallet teams

    npm run check -- --wallet C...

It only reads from Stellar, and finds the network by itself. It ends with 0 when users can leave, 1 when they cannot leave
with Outlive, and 2 when it could not check. For automatic tests: `npm run -s check -- --wallet C... --json`.

## Real rescues

They are switched off in the website and in the extension with one setting,
[real-rescues.ts](../packages/ui/src/real-rescues.ts). A build of your own can switch them on with the environment variable
`VITE_REAL_RESCUES=on`. Beta, not audited.
