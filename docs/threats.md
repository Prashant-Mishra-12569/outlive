# What could go wrong, and what stops it

This list is about the rescue of a passkey wallet, in both ways: all tokens together through our
contract, with test money, and [one token at a time](#one-token-at-a-time-without-our-contract), the way for real money. We wrote it as if we wanted to steal the
money ourselves. Every line names a test. [A test](../demo/test/threats.test.mjs) checks that each
of them exists. Our own review is **not an audit**.

## The contract

We use it with test money only.

| What could go wrong | What stops it | Test |
|---|---|---|
| Somebody starts a rescue of your wallet | Both wallets must approve | [both_wallets_must_approve](../contracts/rescue/src/test.rs), [nobody_moves_anything_without_both](../contracts/rescue/src/test.rs) |
| You gave the contract an allowance, and a stranger uses it | The contract never uses allowances. It can only call `transfer` from a wallet that approved | [an_allowance_given_to_the_contract_is_no_use_to_a_stranger](../contracts/rescue/src/test.rs) |
| Tokens were sent to the contract, and a stranger takes them | Nobody can take them out. They stay there forever, so never send any | [tokens_sent_to_the_contract_cannot_be_taken_by_a_stranger](../contracts/rescue/src/test.rs) |
| Somebody makes the contract do something else | It has five functions, and none of them takes the name of a function. It has no tool to change its code or to approve something in its own name | [the finished contract file has five functions, and none of the tools to do more](../demo/test/threats.test.mjs) |
| Only a part of the tokens moves | Everything moves in full, or nothing moves | [all_or_nothing](../contracts/rescue/src/test.rs), [more_than_the_wallet_holds_undoes_everything](../contracts/rescue/src/test.rs) |
| A strange list: empty, too long, a token twice, an amount of zero | Refused before anything happens | [bad_lists_are_refused](../contracts/rescue/src/test.rs), [eight_tokens_are_fine_and_nine_are_not](../contracts/rescue/src/test.rs) |
| The rescue is used much later | The passkey's approval ends after about 5 minutes. The contract also refuses a deadline that has passed, or that is more than 10 minutes away when it runs | [an_approval_runs_out](../tests/rescue/src/real.rs), [the_deadline_is_from_now_to_ten_minutes](../contracts/rescue/src/test.rs) |
| The clock of your computer is wrong, so the deadline is wrong | We take the time from Stellar, and stop when it is more than a day away from yours | [the deadline comes from the time on Stellar, not from this computer](../packages/core/test/rescue.test.ts) |
| Too much work for one transaction | Eight tokens use a small part of the limit | [eight_tokens_fit_into_one_transaction](../tests/rescue/src/real.rs) |

## Tokens that lie or call back

| What could go wrong | What stops it | Test |
|---|---|---|
| A token takes a fee, moves less, or says it moved and did not | The balances of both wallets are compared before and after | [a_token_that_does_not_move_in_full_undoes_everything](../contracts/rescue/src/test.rs) |
| A token calls the contract again in the middle of a rescue | Stellar refuses it, and everything is undone | [a_token_that_calls_back_undoes_everything](../contracts/rescue/src/test.rs) |
| A bad token takes a good token out of your wallet | Your approval names each token and amount | [a_token_cannot_take_another_token_that_was_not_approved](../contracts/rescue/src/test.rs) |
| A bad token uses the approval of another token in the list | Each approval names the amount and the new wallet, and works once. If the good token has moved too early, everything is undone | [a_bad_token_in_the_list_never_makes_a_thief_richer](../tests/rescue/src/real/bad_token.rs), [a_token_that_takes_another_token_in_the_list_is_noticed](../contracts/rescue/src/test.rs) |
| A token shows impossible balances | Numbers that are too large are refused | [balances_that_jump_past_the_largest_number_are_refused](../contracts/rescue/src/test.rs) |
| A token uses a famous name | Next to every token that you add, both screens write "We do not know this token" and its address. Your new wallet accepts it only when the name leads to the same address | [the script through the screens](../demo/rescue.mjs), [a token that lies about its name is refused](../packages/core/test/tokens.test.ts) |
| A token has a strange name or impossible numbers, to show you something wrong | We do not show it at all | [a token with a strange name or impossible decimals is not shown at all](../packages/core/test/tokens.test.ts) |
| The maker of one token has locked it, and it blocks all the others | We find out which one it is, and the others can go without it | [one token that does not move alone is named, so that the others can go](../packages/core/test/rescue.test.ts) |
| The new wallet is the maker of the token, so the tokens would be destroyed | The new wallet then holds no more than before, so everything is undone | [tokens_are_never_destroyed_by_sending_them_to_their_maker](../tests/rescue/src/real.rs) |

## A stolen approval

This part is about the way through our contract.

| What could go wrong | What stops it | Test |
|---|---|---|
| A thief changes the amount, the token, the new wallet or the contract | Then it is no longer what the passkey signed | [a_signed_approval_fits_nothing_else](../tests/rescue/src/real.rs), [a_damaged_approval_never_moves_anything_else](../tests/rescue/src/real.rs) |
| A thief takes only the transfers out of the approval | They work only inside the rescue | [the_transfers_of_an_approval_do_not_work_alone](../tests/rescue/src/real/bad_token.rs) |
| A thief sends it without the new wallet | The new wallet must approve too | [the_wrong_people_move_nothing](../tests/rescue/src/real.rs), [the_new_wallet_approves_by_sending](../tests/rescue/src/real.rs) |
| A thief puts the approval of another wallet into it | We refuse it before anything is sent | [the website refuses an approval that was changed or is for someone else](../packages/core/test/rescue.test.ts) |
| It is used twice | It works once | [an_approval_works_once](../tests/rescue/src/real.rs) |
| It is used tomorrow | It stops working after about 5 minutes | [an_approval_runs_out](../tests/rescue/src/real.rs) |
| An approval with test money is used on the network with real money | The name of the network is part of what the passkey signs | [an_approval_for_one_network_is_worth_nothing_on_the_other](../tests/rescue/src/real.rs) |

## One token at a time, without our contract

This is the way for real money. They are beta, and open to everybody since 26 December 2026. We did [two with 5 XLM of our own](../EVIDENCE.md#real-money-after-the-website-was-deleted). The old wallet approves a
plain transfer on the token itself. The new wallet sends it and pays the cost.

| What could go wrong | What stops it | Test |
|---|---|---|
| **A thief sends a stolen approval.** The new wallet does not have to approve here | The money can only go to the new wallet that you approved, in the amount that you approved. The thief would only pay the cost for you | [the passkey sees exactly this transfer, with one rule number, for 60 ledgers](../packages/core/test/transfer.test.ts), [a_changed_plain_transfer_moves_nothing](../tests/rescue/src/real/direct.rs) |
| The new address has a mistake, or nobody has its key | On our page the new wallet sends the transaction itself, so its key must be there. You paste its whole address. The first move is a small part, at most 1 XLM, USDC or EURC | [first a small part, then the rest up to the limit](../packages/core/test/transfer.test.ts), [the new address must come from the wallet, whole and exact](../apps/extension/test/requests.test.ts) |
| Somebody else’s passkey | The old wallet checks it and refuses. We refuse it before anything is sent | [a_plain_transfer_needs_the_right_passkey](../tests/rescue/src/real/direct.rs), [another passkey, another wallet or too much is refused before anything is sent](../packages/core/test/transfer.test.ts) |
| The amount, the token or the new address is changed after the approval | Then it is no longer what the passkey signed | [a_changed_plain_transfer_moves_nothing](../tests/rescue/src/real/direct.rs), [a changed approval stops at the trial with the real approval](../packages/core/test/transfer.test.ts) |
| It is used twice, or much later | It works once, and for about 5 minutes | [a_plain_transfer_works_once](../tests/rescue/src/real/direct.rs), [a_plain_transfer_runs_out_after_sixty_ledgers](../tests/rescue/src/real/direct.rs) |
| An approval with test money is used with real money | The name of the network is part of what the passkey signs. Our page builds it again for its own network and compares | [a_plain_transfer_for_one_network_is_nothing_on_the_other](../tests/rescue/src/real/direct.rs), [the page refuses everything that is not our transfer to this wallet on this network](../packages/core/test/transfer.test.ts) |
| An approval of one way is used on the other way | Both ways refuse it | [the_two_ways_do_not_mix](../tests/rescue/src/real/direct.rs), [an approval of one way is not accepted on the other](../packages/core/test/transfer.test.ts) |
| A token that takes a fee, lies or locks | Nothing in between compares the balances here. So we move only XLM, USDC and EURC, by their exact addresses, and read both balances from Stellar afterwards. The maker of USDC or EURC can still lock a wallet. The other tokens can go then | [only XLM, USDC and EURC, by their exact addresses](../packages/core/test/transfer.test.ts), [the script, one token at a time](../demo/one-by-one.mjs) |
| We made a mistake, and everything is lost at once | One move is never more than 500 XLM, 100 USDC or 100 EURC, and the first one is small | [up to our limit and not one unit more](../packages/core/test/transfer.test.ts), [first a small part, then the rest up to the limit](../packages/core/test/transfer.test.ts) |
| Somebody sends the stolen approval first, and our page says that nothing moved | We look on Stellar if the approval was used, and say it | [we can see on Stellar if an approval was used, whoever sent it](../packages/core/test/transfer.test.ts), [the script, one token at a time](../demo/one-by-one.mjs) |
| One connection makes the new wallet pay for things of strangers | Both must want the same parts, for about the same price | [one connection alone cannot raise the price, or make you pay for something of a stranger](../packages/core/test/transfer.test.ts) |
| One connection says that real money arrived, or that it did not | Both must say the same about the end. Else we say that we are not sure | [with two connections, one alone cannot say that it worked or that it failed](../packages/core/test/sending.test.ts) |
| A connection asks for more approvals, or for something else | We compare the trial with exactly this transfer, and stop | [stops when it wants anything else, more approvals, or does not work](../packages/core/test/transfer.test.ts) |

## Test money and real money

| What could go wrong | What stops it | Test |
|---|---|---|
| The page changes from test money to real money, and something from before stays | The page starts from zero. The extension forgets the approval, gives the permission back and closes its tab | [when the page changes its money, the approval, the permission and the screen from before are gone](../apps/extension/test/requests.test.ts), [the script, one token at a time](../demo/one-by-one.mjs) |
| Something is wrong, and people still move real money | One setting pauses real rescues. Then the page shows no way in, and a new extension does not listen to it. We cannot change an extension that somebody already has | [only our three rescue pages may ask, and real money only when it is switched on](../apps/extension/test/requests.test.ts) |
| You think that it is test money, and it is real | You choose first, and nothing is chosen for you. Every screen says "Test money" or "Real money", in words and in another colour | [every screen of the test-money pages says "Test money"](../demo/pages.mjs), [the script for real money, on a private network](../tests/real-money/run.mjs) |
| Varial (formerly Freighter) is on the other network | We ask it before every signature, show how to switch, and go on when it is right | [Varial on the wrong network: the page says how to switch, sees the change and goes on by itself](../demo/pages.mjs), [the script for real money, on a private network](../tests/real-money/run.mjs) |
| One connection lies about your wallet, your balances or the trial of a real rescue | Two connections, each run by somebody else, must say the same. When only one answers, we stop | [different answers stop, and so does one that does not answer](../packages/core/test/transfer.test.ts), [two names of the same connection are not two connections](../packages/core/test/transfer.test.ts), [the script for real money, on a private network](../tests/real-money/run.mjs) |
| A test wallet of our page receives real money, and its key is gone when the tab closes | It does not exist on the network with real money | [a test wallet from the try page is never offered for real money](../apps/web/test/real-money.test.ts) |
| Our contract, or a wrong copy of it, gets real money | The way for real money does not know any contract of ours | [our contract never gets real money](../packages/core/test/transfer.test.ts) |

**What this does not stop:** two connections can be wrong together. Then the screen could show wrong balances. What the
passkey signs would still be exactly the token, the amount and the new wallet that you saw.

## A stolen guard key

One key can stop the contract. [The security page](../SECURITY.md#the-guard-key) says more about it.

| What could go wrong | What stops it | Test |
|---|---|---|
| The thief of the guard key takes money | The key can only stop new rescues | [a_stolen_guard_key_cannot_take_anything](../contracts/rescue/src/test.rs) |
| Somebody else stops the contract | Only the guard can | [only_the_guard_can_stop_it](../contracts/rescue/src/test.rs) |
| The thief stops the contract | **Nothing stops this.** Rescues with this contract then end forever. The tokens stay in the old wallets, and a new contract can move them | [the_guard_stops_it_for_ever](../contracts/rescue/src/test.rs) |
| A stopped contract sleeps, wakes up and works again | It is still stopped | [a_contract_that_slept_is_still_stopped_when_it_wakes_up](../contracts/rescue/src/test.rs) |

## The old wallet

| What could go wrong | What stops it | Test |
|---|---|---|
| The wallet runs code that we do not know | We accept thirteen exact codes and stop at every other one | [code we do not know is a no, and we do not guess the rest](../packages/core/test/check.test.ts), [the_codes_are_the_ones_on_stellar](../tests/rescue/src/real.rs), [ten codes, and every one has a file that the Rust tests use](../packages/core/test/passkey-kit.test.ts) |
| A stranger has replaced the passkey, which is possible in four old codes of passkey-kit | **Nothing brings it back.** We see it right after your passkey is used the first time, say it, and stop | [when a stranger has replaced the key, we say exactly that, and nothing is approved](../packages/core/test/passkey-kit.test.ts), [in_the_old_codes_a_stranger_can_replace_the_passkey_and_then_the_owner_is_out](../tests/rescue/src/real/kit.rs) |
| The passkey of a passkey-kit wallet has run out, or may only do some things | We stop before anything is signed. The wallet would refuse it too | [a passkey with limits, another kind of key, or anything strange is a no](../packages/core/test/passkey-kit.test.ts), [an_expired_or_limited_passkey_moves_nothing](../tests/rescue/src/real/kit.rs) |
| The oldest code that we accept has a known weakness | It needs a rule with another kind of signer. We use only a rule with one passkey, and there it opens nothing. **If the same wallet also has such a rule, it is already open to others.** We cannot close it, only move the tokens out quickly | [the_known_weakness_does_not_open_a_wallet_with_only_a_passkey](../tests/rescue/src/real.rs), [the_known_weakness_is_real_in_the_oldest_code_with_another_kind_of_rule](../tests/rescue/src/real.rs) |
| No rule lets your passkey approve everything alone, because of more signers or limits | We stop | [one passkey that may approve everything](../packages/core/test/rescue.test.ts), [changed_rule_numbers_move_nothing](../tests/rescue/src/real.rs) |
| Nobody used the wallet for a year, so Stellar put it to sleep | The rescue wakes it up | [a_wallet_that_slept_for_a_year_is_rescued](../tests/rescue/src/real.rs), and `npm run test:asleep` with the real Stellar software |
| Waking it up costs far more than a normal rescue | We say the price before the passkey is asked, also for tokens that sleep, and stop when the new wallet cannot pay it | [a sleeping wallet, its code and the passkey checker are found, and the price is for exactly these](../packages/core/test/waking.test.ts), [a price that nobody should pay stops, and so does a new wallet that cannot pay](../packages/core/test/waking.test.ts), [a balance or a token that sleeps is part of the price, also when the wallet is awake](../packages/core/test/rescue.test.ts) |
| Somebody puts a strange contract at the address that we work out from your passkey, to hide your real wallet | We look past it when we know the other one. You can always press "This is not my wallet" and paste the address yourself | [a strange contract at the first address does not hide a real wallet at the second one](../packages/core/test/find.test.ts) |
| We cannot read one of your tokens, and it looks as if you had none | We name every known token that gave no answer | [a known token that we could not read is named, and never just missing](../packages/core/test/tokens.test.ts) |

## The extension

| What could go wrong | What stops it | Test |
|---|---|---|
| A page sends it something to sign | It accepts one new address and nothing else | [anything else opens nothing and saves nothing](../apps/extension/test/requests.test.ts) |
| Another website talks to it | Only our page, and the same page on your own computer | [the real extension starts with no permission for any site](../apps/extension/test/manifest.test.ts) |
| Another page gets the approval | It goes once, and only to the tab that asked | [the approval goes once, and only to the page that asked](../apps/extension/test/requests.test.ts), [a page that takes its approval in the same moment gets it only once](../apps/extension/test/requests.test.ts) |
| A page changes the new address in the middle | Another address is another rescue | [another address is another rescue and never changes the first one](../apps/extension/test/requests.test.ts) |
| It keeps the permission for a site | It gives it back, and says so if the browser did not take it | [a permission that did not go back is remembered, so we try again](../apps/extension/test/requests.test.ts), [a copy of our tab waits for the first one, and takes over when that is gone](../apps/extension/test/requests.test.ts), [but not while another rescue of the same site still needs it](../apps/extension/test/requests.test.ts) |
| A page fills your browser with tabs | Three open rescues for one page, not more | [a page cannot fill the browser with tabs](../apps/extension/test/requests.test.ts) |
| It asks for more sites than the one you typed | What you type becomes one exact address | [nothing else is accepted, and never more than one address](../apps/extension/test/site.test.ts) |
| Another passkey answers | Refused before anything is sent | [another passkey is refused before anything is sent](../packages/core/test/rescue.test.ts), [an answer to another question is refused](../packages/core/test/rescue.test.ts) |

## Our website

| What could go wrong | What stops it | Test |
|---|---|---|
| Foreign code runs on our page, or the page talks to a stranger | The browser allows only our own code and the Stellar connections that we name | [our page runs only its own code and talks only to the connections we name](../demo/test/threats.test.mjs) |
| The page gets a changed approval | It builds the rescue again and refuses any difference | [the website refuses an approval that was changed or is for someone else](../packages/core/test/rescue.test.ts) |
| You have an old extension that does not fit our page any more | The page asks for its version, and shows how to add the new one | [an extension that is too old is noticed](../apps/web/test/extension.test.ts) |
| Our page is offline too | The same page works from your own computer | [the real extension starts with no permission for any site](../apps/extension/test/manifest.test.ts) |

## Fake sites

| What could go wrong | What stops it | Test |
|---|---|---|
| A copy of our page talks to the real extension | The extension answers only our address | [the real extension starts with no permission for any site](../apps/extension/test/manifest.test.ts), [anything else opens nothing and saves nothing](../apps/extension/test/requests.test.ts) |
| A copy of our page shows its own address as your new wallet | You paste the address from your real wallet, and the extension compares all 56 characters. **This helps only if you copy it from your wallet.** A page that you visit in between could change what you copied, so afterwards you look at the last 6 characters in your wallet once more | [the new address must come from the wallet, whole and exact](../apps/extension/test/requests.test.ts) |
| **A thief buys the address of the dead site.** Your passkey works there again, and he asks it for all your tokens | We cannot stop this. When the site answers, we say that somebody else may own it now. The best defence is to move your tokens early | [a site that answers may belong to a stranger now, and we say so before we send anybody there](../apps/extension/test/words.test.ts) |
| Your old site still works, and a rescue is not needed | We ask the site first, and warn when it answers | [a site that works, or sends you on, still answers](../apps/extension/test/site.test.ts) |
| A fake extension with our name | **We cannot stop this.** Install it only from [our page](https://outlive-stellar.vercel.app/extension) or build it from this code | [our page looks for the ID that Chrome makes from this key](../apps/extension/test/manifest.test.ts) |

## Leaving Phoenix

| What could go wrong | What stops it | Test |
|---|---|---|
| Phoenix still owes you rewards for your stake, and forgets them when the stake ends | We ask before the exit, and again before you sign. Rewards come out first | [rewards that wait are named, and a stake does not leave without them by mistake](../packages/core/test/phoenix-exit.test.ts), [when Phoenix does not say if rewards wait, we do not say that there are none](../packages/core/test/phoenix-exit.test.ts) |
| A part of Phoenix sleeps, and waking it up costs far more than usual | We say the price before you sign. We stop above 150 XLM, when the price rises by more than a tenth, or when your wallet cannot pay | [when a part of Phoenix sleeps, we say the price first, and then it works](../packages/core/test/phoenix-exit.test.ts), [a price that rises by more than a tenth needs a new yes](../packages/core/test/phoenix-exit.test.ts) |
| A connection invents a pool, and you sign for the contract of a thief | Phoenix's real pools stand in our code. Every other one is refused | [a connection that adds the contract of a thief to the pools gets nothing signed](../packages/core/test/phoenix-exit.test.ts), [a pool that only a connection knows is not shown, and neither is a real one with another share token](../packages/core/test/phoenix.test.ts) |
| One connection hides your rewards, or invents some in a token of its own | A second connection must answer before you sign. On mainnet we accept only PHO as a reward | [one connection alone cannot hide rewards, or invent some](../packages/core/test/phoenix-exit.test.ts) |
| Phoenix cannot pay the rewards now, and that closes the way out too | The way out stays open, and we say it | [when Phoenix cannot pay the rewards, the way out stays open and we say it](../packages/core/test/phoenix-exit.test.ts) |
| Phoenix has emptied a pool, but still owes you rewards there | We ask the empty pools too | [pools: the empty one is left out, the biggest is first, the total uses the pools’ own price](../packages/core/test/phoenix.test.ts) |
| A pool gives no answer or is missing in the list, and it looks as if you had nothing there | We say how many pools did not answer | [a deposit counts free and staked shares together](../packages/core/test/phoenix.test.ts) |
| The pool pays less than the trial | The least amounts are part of the transaction. If it is less, nothing moves | [a stake leaves in one step, and the least is the trial minus half a percent](../packages/core/test/phoenix-exit.test.ts) |
| The pool asks for more than this exit | We compare it with the exact calls and stop | [if the pool asks for anything more than this exit, we stop](../packages/core/test/phoenix-exit.test.ts) |

## The connections to Stellar

| What could go wrong | What stops it | Test |
|---|---|---|
| A connection asks the passkey for something else | We build the text ourselves and stop when the trial wants more | [stops when a connection asks us to approve anything else](../packages/core/test/rescue.test.ts) |
| A connection makes you pay far too much | We stop above 5 XLM. If the rescue also wakes up an old wallet, that price is added, and it can never be more than 150 XLM | [a connection cannot make you pay far too much](../packages/core/test/sending.test.ts) |
| The connection breaks right after sending | We say that we are not sure, and look again. We say "nothing moved" only when Stellar says it, or when the time of the transaction is over | [when the line breaks while sending, we look, and never say that nothing moved without knowing it](../packages/core/test/sending.test.ts), [when its time is over and it did not run, it can never run, and only then nothing moved](../packages/core/test/sending.test.ts) |
| A connection is silent | Silence is never a yes or a no | [a connection that does not answer never looks like a yes or a no](../packages/core/test/check.test.ts) |

## The new wallet

| What could go wrong | What stops it | Test |
|---|---|---|
| The address has a mistake, or nobody has its key | The new wallet must approve too | [both_wallets_must_approve](../contracts/rescue/src/test.rs), [bad plans are refused](../packages/core/test/rescue.test.ts) |
| The app of the new wallet changes the transaction | We compare every part and stop | [a wallet that changes anything is refused](../packages/core/test/sending.test.ts) |
| It is a test wallet from our try page, and its key is gone when the tab closes | A test wallet does not exist outside the test network | [a test wallet from the try page is never offered for real money](../apps/web/test/real-money.test.ts) |
| The new wallet cannot hold the token | We say so before the passkey is asked | [a new wallet that is missing or cannot hold a token stops before the trial](../packages/core/test/rescue.test.ts) |
