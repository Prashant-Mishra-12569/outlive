# Security

An extension that can use the passkey of another site is powerful. This page says
what Outlive does with that power, what stops misuse, and what is not done yet.
Every point links to the code or the test that shows it. [A longer list](docs/threats.md) goes
through every way of stealing that we could think of, each with its test.

**Beta, not audited.** Today the rescue of a passkey wallet works with test money. There are two ways:

| | Test money | Real money |
|---|---|---|
| State | Works on testnet | Built, but [switched off](packages/ui/src/real-rescues.ts) until we have rescued 5 XLM of our own. Everybody can [practise it with test money](docs/test-it-yourself.md#test-3-the-way-for-real-money-with-test-money) |
| How | All tokens in one step, through our [rescue contract](#the-rescue-contract) | [One token at a time](#the-way-for-real-money), without any contract of ours |
| Connections to Stellar | One | Two, run by different people, that must say the same |

The page for leaving Phoenix works with real money, but uses no contract of ours: your own wallet calls
Phoenix’s contract.

## What we protect

- **The tokens in the old wallet.** The ones you choose go to the one new wallet that you
  approve, in the full amount, or nothing moves. With real money that is one token at a time.
- **Your passkey.** The browser and your device keep it. We only get an answer to one question.
- **Your access to other sites.** The extension may use a site only after Chrome
  asks you.

## The rules of the extension

| Rule | Where to check |
|---|---|
| It starts with no permission for any site. It asks for one exact address when you type it | [manifest test](apps/extension/test/manifest.test.ts), [address test](apps/extension/test/site.test.ts) |
| It gives the permission back after the approval, when you type another address, when you close the rescue tab, load it again or go to another page in it, and when Chrome starts. If the browser does not take it back, the screen says so | [tests](apps/extension/test/requests.test.ts), [App.tsx](apps/extension/src/App.tsx), [background.ts](apps/extension/entrypoints/background.ts), [picture from a real rescue](docs/images/real-rescue-permission.png) |
| It warns when the site still answers. You must type the site's name to go on | [test of the check](apps/extension/test/site.test.ts), [script through the screens](demo/rescue.mjs) |
| A page may send it one thing: the address of the new wallet. A message with anything more is refused | [test](apps/extension/test/requests.test.ts), [script](demo/rescue.mjs) |
| Only our website, and the same page on your own computer (`localhost`, ports 4180 to 4189), may send it a message. All others are refused | [manifest test](apps/extension/test/manifest.test.ts), [origin test](apps/extension/test/requests.test.ts) |
| It makes the text for the passkey itself. The first time it is random and only finds your wallet. After that it is the move on your screen, once for each approval | [App.tsx](apps/extension/src/App.tsx), [rescue.ts](packages/core/src/rescue.ts) |
| It tries the rescue before it asks for the approval. If the trial fails, it stops | [MoveStep.tsx](apps/extension/src/MoveStep.tsx), [test](packages/core/test/rescue.test.ts) |
| You paste the address of your new wallet, copied from that wallet. The extension compares all 56 characters with the one that our page sent, and does not show it before | [test](apps/extension/test/requests.test.ts), [script](demo/rescue.mjs) |
| It sends no transaction. It gives the approval once, only to the tab that asked | [test](apps/extension/test/requests.test.ts) |
| Test money or real money: it learns this from the address of our page, which Chrome tells it, and not from the message. When the page changes its money, everything from before is forgotten and the rescue tab closes | [requests.ts](apps/extension/src/requests.ts), [test](apps/extension/test/requests.test.ts) |
| While real rescues are switched off, it does not listen to a page that asks for real money | [test](apps/extension/test/requests.test.ts) |
| It keeps a rescue only in the memory of the browser. Web pages cannot read it | [store.ts](apps/extension/src/store.ts) |

We have no server. The extension talks to the site you typed, to see if it answers, and
to public connections to Stellar: one for test money, and two that must agree for real money
([their addresses](packages/ui/src/network.ts)).
All its code and fonts are inside the package.

## What an approval can do

**With test money, through our contract.** The passkey signs one exact rescue: this old wallet, these amounts, this new wallet
([test](packages/core/test/sample.test.ts)). The approval works once, for about 5 minutes, and
only on one network. It also needs the new wallet to sign. So whoever steals an approval cannot
send the tokens anywhere else. [These tests](tests/rescue/src/real.rs) use the real wallet codes
from Stellar and real passkey signatures: `an_approval_works_once`, `an_approval_runs_out`,
`a_signed_approval_fits_nothing_else`, `an_approval_for_one_network_is_worth_nothing_on_the_other`,
`the_wrong_people_move_nothing`.

**One token at a time, the way for real money.** The passkey signs one plain transfer: this token, this amount, this new
wallet. It works once, for about 5 minutes, and only on one network. Here the new wallet does not have to approve. So
somebody who steals the approval could send it, but the money can only go to your new wallet.
[These tests](tests/rescue/src/real/direct.rs) use all thirteen wallet codes that we accept.

## What could someone try?

| Attack | What stops it | Proof |
|---|---|---|
| Use somebody else's passkey | The old wallet checks the passkey and refuses | [refused on testnet](EVIDENCE.md#three-attacks-refused) |
| Change the amount or the new address after the approval | It is no longer what the passkey signed | [refused on testnet](EVIDENCE.md#three-attacks-refused) |
| A page sends the extension something to sign | Only an address is accepted | [test](apps/extension/test/requests.test.ts) |
| A page sends its own address as your new wallet | You paste the address from your real wallet, and all 56 characters are compared. This helps only if you copy it from your wallet and not from the page | [test](apps/extension/test/requests.test.ts) |
| Somebody gives our page a changed approval | The page builds the rescue again and refuses any difference | [test](packages/core/test/rescue.test.ts) |
| The new wallet's app changes the transaction before it signs | We compare the transaction and stop | [test](packages/core/test/sending.test.ts) |
| A bad connection asks for a huge network cost | We stop above 5 XLM. Waking up an old wallet that sleeps can cost more, but never more than 150 XLM, and you see it first | [test](packages/core/test/sending.test.ts) |
| You leave Phoenix, and lose rewards that still wait for your stake | We ask Phoenix before every exit, and again before you sign. Rewards come out first. You can only leave them behind with a button that says so | [test](packages/core/test/phoenix-exit.test.ts) |
| A part of Phoenix sleeps on Stellar, and waking it up costs you 9 to 91 XLM | We ask for this price first, show it, and stop above 150 XLM or when your wallet cannot pay | [test](packages/core/test/phoenix-exit.test.ts), `when a part of Phoenix sleeps…` |
| Phoenix’s pool, or a bad connection, asks for approval of more than the exit | We compare it with the exact calls we expect, and stop | [test](packages/core/test/phoenix-exit.test.ts) |
| A bad connection invents a Phoenix pool, and you sign for the contract of a thief | [Phoenix’s real pools](packages/core/src/phoenix-pools.ts) stand in our code. We refuse every other one | [test](packages/core/test/phoenix-exit.test.ts), `a connection that adds the contract of a thief…` |
| Something foreign on our website | The page may load only its own code, and talk only to the Stellar connections we name | [index.html](apps/web/index.html), [vercel.json](apps/web/public/vercel.json) |
| The old wallet runs code we do not know | We stop and do not guess | [wallet.ts](packages/core/src/wallet.ts), [script](demo/rescue.mjs) |
| No rule lets your passkey approve everything alone, because of more signers or limits | We stop | [test](packages/core/test/rescue.test.ts) |
| A bad connection asks for approval of something else | We sign only the rescue that we built ourselves. If the trial wants more, we stop | [test](packages/core/test/rescue.test.ts) |
| A token lies about its name to get into your new wallet | The name must give the same address | [test](packages/core/test/tokens.test.ts) |
| A token says it moved, and did not, or takes a fee | The contract compares the balances of both wallets and undoes everything | [test](contracts/rescue/src/test.rs), `a_token_that_does_not_move_in_full_undoes_everything` |
| One token fails halfway | Everything is undone | [test](contracts/rescue/src/test.rs), `all_or_nothing` |
| A stranger starts a rescue for you | Both wallets must approve | [test](contracts/rescue/src/test.rs), `both_wallets_must_approve` |

## The way for real money

- **Nothing of ours is in between.** The old wallet approves a plain transfer on the token itself. The new wallet sends it
  and pays the cost. [The code](packages/core/src/transfer.ts), [its tests](packages/core/test/transfer.test.ts)
- **Only XLM, USDC and EURC**, by their exact addresses.
- **Not more than 500 XLM, 100 USDC or 100 EURC in one move.** The first move is a small part, at most 1.
- **Two connections must agree** about the wallet, the balances, the trial and how it ended. If they do not, or only one answers, we stop.
- **You see before every approval:** the token, the exact amount, the whole new address and the highest cost.
- **You must tick "I understand"** next to "Beta, not audited" before you sign.
- **Afterwards we read both balances** from Stellar and show them.

What our contract does and this way does not: it moves all tokens in one step, and it undoes everything when a balance is
not right. Here each token goes alone. That is why only three well-known tokens may go this way.

## The rescue contract

The [rescue contract](contracts/rescue/src/lib.rs) moves the tokens of a passkey wallet with test money. It takes
only a list of tokens and amounts. It can call `transfer` from the old wallet to the new one, and
nothing else that moves money. It holds no money, and it has no function to change its code
([test](demo/test/threats.test.mjs), it reads the finished file).

Never send tokens to it. Nobody could take them out again, and neither could we.

### The guard key

**One key can stop this contract.** We tell you, because "no owner" would not be the whole truth.
The key belongs to us. If we find a mistake in the contract, we use it so that nobody else is hurt.

| The guard key can | It can never |
|---|---|
| Stop new rescues with this contract, forever | Move money, or choose where it goes |
| | Change the code, or anything else |
| | Start the contract again |

The contract never changes its guard. The guard is a normal Stellar account, so we can give this account a new
key, for example when the old one may have leaked.

If somebody steals this key, they can stop the contract, and nobody can prevent that. The tokens
then stay in the old wallets, and a new contract can still move them. [Tests](contracts/rescue/src/test.rs):
`the_guard_stops_it_for_ever`, `only_the_guard_can_stop_it`, `a_stolen_guard_key_cannot_take_anything`.

## The older exit contract

The [exit contract](contracts/exit/src/lib.rs) is on testnet only, and only our sample app uses it.
It stores nothing, has no owner and has no function to change its code.

**Never send tokens to it, and never give it an allowance.** It runs the calls that it is given,
so a stranger could take them. [Two tests](contracts/exit/src/test.rs) show this,
`known_weakness_…`. This is the reason why a rescue does not use it any more.

It refuses 10 functions that nobody needs to leave an app, such as `approve`, `upgrade` and
`add_signer` ([test](contracts/exit/src/test.rs), `every_blocked_function_is_refused`). This list is a
safety net. It does not know every dangerous function.

## What is not done, and what we cannot stop

- **No audit.** We broke the contracts on purpose in 84 small ways and the tests noticed
  all of them ([result](docs/mutation-test.md)). That does not replace an audit.
- **Real money was rescued only twice.** It was [5 XLM of our own](EVIDENCE.md#real-money-after-the-website-was-deleted), both times out of the same wallet. Scripts
  did more on testnet and on [a private network with the name of mainnet](EVIDENCE.md#a-dress-rehearsal-for-real-money). Online it
  stays switched off for now. Our [rescue contract](deployments/testnet.json) is on testnet only.
- **We have not sent a mainnet exit out of Phoenix ourselves.** On mainnet we show live trials. The real
  exits that we link to are on testnet, out of a pool with the same code as Phoenix’s.
- **Only wallets made with Smart Account Kit or passkey-kit**, with one passkey that may approve
  everything, and only [the exact codes that we tested](tests/rescue/wallet-codes). We stop at every other one.
- **In four old codes of passkey-kit anybody can replace the passkey.** This is
  [publicly known](https://github.com/stellar/passkey-kit/blob/main/docs/legacy-wallet-upgrade.md). When it has happened, your
  passkey does not open the wallet any more. We say so, and nobody can undo it. When it has not, we say: move everything out soon.
- **We may not see every token.** We check a [known list](packages/core/src/tokens.ts), and you can add more.
- **A stranger can buy the address of a dead website.** Passkeys belong to the address, so your browser would
  offer yours to him, and he could ask it for all your tokens. No extension can stop that. When a site
  answers, we warn you. The best defence is to move your tokens soon.
- **A test wallet is weaker.** Its key stays in the browser tab
  ([new-wallet.ts](apps/web/src/new-wallet.ts)), and you copy its address from our own page. If somebody
  changed that page, the check of the address would not help. Test wallets exist only on the test network.
- **We trust one web address.** The extension listens to `outlive-stellar.vercel.app`. If somebody else got this
  address, they could start a rescue to their own wallet. Your pasted address would then not fit.
- **An installed extension does not update itself.** Our page notices an old one and asks you to add the new one.
- **Another program on your computer could use one of these ports.** It could ask the extension to open a
  rescue, but it cannot approve anything. Close a rescue tab that you did not open.
- **A bad Stellar connection can lie to your eyes.** With test money we ask only one. It can show wrong balances, or hide rewards that Phoenix owes you. It cannot
  change what the passkey signs. The page shows the highest cost before the new wallet signs. You can check a result on another Stellar website.
- **Somebody could put a strange contract at the address that we work out from your passkey.** The public
  toolkits share their naming keys, so anybody can. It cannot take your tokens, but it could hide your real
  wallet. We look past it when we can, and you can always press "This is not my wallet" and paste the address.
- **A wallet with the oldest code and more than one rule may be open to others already.** See
  [the known weakness](docs/security-check.md#the-known-weakness-in-the-oldest-wallet-code). We can only move the tokens out.
- **A changed computer or browser.** If somebody controls it, we cannot protect you.

## Report a problem

Open the [Security tab](https://github.com/Prashant-Mishra-12569/outlive/security) of the repository.
If you see "Report a vulnerability", use it, because only we can read it. If you do not
see it, open an [issue](https://github.com/Prashant-Mishra-12569/outlive/issues) that says that you
found a problem and in which part, but not how to misuse it. We then ask you for a
private way to talk.

Never send a secret key or a recovery phrase. We never ask for one.
