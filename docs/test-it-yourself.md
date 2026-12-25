# Test it yourself

All money in these tests is test money. The wallets, passkeys and transactions are real.

| Test | You need | Shows |
|---|---|---|
| [1. A rescue on our own page](#test-1-a-rescue-on-our-own-page) | A phone or computer with a finger, a face or a PIN | The passkey alone gets the money out |
| [2. A wallet of another website](#test-2-a-wallet-of-another-website) | Chrome on a computer. The passkey can be on your phone | The real case, with the extension |
| [3. The way for real money, with test money](#test-3-the-way-for-real-money-with-test-money) | The same as test 2 | One token at a time, without our contract |

No passkey at all? Press "Try the sample app" on [the first page](https://outlive-stellar.vercel.app), or run
[the whole story with one command](../README.md#how-to-run-it).

## Test 1: a rescue on our own page

Nothing to install, and no wallet app needed.

| | Do this | You see |
|---|---|---|
| 1 | Open <https://outlive-stellar.vercel.app/try> and press "Make a wallet with my passkey" | "Your wallet is ready", with 100.00 XLM. Remember the last 6 characters of its address |
| 2 | Press "Make the website disappear" | The page starts from zero. It no longer knows the wallet |
| 3 | Press "Use your passkey". If you see more than one, choose the newest "Test wallet" | "We found your wallet", with the same last 6 characters |
| 4 | Press "Move these tokens" and use the same passkey | "Your tokens are out". The old wallet has 0.00 XLM, the new one has 100 more, minus the network cost |
| 5 | Press "See the transaction" | The same on a Stellar website that is not ours |

## Test 2: a wallet of another website

A browser gives a passkey only to the site that made it. So this test needs our Chrome
extension. If you use your phone for the passkey, turn on Bluetooth on the phone and the computer.

| | Do this | You see |
|---|---|---|
| 1 | Open <https://outlive-stellar.vercel.app/extension> and follow its three steps. Choose the unpacked folder with the file `manifest.json` in it | After "I added it, look again": "The Outlive extension is ready" |
| 2 | Open our sample wallet site, <https://tea-caddy-wallet.vercel.app>, and press "Make my wallet" | 100 XLM "in your caddy". Close this tab |
| 3 | Open <https://outlive-stellar.vercel.app/rescue>, choose "Test money" and press "Make a test wallet for me". Or connect Varial (formerly Freighter). If it is on another network, the page shows how to switch | "Your new wallet is connected" |
| 4 | Press "Use this wallet", then "Start the rescue" | A new tab: "Which site made your wallet?" |
| 5 | Type `tea-caddy-wallet.vercel.app`, press "Check this site" and allow it in Chrome | "This site still answers". That is right, we keep it online for you. Type the name again |
| 6 | Press "Use your passkey" and choose the passkey from step 2 | "We found your wallet", with 100 XLM, and "We tried it, and nothing moved" |
| 7 | Copy the address of your new wallet and paste it there. A test wallet shows it on the Outlive page. Press "Move these tokens" and use the passkey again | "Your passkey approved it". Nothing has moved yet |
| 8 | The Outlive page opens by itself. Press "Move these tokens" there | "Your tokens are out", with a link to the transaction |

Afterwards you can remove the extension in `chrome://extensions`.

**If something is different:**

- **The computer asks for a PIN, not for a finger on the phone.** Your phone may share its passkeys with Chrome on
  the computer. It is the same passkey, so both are fine.
- **The code on the screen does not reach your phone.** Turn on Bluetooth on both and keep them close.
- **Chrome does not accept the folder.** Choose the folder one level deeper, with `manifest.json` in it.

To use the extension from this repository: `npm ci && npm run build`, then load the
folder `apps/extension/dist/chrome-mv3` in the same way.

## Test 3: the way for real money, with test money

Do test 2, with one change. In step 3, after you choose "Test money", press "Practise one token at a time".

| | Do this | You see |
|---|---|---|
| 1 | Go on like in test 2, up to "We found your wallet" | "One token at a time. Your passkey approves each one." "This goes in two parts": first only 1.00 XLM, then the other 99.00 |
| 2 | Paste the whole address of your new wallet, press "Move this token" and use your passkey | "Your passkey approved it". Nothing has moved yet |
| 3 | The Outlive page opens by itself. Press "Move this token" there | "This token has arrived", with both balances and a link |
| 4 | Wait a few seconds | The rescue tab opens by itself, with the other 99.00 XLM. Move them in the same way |
| 5 | Do nothing more | The Outlive page says "You are finished" and lists both transactions |
