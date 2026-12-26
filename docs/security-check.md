# How we checked the rescue

This is our own work. It is **not an audit**, and nobody outside this project has checked the code.
Here is what we ran from 23 to 25 December 2026, what it found, and what is still a risk.

## The tools

| Tool | What it found | What it means here |
|---|---|---|
| `cargo clippy`, warnings count as errors | Nothing | GitHub runs it on every push |
| `npm audit` | Nothing | GitHub runs it on every push |
| `cargo audit` 0.23.0 | 2 weak spots, 2 packages that nobody looks after | None of them is in the finished contract, [see below](#cargo-audit) |
| [Scout](https://github.com/CoinFabrik/scout-audit) 0.3.19 for Soroban | 2 "critical", 3 "medium", 1 "enhancement" | None is a fault, [see below](#scout) |
| [cargo-mutants](mutation-test.md) 27.1.0 | It broke the rescue contract in 32 ways | The tests noticed all 32 |
| Random input | 48 random cases for each rule on every run | [The contract](../contracts/rescue/src/test.rs), [with real signatures](../tests/rescue/src/real.rs) |

### Scout

| What Scout says | Where | Why it is no fault |
|---|---|---|
| Critical: this could overflow | `deadline - now` | The lines before refuse a deadline that lies in the past, so the result is never below zero. If it ever were, the contract would stop: `overflow-checks` is on in [Cargo.toml](../Cargo.toml) |
| Critical: this could overflow | `i + 1` | `i` counts the tokens in the list, and there are at most 8 |
| Medium: unsafe `unwrap` | `guard()` | The guard is set in the same moment in which the contract is created. Without it the call would stop, and nothing would move |
| Medium: storage without access control | `all.push_back(…)` | This is a list in memory for the balances. Nothing is saved |
| Medium: a list as input, not checked | `moves` | `check_moves` checks every entry before anything else happens |
| Enhancement: no event | `stop()` | It does publish one, `Stopped`. Scout does not see it |

Scout could not read its own list of known weak packages. `cargo audit` did that part.

### cargo audit

| Package | What is known | Where we use it |
|---|---|---|
| `crypto-bigint` 0.5.5 | RUSTSEC-2026-0387, a secret could leak through the time a calculation takes | Only in tests. Stellar's test tools bring it |
| `curve25519-dalek` 4.1.3 | RUSTSEC-2026-0620, only on computers that use AVX-512 | Only in tests. Our Rust version does not use that part |
| `chrono`, `paste` | Nobody looks after them any more | `paste` only in tests, `chrono` is only named in the lock file |

## The known weakness in the oldest wallet code

We accept three wallet codes of Smart Account Kit. The oldest, `1b5f4534…`, is from before the fix of
[GHSA-jpg9-m7w4-c7wc](https://github.com/OpenZeppelin/stellar-contracts/security/advisories/GHSA-jpg9-m7w4-c7wc).
The weakness needs a rule with another kind of signer: another account that points back to the wallet.
The fix came with version 0.7.3. A rescue uses only a rule with one passkey and nothing else, and this
weakness does not open such a rule. Three tests with the real wallet code show it:

- [In the oldest code the weakness is real](../tests/rescue/src/real.rs), when a wallet has such a rule:
  `the_known_weakness_is_real_in_the_oldest_code_with_another_kind_of_rule`.
- With only a passkey it opens nothing: `the_known_weakness_does_not_open_a_wallet_with_only_a_passkey`.
- We never sign with any other kind of rule: [one passkey that may approve everything](../packages/core/test/rescue.test.ts).

**What stays true:** a wallet can have several rules. If the oldest code has a passkey rule and also a weak one,
the wallet is already open to others, with or without Outlive. We still let you move the tokens out, because
refusing would leave them in an open wallet.

## The attack reviews

Each time, a fresh review tried to steal, lock or destroy money. It started from zero, without knowing how the code
came about. These are our own reviews. Nobody from outside did them. The [list of threats](threats.md) grew with them.

### Round 1: the contract and the rescue code

Nothing critical and nothing high. Two medium findings, both fixed:

| Finding | What we did |
|---|---|
| Waking up an old wallet can cost 40 to 90 XLM on mainnet. We stopped at 5 XLM, and only after the passkey | [We ask for the price before the passkey](../packages/core/src/waking.ts), show it, and stop when the new wallet cannot pay |
| A test failed now and then for a reason that had nothing to do with the contract | The test no longer depends on a cost limit |

It also found tests that passed for a wrong reason, for example a changed approval that was refused only because
something else was missing. They now run once with an honest approval too, and then they must work.

### Round 2: from zero again, two reviewers

One attacked the contract, with 252 tricks by a bad token and 28 deliberate changes of the code. **In the
contract: nothing critical, high or medium.** The finished file did not have to change. The other attacked the
extension, the website and the rescue code. Nothing critical, nothing high for test money, five medium findings,
all fixed:

| Finding | What we did |
|---|---|
| The throwaway wallet of our try page could have become the new wallet for real money. Its key is gone when the tab closes | [It does not exist outside the test network](../apps/web/test/real-money.test.ts) |
| For a fraction of 1 XLM a stranger could hide your real wallet from our search, and there was no way to type the address | [We look past it](../packages/core/test/find.test.ts), and "This is not my wallet" is always there |
| A thief can buy the address of the dead site. Our screen sent people there | The screen now says that somebody else may own it, and [the list](threats.md#fake-sites) names it. Nobody can stop it |
| The last 6 characters of an address can be copied in about 24 minutes on a small computer | [You paste the whole address](../apps/extension/test/requests.test.ts), and all 56 characters are compared |
| When the line broke right after sending, the page said "Nothing moved", although everything had moved | [We say that we are not sure](../packages/core/test/sending.test.ts), and look again. We found this one ourselves at the same time |

From the smaller findings we also fixed these: a permission that stayed when a tab was copied, an approval that
could be handed over twice to the same page, tokens with strange names or impossible numbers, a token that vanished
from the list when a connection failed, a price that left out sleeping tokens, an extension that is too old for the
page, a page that fills the browser with tabs, and a connection that lies about the time.

### Round 3: from zero again, a new reviewer

Nothing critical, high or medium in the rescue, the extension or the contract. But one **high** finding in the
Phoenix page, which was already online for real money. It was there from the first day of that page:

| Finding | What we did |
|---|---|
| Phoenix pays rewards for a stake. When the stake ends before they are taken, Phoenix forgets them. Our page never said so. The reviewer ran Phoenix's own staking code from mainnet and showed it. We do not know of anybody who lost rewards this way | [We ask for waiting rewards](../packages/core/test/phoenix-exit.test.ts) before the exit and again before the signature. They come out first. Fixed on 24 December 2026, and again after round 4 |

We also fixed its smaller findings: a pool that does not answer no longer looks empty, Phoenix uses the time of
Stellar too, a very late "look again" never says that nothing moved, and the text about the permission is right
when two rescues use the same site.

### Round 4: from zero again, a new reviewer

Nothing critical, high or medium in the rescue, the extension or the contract. That was the second round in a row
for them. The Phoenix page had one **high** and two medium findings. The reviewer asked the real contracts about 58
real stakers, from public history and without sending anything:

| Finding | What we did |
|---|---|
| High: parts of Phoenix sleep on Stellar. Waking them up costs about 9 XLM, and our limit of 5 XLM stopped people from taking their rewards. Only the button that leaves the rewards behind still worked | [We ask for the price of waking up](../packages/core/test/phoenix-exit.test.ts), show it, and the rewards come out |
| Medium: leaving the PHO and USDC pool costs about 91 XLM now, for the same reason. The page said "You can leave" and then stopped | The same. The page also says that you can wait until somebody else has woken it up |
| Medium: Phoenix has emptied one old pool, but still owes rewards there. The page said that it sees nothing | We ask the empty pools too, and the rewards can come out alone |

We checked the repair with some of the same real accounts, again without sending anything: what was blocked before
is now ready to sign, with its real price. No real person has done it with our page yet.

### Round 5: from zero again, a new reviewer

Nothing critical, high or medium in the rescue, the extension or the contract, for the third round in a row. One
**high** finding on the Phoenix page, again with a script that showed it:

| Finding | What we did |
|---|---|
| We took the list of Phoenix's pools from a public connection. A hacked one could add the contract of a thief and call your own USDC its "shares". You would have signed them away | [Phoenix's 13 real pools](../packages/core/src/phoenix-pools.ts) now stand in our code. Three independent connections gave the same list. Every other pool is [refused before we ask anything](../packages/core/test/phoenix-exit.test.ts) |

We also fixed its four smaller findings: the way out stays open when Phoenix cannot pay the rewards, a price that
rises by more than a tenth stops us, the page says when leaving costs more than it brings, and a claim that is not
confirmed gets a "Look again" too.

### Round 6: only the Phoenix page, from zero, a new reviewer

Nothing critical and nothing high. Two medium findings, both fixed:

| Finding | What we did |
|---|---|
| A part that is too expensive blocked every part behind it. Today that is real: leaving one pool costs about 91 XLM, and the same people have rewards in another one | "Look at the next part" stands on every screen, and [what pays off comes first](../demo/pages.mjs) |
| One connection alone could hide rewards | [A second, independent connection](../packages/core/test/phoenix-exit.test.ts) must answer too before anybody signs an exit |

We also fixed three smaller ones: rewards that are not in PHO are refused, pools that are missing in an answer are
counted, and the browser asks before you close the page while something is being sent.

### Round 7: the newest changes, from zero, a new reviewer

**Nothing critical, high or medium.** We fixed three of its six small findings: the page now says clearly that your
rewards arrived, a reward that is already gone gets a "Look again", and the browser also asks before you close the
page while we are not sure. The other three stand in the list below.

### Round 8: the way for real money, from zero, two reviewers

One attacked the money path, the other one our private test site and every new screen. **Nobody could send tokens to a stranger.
Nothing critical.** One high finding in our private site, which nobody had used with real money at that time, and eight medium ones:

| Finding | What we did |
|---|---|
| High: a test left a wrong build of our private site in the folder of the real one. A wallet could not have been made with it. No money would have been lost | [The test build has a folder of its own](../demo/build-own-money-site.mjs) and opens only on our own computer |
| The private site would have taken 5 XLM before anybody knew that Outlive can get them out | [The passkey must open the wallet once](../demo/own-money-site/wallet.js), with the same steps as in a rescue, before any money goes in |
| The private site worked at any address. A passkey made at the wrong one could not have been found later | The real one opens at one name only, and shows that name |
| One connection alone could say that real money had arrived, or that it had not | [Two connections must say the same about the end](../packages/core/test/sending.test.ts). Else the page says that it is not sure |
| Somebody who sees an approval can send it first. The money still goes to the right wallet, but our page said that nothing had moved | [We look if the approval was used](../packages/core/test/transfer.test.ts), and say what happened. [A script did it for real](../demo/one-by-one.mjs) |
| One connection alone could make the new wallet pay for things of strangers | [Both must want the same parts, for about the same price](../packages/core/test/transfer.test.ts) |
| The page said "You are finished" when the rescue tab was closed too early, with money still in the old wallet | It says that the tab is gone, and offers to move more |
| "Try again" could repeat an old amount for ever | It reads the balance again |
| While the page waited for the right network, another button could start something else | Nothing else can be pressed in that time |

We also fixed most of the small findings. For example, one connection alone cannot frighten you with "your passkey was removed" any more, and
the rescue tab says that an amount stayed in the old wallet only after it has looked. Both reviewers checked the repairs once.

**Found afterwards, by our two rescues of real money:** a connection that was a few seconds behind showed an old balance, and our page
warned that something was wrong. The money was right. The page now looks again first. Another time a busy connection
stopped the check of an approval, and the page showed an error that nobody can read. Now it asks again and says what happened.
[The script](../demo/one-by-one.mjs) runs with both kinds of connection. No review came after these changes.

## What is still a risk

- **Nobody outside this project has checked it.** Our own reviews can miss things.
- **A thief who owns the dead site's address** can ask your passkey for everything. We only warn.
- **Our own page can be attacked.** The address that you paste from your wallet is the defence. It does not help
  when you copy it from the page, or when another page changes what you copied.
- **One key can stop the contract forever.** It cannot move money. [What it can do](../SECURITY.md#the-guard-key)
- **A move can carry extra text**, and our contract repeats it in its public log. No money is at risk, both wallets
  must sign it, and our page refuses it. Do not trust text in that log.
- **One connection to Stellar can lie** about balances and prices. It cannot change what the passkey signs, or lead
  you to another contract. With test money we ask only one. With real money two must agree, but two can be wrong together.
- **Real money has moved this way only twice**, [5 XLM of our own](../EVIDENCE.md#real-money-after-the-website-was-deleted) out of the same wallet. Scripts did more, with test money.
- **With real money anybody who sees your approval can send it.** The money goes to your new wallet all the same,
  and we say it.
- **A token that locks, or that takes a fee**, cannot be rescued. The other tokens can.
- **We have not left the real Phoenix with real money**, and have not taken real rewards there. We only ran trials.
- **One connection can still be a nuisance on the Phoenix page.** It can invent waiting rewards and so stop an exit,
  or say that Phoenix does not pay them now. "Look again" after a lost answer asks the same connection as before.
  No money is lost, and it ends when that connection is well again.
- **Phoenix's own team can replace its contracts.** Then our page stops, or behaves in a way that we did not test.
- **One connection could say "too late, nothing moved"** about an exit that it kept and sends later. The money
  still goes only to its owner, but the page would be wrong for some minutes.
- **We did not test** a finger on a phone with the new contract, and nothing was sent on mainnet.
