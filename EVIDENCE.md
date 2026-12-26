# Evidence

Every contract and transaction here is ours. [Two rescues](#real-money-after-the-website-was-deleted) were real money on Stellar
**mainnet**. All the rest is on Stellar **testnet**, and two tests ran on a private network instead. They say so, and have no links.
Each transaction was checked on Horizon, a second source next to the connection
that sent it. The same facts for programs: [deployments/testnet.json](deployments/testnet.json).

## Contents

**State**

- [What works and what does not](#what-works-and-what-does-not)

**Rescues by a person**

- [Real money, after the website was deleted](#real-money-after-the-website-was-deleted)
- [A person rescues real money](#a-person-rescues-real-money)
- [A person rescues a wallet from a deleted website](#a-person-rescues-a-wallet-from-a-deleted-website)
- [A person rescues a wallet into Varial (formerly Freighter)](#a-person-rescues-a-wallet-into-varial-formerly-freighter)
- [A person moves one token at a time](#a-person-moves-one-token-at-a-time)
- [A real finger, 23 December 2026](#a-real-finger-23-december-2026)

**Rescues by a script**

- [One command shows it all](#one-command-shows-it-all)
- [One token at a time, without our contract](#one-token-at-a-time-without-our-contract)
- [A dress rehearsal for real money](#a-dress-rehearsal-for-real-money)
- [Our own small story, with test money](#our-own-small-story-with-test-money)
- [Wallets made with passkey-kit](#wallets-made-with-passkey-kit)
- [The same rescue through the extension](#the-same-rescue-through-the-extension)
- [A passkey rescue after the website is gone](#a-passkey-rescue-after-the-website-is-gone)
- [Only a browser, everything online](#only-a-browser-everything-online)
- [The try page](#the-try-page)
- [A wallet that sleeps](#a-wallet-that-sleeps)

**Phoenix and the sample app**

- [Leaving Phoenix](#leaving-phoenix)
- [The sample app](#the-sample-app)

**Contracts and costs**

- [Contracts](#contracts)
- [The rescue contract](#the-rescue-contract)
- [The exit contract](#the-exit-contract)
- [The very first deployment](#the-very-first-deployment)
- [The check for wallet teams](#the-check-for-wallet-teams)

## What works and what does not

State on 25 December 2026.

| Part | State | Proof |
|---|---|---|
| A person rescues a wallet from a deleted website | Works on testnet. A finger on a phone found the wallet, and a laptop PIN approved the exit | [transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc), [the full story](#a-person-rescues-a-wallet-from-a-deleted-website) |
| The same, into the person's own Varial (formerly Freighter) wallet, with everything online | Works on testnet. The website was still there, so the extension warned first | [transaction](https://stellar.expert/explorer/testnet/tx/ceb962712e85b08786c9bf38c21cacbcef29a316230b4d3ecd14647ee0da188c), [the full story](#a-person-rescues-a-wallet-into-varial-formerly-freighter) |
| One-command demo | Works on testnet with the real extension and a virtual passkey reader | [one run](#one-command-shows-it-all), [script](demo/demo.mjs) |
| Someone else's passkey, a changed amount, a changed address | All three refused by testnet, nothing moved | [transactions](#three-attacks-in-the-same-run-all-refused) |
| Every screen of the extension and the page for the new wallet | Works on testnet, also in a run that causes every problem it can | [transaction](https://stellar.expert/explorer/testnet/tx/9ace30f0835e9dfe3671de7e0eb2a4e66fb74c9185906e9c625b49dccc028420), [script](demo/rescue.mjs), [tests](apps/extension/test) |
| Only a browser: our page online, the extension from its download button, and a wallet of another website | Works on testnet with a virtual passkey reader | [transaction](https://stellar.expert/explorer/testnet/tx/51788fdf1a7bc21e6fcb5fed865ff173773680b3bf8624dcfd5a37139c9bb8dd), [script](demo/online.mjs) |
| Try page: make a wallet, lose its website, rescue it | Works on testnet with a virtual passkey reader. A person also did it with a finger on an Android phone, [without a saved transaction](#the-try-page) | [transaction](https://stellar.expert/explorer/testnet/tx/fb6fd8d7bd2bf3e6502d94c71c4db561eb73f0fba50b4815abb55bded08afcf3), [script](demo/pages.mjs) |
| Leaving Phoenix with your own wallet | On mainnet we ran trials only and sent no real exit yet. On testnet a full exit works, stake included, in a pool that runs Phoenix's own code | [transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a), [the full story](#leaving-phoenix), [tests](packages/core/test/phoenix-exit.test.ts) |
| Home page: looks inside an address, tries an exit from every Phoenix pool | Works. It reads live from Stellar mainnet and moves nothing | [script](demo/pages.mjs), [tests](packages/core/test/phoenix.test.ts) |
| Sample app: a savings app of our own that never had a website | On testnet. Anyone can try the exit on our home page without a wallet | [real exit](https://stellar.expert/explorer/testnet/tx/c78145f1fe7958f885c46c2529daae9576d092174c6372230af8e2189f6b572e), [address](#the-sample-app), [tests](contracts/sample-app/src/test.rs) |
| Check for wallet teams | Works on testnet. It reads mainnet too, but we have not run it on a mainnet passkey wallet. It does not test the passkey itself | [our sample wallet](#the-check-for-wallet-teams), [tests](packages/core/test/check.test.ts) |
| Wallet finder | Same address as the passkey-kit package and as a real Smart Account Kit wallet | [test](tests/finder/passkey-kit.test.js), [rescue script](demo/rescue-without-screens.mjs) |
| Rescue contract: moves tokens out of a passkey wallet, and can do nothing else | On testnet | [tests](contracts/rescue/src/test.rs), [tests with the real wallet codes](tests/rescue/src/real.rs), [address](#contracts) |
| A wallet that nobody used for months, so Stellar put it to sleep | Found and rescued on a private network with the real Stellar software, for all three wallet codes that we accept | [script](tests/asleep/run.mjs), [one run](#a-wallet-that-sleeps) |
| Exit contract: our older one, only for the sample app | On testnet. [Do not send tokens to it](SECURITY.md#the-older-exit-contract) | [tests](contracts/exit/src/test.rs), [address](#contracts) |
| Every page works for a screen reader and with the Tab key alone | Tested by a script at two sizes, not yet by a person who needs it | [script](demo/pages.mjs) |
| Wallets made with passkey-kit | Works on testnet with the real extension and a virtual passkey reader, for two of the oldest codes. Ten codes pass our tests. [In four of them](#wallets-made-with-passkey-kit) anybody can replace the passkey, and then nobody can help | [transaction](https://stellar.expert/explorer/testnet/tx/831f3e36bcbd3f807d56dbbc1b4e131ff4b29aea4d0b41ddc488d46e6198a9d2), [transaction](https://stellar.expert/explorer/testnet/tx/884501edde58381c6bc87c42d8876c770861c381802016025e88bf86987b67ef), [script](demo/kit-wallets.mjs), [tests](tests/rescue/src/real/kit.rs) |
| The rescue of another site's passkey on a phone | Not yet. Phone browsers do not run our extension | |
| The way for real money: one token, one approval, no contract of ours | Works on testnet. A person did it with a finger on a phone and Varial (formerly Freighter), and a script does it with attacks | [transactions of the person](#a-person-moves-one-token-at-a-time), [of the script](#one-token-at-a-time-without-our-contract), [script](demo/one-by-one.mjs), [tests with the real wallet codes](tests/rescue/src/real/direct.rs) |
| The same screens for real money | Works on a private network that has the name of mainnet. Two connections must agree, and only XLM, USDC and EURC move, up to a limit | [one run](#a-dress-rehearsal-for-real-money), [script](tests/real-money/run.mjs) |
| A rescue of real money | Done twice by a person, with the same 5 XLM of our own. The second time the website of the wallet was deleted. Open to everybody as beta since then. We have not tried it with a real passkey-kit wallet, USDC or EURC | [after the website was deleted](#real-money-after-the-website-was-deleted), [the first time](#a-person-rescues-real-money), [the setting](packages/ui/src/real-rescues.ts) |
| Security audit | Not done | [what we did instead](docs/security-check.md), [every threat and its test](docs/threats.md) |

## Contracts

| Contract | Address | File size | Code fingerprint |
|---|---|---|---|
| Rescue: moves tokens out of a passkey wallet | [`CAUAFFOPIFPARWDKOO7QEAFMEDN3ZG6IMJ6EPK77NGC2OWOAVBOBYPRX`](https://stellar.expert/explorer/testnet/contract/CAUAFFOPIFPARWDKOO7QEAFMEDN3ZG6IMJ6EPK77NGC2OWOAVBOBYPRX) | 5,951 bytes | `8fd1088650d0739e…` |
| Exit: our older contract, only for the sample app | [`CA5Y3GA6UWNXB4VQOI3V4VIEIKJ52GC4NVUPE4NSDQD37POJC4EKBGFA`](https://stellar.expert/explorer/testnet/contract/CA5Y3GA6UWNXB4VQOI3V4VIEIKJ52GC4NVUPE4NSDQD37POJC4EKBGFA) | 6,462 bytes | `2b4809a9d1f68e89…` |

The deploy script downloads each contract again and checks that it is byte for byte
the file we built. The finished file of the rescue contract is
[in this repository](deployments/outlive_rescue.wasm). GitHub builds it again from the source on Linux
and stops when one byte differs ([the check](.github/workflows/tests.yml)). It also built the exit contract:
[that file](https://github.com/Prashant-Mishra-12569/outlive/actions/runs/51254557911)
has the same fingerprint as the one on testnet. The rescue contract is paid for until ledger
9,341,590 and the exit contract until ledger 9,326,129, both about 169 days after 23 December 2026.

**Which contract a rescue used:** the two rescues by a person on 23 December 2026, and the ones on our
online pages, used the exit contract. The ones on 25 and 26 December 2026 used no contract of ours. The rescue contract is newer. Each section says which one it was.

## The rescue contract

| What | Network cost | Transaction |
|---|---|---|
| Upload rescue code | 1.0637056 XLM | [f9c9957a…](https://stellar.expert/explorer/testnet/tx/f9c9957a6cfe7d109c0714a4cc3d63019929655e3bdc0f8989aa8c45daef4ae8) |
| Create rescue contract | 0.0042131 XLM | [17cd340e…](https://stellar.expert/explorer/testnet/tx/17cd340e53a646238f7478411b21059bbc424b5b54bd217b81f169ad59ca30f4) |
| Keep rescue address alive | 0.0867613 XLM | [1caf3836…](https://stellar.expert/explorer/testnet/tx/1caf3836a5dde9d6f8a77c07710df750f3398df8eac627d030e44d031ce718ee) |
| Keep rescue code alive | 24.7200794 XLM | [5f3e6be5…](https://stellar.expert/explorer/testnet/tx/5f3e6be568e4157ab8cd89e37d30ca0df5b63acfb4e07bad657ff6b5801c2a01) |
| One real rescue of 100 XLM | 0.0013017 XLM | [bc80b1b0…](https://stellar.expert/explorer/testnet/tx/bc80b1b0c330e28b900bb7e4edde5edd8f7383dc3d1e44954c06b74d4c89c659) |
| Create a second copy of the rescue contract | 0.0042131 XLM | [dd99f079…](https://stellar.expert/explorer/testnet/tx/dd99f0799c5311425318ceafe34924d7ec0d4433df7ea384536d4a6a9dc67bfb) |
| The guard stops the second copy | 0.0010779 XLM | [1f8613b3…](https://stellar.expert/explorer/testnet/tx/1f8613b3e50abe96c863ded3f737aeff242ef09523785eb4b84a19da2380c628) |

The first rescue moved 100 XLM between two throwaway accounts with ordinary keys. The rescues with a
passkey are [below](#a-passkey-rescue-after-the-website-is-gone).

**We tried the emergency stop for real.** We made a second copy with the same code and the same guard,
[`CC63ABZKXJM5OQW7FJKRCH3Q6TA5PQQ6HXVWJ4YWCSYK4EZCHHDT5C2L`](https://stellar.expert/explorer/testnet/contract/CC63ABZKXJM5OQW7FJKRCH3Q6TA5PQQ6HXVWJ4YWCSYK4EZCHHDT5C2L),
and the guard stopped it. That copy now refuses every rescue with error 1. The real one still works.

## The exit contract

| What | Network cost | Transaction |
|---|---|---|
| Create exit contract | 0.0052490 XLM | [f50276ce…](https://stellar.expert/explorer/testnet/tx/f50276ce0c456e91df601b6c586188f87de99c97023434b0a20af6c9ba15392d) |
| Keep exit address alive | 0.1114730 XLM | [a9606320…](https://stellar.expert/explorer/testnet/tx/a9606320f37250531da5e13d95c34003ef897b6d51d8638bc95d8c07474ec58a) |
| Keep exit code alive | 57.5114663 XLM | [88a6890b…](https://stellar.expert/explorer/testnet/tx/88a6890b5f784daa0124e21a6efa788605aa64a5d2568e94f6f1b75c9b7dd090) |
| One real exit of 100 XLM | 0.0015099 XLM | [db0b56a3…](https://stellar.expert/explorer/testnet/tx/db0b56a3a2aeed034b8d7d76f08c3b707aa6926be6f3ba51ecf27dc9686ec143) |

The exit moved 100 XLM. The old account went from 10,000 to 9,900 XLM. The new
account went from 10,000 to 10,099.9984901 XLM: 100 XLM more, minus the cost.

**What this exit does not show:** it was signed with ordinary keys, not with a
passkey. The passkey rescue is below.

A trial of the same exit that asked for one unit more than would arrive was
refused with error 6 (`BelowFloor`). Trials are not sent, so there is no link.

## The sample app

A small savings app of our own: [its code](contracts/sample-app/src/lib.rs). It
never had a website. That is how an app looks when its site is gone.

[`CAD272LPSISC6AYC6GOAELJUIBZJAQBEVWUOUWTPUZULZP6JNVVEEYLV`](https://stellar.expert/explorer/testnet/contract/CAD272LPSISC6AYC6GOAELJUIBZJAQBEVWUOUWTPUZULZP6JNVVEEYLV)
has 2,581 bytes and the code fingerprint `b763e022026965b0…`. It is paid for
until ledger 9,335,465, about 169 days after 23 December 2026.

| What | Network cost | Transaction |
|---|---|---|
| Upload sample app code | 0.3607352 XLM | [bc41b3ef…](https://stellar.expert/explorer/testnet/tx/bc41b3ef41095a201d465bc0183fdf70a8b670b34a14c77f087a4dad056b55eb) |
| Create sample app contract | 0.0027270 XLM | [674dbe25…](https://stellar.expert/explorer/testnet/tx/674dbe25c25e7c075fdc6f1bef4c9e35c17203becbd0c1f92cfb63e588d6b6a9) |
| Keep sample app address alive | 0.0522858 XLM | [b3ace845…](https://stellar.expert/explorer/testnet/tx/b3ace845147313af4adcde6cfe9f1ac1fe542cfc08f67c82c1cf1f12dc91e991) |
| Keep sample app code alive | 8.3732685 XLM | [c1d93c5e…](https://stellar.expert/explorer/testnet/tx/c1d93c5e88dfa445732dedc6ba8449bc7f2c178ece2d7fdaec7f6235189045cf) |
| Put 100 XLM into the sample app | 0.0589180 XLM | [0bbc4c19…](https://stellar.expert/explorer/testnet/tx/0bbc4c197399112195103d14665dbe034d1e1076888a030f53554391de4e0756) |
| Put 100 XLM into the sample app, to leave again | 0.0466022 XLM | [bc18946c…](https://stellar.expert/explorer/testnet/tx/bc18946c08b8e5fdbda9dfdcb2b9142947348c9092241c8ef5ddea5b4826c9dd) |
| One real exit from the sample app | 0.0011337 XLM | [c78145f1…](https://stellar.expert/explorer/testnet/tx/c78145f1fe7958f885c46c2529daae9576d092174c6372230af8e2189f6b572e) |

The last one is a real exit through our exit contract. All 100 XLM came out, and the
money of the other account stayed inside. That account is the sample on our home
page. Nobody has kept its key.

**What this exit does not show:** it was signed with an ordinary key, not with a passkey.

## Leaving Phoenix

**On mainnet we only try.** The page asks every one of Phoenix's 12 pools with money
for an exit, and checks that a pool wants nothing from the person except this exit. No
real exit has been sent on mainnet, so we do not claim one.

**On testnet the whole way out is real.** We put Phoenix's own code on testnet: the
pool and its staking contract are byte for byte the code of the XLM and USDC pool on
mainnet. The share token is the code that Phoenix's factory uses for new pools. The
[sample pool](https://stellar.expert/explorer/testnet/contract/CCRRK6UWVLS2BEXAFJFHXHFMHS245SRIJ6ZREBIZBKB53ITKALFBRC7Z)
holds test XLM and a token that we made up. Its code:

| Part | Same code as | Fingerprint |
|---|---|---|
| Pool | [`CBHCRSVX…EVU6BIZX`](https://stellar.expert/explorer/public/contract/CBHCRSVX3ZZ7EGTSYMKPEFGZNWRVCSESQR3UABET4MIW52N4EVU6BIZX) on mainnet | `167ab414a226427d…` |
| Staking | [`CAF3UJ45…KZKNBJ3`](https://stellar.expert/explorer/public/contract/CAF3UJ45ZQJP6USFUIMVMGOUETUTXEC35R2247VJYIVQBGKTKBZKNBJ3) on mainnet | `57ba0367fd7f5edd…` |
| Share token | new pools of Phoenix's factory | `36569aa188be6573…` |

Its staking contract is `CDXBOIZ7PF3FH2Z62QWY56RTVYUVQI6ZYXAWEHOZDCQ6EGY756JNHZPS`, and its share token is `CAJ4XJPTD2YJQZZ4RK7L6XYUGGISDKXZR5NX4RGSD3MXXJEOG4Y5O7C5`.
All three are paid for until ledger 9,335,826, about 169 days after 23 December 2026.

| What | Network cost | Transaction |
|---|---|---|
| Create the SAMPLE token | 0.0066561 XLM | [8a7cc1e4…](https://stellar.expert/explorer/testnet/tx/8a7cc1e4582e89f612fda96d1a1c5422dfe5db56643773887f3ff51214b9eecb) |
| The first account accepts SAMPLE | 0.0000100 XLM | [6fb5881f…](https://stellar.expert/explorer/testnet/tx/6fb5881f9117463bc1bb61156bca81275a16fc533d648d25af5e947f15fdb684) |
| Make 900 SAMPLE | 0.0004640 XLM | [99d312dc…](https://stellar.expert/explorer/testnet/tx/99d312dce9176e7af252599ed971f04c873f59ce839fdbe3f43c3f5f03c6696e) |
| Create the sample pool | 2.1552174 XLM | [b517177d…](https://stellar.expert/explorer/testnet/tx/b517177d627a6129c52c3b96937cc0f30111285e592ed791af661f10ebad46db) |
| Keep sample pool address alive | 0.0311628 XLM | [eb3ffc38…](https://stellar.expert/explorer/testnet/tx/eb3ffc38c659666936ba43b6b8d1db75bcfb9bc8483a337fdbe40c4252920a3a) |
| Keep sample pool code alive | 65.1684338 XLM | [92ad685c…](https://stellar.expert/explorer/testnet/tx/92ad685caaa066b08486961cd8cb48b14acb46c06f11c681a756cb04aba665e8) |
| Keep sample staking address alive | 0.0371079 XLM | [b0da1c5a…](https://stellar.expert/explorer/testnet/tx/b0da1c5aeca546ab2f3abe3b457d7a9d42981dbb2a3ab99d7222b363d0673b1a) |
| Keep sample staking code alive | 47.7065051 XLM | [c498f7c9…](https://stellar.expert/explorer/testnet/tx/c498f7c9b6cfb203cef5433224506645e984674b6645c2e83d05687c4a1cdd0f) |
| Keep sample shares address alive | 0.0858569 XLM | [2717411a…](https://stellar.expert/explorer/testnet/tx/2717411a641820a5ced94208f8a810c912f3389986e1641d45ed1ec2e692a704) |
| Keep sample shares code alive | 14.0244915 XLM | [3d5c63da…](https://stellar.expert/explorer/testnet/tx/3d5c63da23543235b2526cbd75a07c956210a13b57845dacbb7d36c407951e65) |
| Keep the SAMPLE token alive | 0.1453071 XLM | [bfa57f68…](https://stellar.expert/explorer/testnet/tx/bfa57f688c3618b0965cace41a657519e0835aa889cd4de4a7b6ec7bd153321b) |
| Put 9,000 XLM and 900 SAMPLE into the pool | 0.0433669 XLM | [a2673bcc…](https://stellar.expert/explorer/testnet/tx/a2673bcc65385edc9ecc4d8c347f846f500cf27a901b7c82d1fba8ea94f7eb38) |

[The script](demo/pages.mjs) used the page like a person: it deposited 100 test XLM and
the other token, staked them, and left [in one transaction](https://stellar.expert/explorer/testnet/tx/6799c3c231656e6b82592e82d69de29197c173dc628d221d0f888f208845c73a).
The balances on Stellar rose by at least what the page had promised.

**What this does not show:** the test wallet of our page signed, not Varial (formerly Freighter).

## One command shows it all

`npm run demo` does the whole story with the real extension, our real page and a small
wallet website. This is one run on 23 December 2026. Yours gives new wallets and new links.

| Step | Transaction |
|---|---|
| Made a wallet with a passkey | [b88005d5…](https://stellar.expert/explorer/testnet/tx/b88005d5e00332c5c0f12a1d0bb9000210f2f938286b7dcba99614ba327f5a55) |
| Put 100 XLM in it | [ebe858ca…](https://stellar.expert/explorer/testnet/tx/ebe858ca70c4beccbd739aef080e8f61bd88f2ff7409be738aed2a0776622079) |
| Turned its website off, then rescued it with Outlive | [fdc31922…](https://stellar.expert/explorer/testnet/tx/fdc31922f0b7dc9c83a4e4489c8e6d9bfd84363610e0e67e891a77047cea9b5e) |

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 10000.0000000 XLM | 10099.9567815 XLM |

The network cost was 0.0432185 XLM, paid by the new wallet. This run used the rescue contract.

### Three attacks in the same run, all refused

They were sent to Stellar just before the money moved, while the old wallet was still full.

| Attack | Transaction |
|---|---|
| Someone else's passkey | [924d5de5…](https://stellar.expert/explorer/testnet/tx/924d5de56c6aae1999092dbb3a3cf1ed2ca648b476b1df5428a3c639d4596db3) |
| Amount changed after the approval | [7b466db8…](https://stellar.expert/explorer/testnet/tx/7b466db8b0975d17a74363336f7302f43b5a38816a0ddc07a9a54fe2c2a753a5) |
| New address changed after the approval | [ebf051d2…](https://stellar.expert/explorer/testnet/tx/ebf051d2b744903b4915a2823165364b5617dedaecaf3ec1fb27e59dd0005e40) |

**What this does not show:** the passkey reader is virtual, and a script pressed the buttons
and allowed the permission that Chrome asks for. A person did it by hand
[further down](#a-person-rescues-a-wallet-from-a-deleted-website).

## The check for wallet teams

[The check](packages/core/src/check.ts) reads one wallet and says what would still work
without its website. Our sample wallet for it is a real passkey wallet on testnet with 100 XLM:
[`CBPIYD3O42SMBJLFMRP4FENURKA6ZZIQXLDUICQKIUMZIALJTGGUQOZQ`](https://stellar.expert/explorer/testnet/contract/CBPIYD3O42SMBJLFMRP4FENURKA6ZZIQXLDUICQKIUMZIALJTGGUQOZQ).

| What | Transaction |
|---|---|
| Make the sample wallet | [7861c63c…](https://stellar.expert/explorer/testnet/tx/7861c63cb9c552e57d3d3bf3ff22011125a73dac580826911eb3b3938d241fa9) |
| Put 100 XLM into it | [35da1a39…](https://stellar.expert/explorer/testnet/tx/35da1a3973f048e48914dac2e10d43785c189b0376c694650576a81201e369c2) |
| Keep it alive | [73c8764e…](https://stellar.expert/explorer/testnet/tx/73c8764e69a48709df4822c389e069af4890077774efe099c986871fe41edca0) |

The answer is "Users can leave. 1 thing to fix": it has no second key.

**What this does not show:** the passkey reader was virtual and the passkey was not kept.
We have not run the check on a passkey wallet on mainnet. It never tests the passkey itself.

## The try page

On <https://outlive-stellar.vercel.app/try> anyone can do a real rescue with their own passkey.
[The script](demo/pages.mjs) did it on that same online page, with a virtual passkey
reader, on 23 December 2026, at the size of a phone and of a computer, still with the exit contract. Each time it checked these things:

- After the website is "gone", the page has nothing left: no address on the screen
  or in the link, and nothing kept in the browser.
- The passkey alone gives the same wallet address again.
- Before the approval, the old wallet still holds 100 XLM.
- Afterwards it holds 0, and the new wallet has 100 XLM more, minus the network cost.
  The script reads this from Stellar itself, not from the screen.

| Size | Transaction |
|---|---|
| 375 pixels wide | [fb6fd8d7…](https://stellar.expert/explorer/testnet/tx/fb6fd8d7bd2bf3e6502d94c71c4db561eb73f0fba50b4815abb55bded08afcf3) |
| 1,440 pixels wide | [c940cb40…](https://stellar.expert/explorer/testnet/tx/c940cb40f9748b775c489e63ec2240ebd37caf73112bd9d24e053ba02f1b4c52) |

**With a real finger:** on 23 December 2026 a person did this on an Android phone and told us that it
worked. They did not save the transaction, so this is a report and not a proof.

**What this does not show:** the two transactions above used a virtual passkey reader. The passkey belongs to our own
page, so the page may ask for it. For another site's passkey you need the extension.

## A person rescues a wallet from a deleted website

On 23 December 2026 a person did the whole rescue by hand, with the real
extension in their own Chrome. The wallet was made on
`outlive-sample-wallet.vercel.app` with an Android phone. That website was then
deleted, and its address answers 404.

| Step | What the person used |
|---|---|
| Find the old wallet | A finger on the phone |
| Approve the exit | The PIN of the laptop |
| Sign with the new wallet | A test wallet on our page |

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 10,000.0000000 XLM | 10,099.9743123 XLM |

The network cost was 0.0256877 XLM, paid by the new wallet. This rescue used the exit contract.
[See the transaction](https://stellar.expert/explorer/testnet/tx/5b1f844e1a93bff82e512a6fe8e4a77675aa4705c4f38109969aae0dc5a1c3dc).

![The last screen of the rescue](docs/images/real-rescue-done.png)

**Why the laptop PIN?** Both steps used the same passkey. The phone had saved it
in Google Password Manager, which also put a copy on the laptop. The second time,
Chrome used that copy and asked for the PIN. The approval in the transaction
carries the passkey name `KvBXXDEM0QAINF_bvv-MPw`, the same as in the picture
from the phone below, and its own mark that it is a synced passkey. So we do not
say that a finger approved the money. It approved finding the wallet.

Chrome asked for permission for this one address, and the extension gave it back:

![The permission was given back](docs/images/real-rescue-permission.png)

This run also showed us a mistake. The last 6 characters of the new address could
be copied from the screen that asks for them. Now the
person pastes the whole address from the new wallet instead, and this screen does not show it before.
[The script](demo/rescue.mjs) checks that.

## A person rescues a wallet into Varial (formerly Freighter)

On 23 December 2026 a person did a whole rescue by hand, with everything online. They made a
wallet on <https://tea-caddy-wallet.vercel.app>, added the extension from our website, and
connected their own Varial (formerly Freighter) wallet on
<https://outlive-stellar.vercel.app/rescue>. That wallet received the money and signed the last step.

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 4,999.7059788 XLM | 5,099.6675942 XLM |

The network cost was 0.0383846 XLM, paid by the new wallet. This rescue used the exit contract.
[See the transaction](https://stellar.expert/explorer/testnet/tx/ceb962712e85b08786c9bf38c21cacbcef29a316230b4d3ecd14647ee0da188c).

The transaction itself shows this:

- The approval was made for `tea-caddy-wallet.vercel.app`, and it came from our extension.
- The device checked the person first, with a finger, a face or a PIN. It does not say which one.
- The new wallet is the sender, so its own key signed.

**What this does not show:** the sample site was still online. The extension warned about that. In
[the rescue above](#a-person-rescues-a-wallet-from-a-deleted-website) the site was really deleted.

## A passkey rescue after the website is gone

Run on 23 December 2026 with `npm run test:no-screens`. A small website made a wallet with
the real Smart Account Kit. Then the website was switched off, and the script
checked that it did not answer. From the passkey alone, our code found the same
wallet address that the kit had shown.

| What | Result | Network cost | Transaction |
|---|---|---|---|
| The sample wallet is made | worked | 0.0219476 XLM | [44f060b3…](https://stellar.expert/explorer/testnet/tx/44f060b3118edf0b089f63b6b89aa55d5a57b750616819b0d88c3cc70f177524) |
| 100 XLM goes into it | worked | 0.0205723 XLM | [d3dd5783…](https://stellar.expert/explorer/testnet/tx/d3dd57839d053028ea2877d3368c65c9b61fbfcd3616acbb8621fe4e3530a534) |
| The rescue | worked | 0.0431387 XLM | [d02e7b75…](https://stellar.expert/explorer/testnet/tx/d02e7b755ecb109b3d8c40be1c65f795032773435ac0486452d54c8f334350a7) |

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 9,999.9938127 XLM | 10,099.9506740 XLM |

The new wallet got the full 100 XLM and paid the 0.0431387 XLM network cost. This run used the
rescue contract.

### Three attacks, refused

Each was sent to testnet for real, just before the rescue. Each changes one
thing and keeps the rest. The script reads the network's own log, so an attack
that fails for another reason does not count.

| Attack | Why the network refused | Transaction |
|---|---|---|
| Someone else's passkey | The wallet checked the passkey and said no (error 3002) | [0316b40d…](https://stellar.expert/explorer/testnet/tx/0316b40dd2d89d69ce3ddd7469dc94f4aecf9060632dfbf42ace748005ec2452) |
| Amount changed after the approval | Not the call that was approved | [3a5143ba…](https://stellar.expert/explorer/testnet/tx/3a5143bae0cb5b3d5039df5b5464c4b593f5cfb0bc0225ba42302799163870ca) |
| New address changed after the approval | Not the call that was approved | [1211ec9f…](https://stellar.expert/explorer/testnet/tx/1211ec9f399a69e79ceb6af7a45e575f3bcb359cf9badc82da94f5d0e19fbab9) |

After the attacks the old wallet still held 100 XLM.

**What this does not show:** the passkey reader was a virtual one inside
Chromium, the site was `localhost`, and a script did the clicking. The rescue
above was done by a person.

### The saved signature

The approval of this rescue is saved in
[testnet-rescue.json](packages/core/test/samples/testnet-rescue.json), with
public data only. [A test](packages/core/test/sample.test.ts) checks it without
internet, first with Node's own crypto and then with our code.

## The same rescue through the extension

Run on 24 December 2026 with `npm run test:rescue`. This time everything went
through the real screens: our page made a new wallet and sent only its address to
the extension. The extension found the old wallet, tried the rescue, asked for the
passkey and gave the approval back. Then the new wallet signed on our page.

It moved 100 XLM and 25.50 SAMPLE, a token of our own, in
[one transaction](https://stellar.expert/explorer/testnet/tx/9ace30f0835e9dfe3671de7e0eb2a4e66fb74c9185906e9c625b49dccc028420), with the rescue contract.
The script read the balances from Stellar itself, not from the screen.

On the way it caused these problems for real, and each one stopped the rescue
with nothing moved: a site that still answers, no passkey, a passkey of another
wallet, an unknown wallet type, no internet, a token the new wallet did not accept
yet, a token that its maker had locked, a passkey that was cancelled, and a closed tab. Only the warning
for an old wallet that sleeps was made by the script. The real thing is [here](#a-wallet-that-sleeps).

**What this does not show:** the passkey reader was virtual. The test build of the
extension may use `localhost` from the start, because a script cannot answer
Chrome's permission question. [A test](apps/extension/test/manifest.test.ts)
checks that nothing else differs from the real build.

## Wallets made with passkey-kit

Run on 25 December 2026 with `npm run test:kit-wallets`. [The script](demo/kit-wallets.mjs) made three wallets with real
old codes of [passkey-kit](https://github.com/stellar/passkey-kit), each with 100 test XLM. Then it switched the old website
off and went through our real pages and the real extension code. The passkey reader is virtual, and a script did the
clicking. The rescues used the [rescue contract](#contracts).

| Wallet code | Wallet | Made | What happened |
|---|---|---|---|
| `b62f6221…` | `CCSGZRM7FFQ3LXPYM3OV24LFERLKARU37WRQYQD64KK7Y2MB6GFX56AQ` | [acad9200…](https://stellar.expert/explorer/testnet/tx/acad9200164ed6ae681870d2be99554ea12798f0e2b3fe985135f15ac9af7479) | Rescued: [831f3e36…](https://stellar.expert/explorer/testnet/tx/831f3e36bcbd3f807d56dbbc1b4e131ff4b29aea4d0b41ddc488d46e6198a9d2). The old wallet holds 0 XLM |
| `0c0a264d…` | `CA3H3UUTNPQJCGW7ZDYB277HSA5VHGGE6DJJ34MXXDJBGOKTL6KQ2ZW5` | [0d3641b5…](https://stellar.expert/explorer/testnet/tx/0d3641b5d8da3a8197199b6be7c2d2a55f29bfc91eb3c23d5169933b81746350) | Rescued: [884501ed…](https://stellar.expert/explorer/testnet/tx/884501edde58381c6bc87c42d8876c770861c381802016025e88bf86987b67ef). The old wallet holds 0 XLM |
| `b62f6221…` | `CCGAFIPNRPJ7AT37F3GESPDK7KXSDEAZSPFXJEFMRZNRTGYIGLQA6Y6S` | in the same run | A stranger replaced the key: [67c659b7…](https://stellar.expert/explorer/testnet/tx/67c659b77db8e5d7aebbf8642357f1e8fffa1c7115ce2a20dae1973a63ed3dbe). The extension said so and stopped |

**The weakness in the third row is not ours, and it is public.** In four old codes anybody can replace the passkey of a wallet.
The makers of passkey-kit describe it, and how to repair a wallet, in
[their own document](https://github.com/stellar/passkey-kit/blob/main/docs/legacy-wallet-upgrade.md). It counts about 1,700 wallets
with these codes on mainnet on 17 September 2026. We do not know how many of them hold money. We tried it on our own test
wallet only. Whoever still has the right passkey can move everything out before somebody else comes.

[Tests with the real files of ten codes](tests/rescue/src/real/kit.rs) try the right passkey, a wrong one, a changed amount, a
changed new wallet, an approval used twice, a passkey that has run out, a passkey with limits, and a wallet that sleeps.
On testnet we did a whole rescue with two of the ten.

## Real money, after the website was deleted

On 26 December 2026 a person did the whole story on Stellar mainnet, with 5 XLM of our own and no contract of ours. It is the same
wallet as in [the first rescue of real money](#a-person-rescues-real-money): [`CCTHJ54Z6RP5XRTGMUMC2SKS3WRSWQ7GPA7PBYWY2VIGFXDHBSNKTLYJ`](https://stellar.expert/explorer/public/contract/CCTHJ54Z6RP5XRTGMUMC2SKS3WRSWQ7GPA7PBYWY2VIGFXDHBSNKTLYJ).
Its passkey belongs to the name `tea-caddy-own-test.vercel.app`.

| Step | Time (UTC) | Network cost | Transaction |
|---|---|---|---|
| 5 XLM go into the wallet again | 25 Dec, 16:45:48 | 0.0006311 XLM | [090af75b…](https://stellar.expert/explorer/public/tx/090af75bfef7d738beb7fd419406f7930b85f5385b6e7c220f8b1b1d9b60e06e) |
| The website is deleted. Its address answers 404 | 26 Dec, 04:40:00 | | |
| Rescued: 1 XLM | 26 Dec, 04:45:32 | 0.0013249 XLM | [dc02c4d5…](https://stellar.expert/explorer/public/tx/dc02c4d5ff12eee2af8ca4a99a877ce247fc9c1c314afb6a3b1f9639b18913a9) |
| Rescued: the other 4 XLM | 26 Dec, 04:52:22 | 0.0013249 XLM | [dddb5c61…](https://stellar.expert/explorer/public/tx/dddb5c613bf1b5c3de9ec18bbc83c43223a352281bff0758cbcd35bcb3d333d0) |

![The deleted website answers 404](docs/images/real-money-404.png)

![Both parts have arrived](docs/images/real-money-finished.png)

**What went wrong:** between the two moves a connection to Stellar had a problem while our page checked the second approval. The page
said "[object Object]", which helps nobody. Nothing moved, and the person approved the 4 XLM once more. Now the page asks a busy connection
again, says in plain words what happened, and "Try again" works without the passkey. [The script](demo/one-by-one.mjs) checks it.

**What this does not show:** it was our own wallet, one kind of wallet code and one token. We deleted the website ourselves, and we still own
its name. The website and the extension of Outlive ran on the person's own computer, because online real rescues
were still switched off then. We opened them for everybody later on that day, as beta.

## A person rescues real money

On 25 December 2026 a person rescued 5 XLM on Stellar mainnet. It was our own money, in a wallet that we made for this test. No
contract of ours was in between, and we have none on mainnet. The code of the wallet, `c514d35e…`, and its passkey checker are the ones that
Smart Account Kit uses there.

Old wallet: [`CCTHJ54Z6RP5XRTGMUMC2SKS3WRSWQ7GPA7PBYWY2VIGFXDHBSNKTLYJ`](https://stellar.expert/explorer/public/contract/CCTHJ54Z6RP5XRTGMUMC2SKS3WRSWQ7GPA7PBYWY2VIGFXDHBSNKTLYJ).
New wallet, in Varial (formerly Freighter): [`GBFARHKSVH3ADBDDX76R4ISDLBGWASX7I6OX5KSDWGJ2HRI5WO7EOCY5`](https://stellar.expert/explorer/public/account/GBFARHKSVH3ADBDDX76R4ISDLBGWASX7I6OX5KSDWGJ2HRI5WO7EOCY5).

| Step | Time (UTC) | Network cost | Transaction |
|---|---|---|---|
| The wallet is made, on [a small private site of our own](demo/own-money-site) | 08:54:33 | 0.1600875 XLM | [1fb35c69…](https://stellar.expert/explorer/public/tx/1fb35c690ae2221a29957ed680d6f5a253248330a05137fa4e3fab20f3375690) |
| 5 XLM go into it | 08:56:23 | 0.0380909 XLM | [2abf21dd…](https://stellar.expert/explorer/public/tx/2abf21dd48455f2244450bc387193551c7f1620ad0a01bfe7ba5d6e1461f4ad1) |
| Rescued: 1 XLM | 09:15:13 | 0.0013249 XLM | [2034cc9c…](https://stellar.expert/explorer/public/tx/2034cc9c413535846b8f74fa7f36fbe15b53e9ca65a55f5015bf623afb782480) |
| Rescued: the other 4 XLM | 09:16:58 | 0.0013249 XLM | [138b2cbc…](https://stellar.expert/explorer/public/tx/138b2cbcf92f9f111c8a18ab35a0e1db8ab8d225e85b30315b0683c497d4b94a) |

The new wallet also paid for everything. All four steps together cost 0.2008282 XLM. The website and the extension were built on
the person's own computer, because online real rescues were still switched off then.

![The first XLM has arrived](docs/images/real-money-arrived.png)

**What went wrong:** the money was right, but two screens were not. After the 5 XLM went in, the private site said "0 XLM". After the last
move our page showed the old balance of the new wallet, and warned that the balances are not what we expected. Both times a connection to Stellar was a
few seconds behind. Now both pages look again before they say so, and [the script](demo/one-by-one.mjs) runs with such a slow connection.

**What this does not show:** the website of the wallet was still online, so the extension warned about it first. [One day later](#real-money-after-the-website-was-deleted) we
did it again without the website.

## A person moves one token at a time

On 25 December 2026 a person did this by hand on testnet, with our website and the extension that were online then (version
0.3.0). It is the way that we built for real money, without a contract of ours. The passkey was on an Android phone, and the
person told us that it asked for a finger. The new wallet was the real Varial (formerly Freighter).

Old wallet: [`CDIPVB66QQRAX7SBH75IA42XVW27GOHTVMMRFQE6IMKMFHGJBA4GGPHA`](https://stellar.expert/explorer/testnet/contract/CDIPVB66QQRAX7SBH75IA42XVW27GOHTVMMRFQE6IMKMFHGJBA4GGPHA),
made on our sample wallet site.

| What moved | Time (UTC) | Network cost | Transaction |
|---|---|---|---|
| First a small part: 1 XLM | 08:15:44 | 0.0204465 XLM | [22f2385f…](https://stellar.expert/explorer/testnet/tx/22f2385fbd7e9609eb1a19450200ef36dbe4293b620c53ba0a9a907a3d5d7730) |
| Then the rest: 99 XLM | 08:18:34 | 0.0012769 XLM | [d0f9e19f…](https://stellar.expert/explorer/testnet/tx/d0f9e19fb564760ffd9915f22693da06c6167cc85716a42f4ea90f3c4eae9029) |

It worked. But the person did not always know which tab to go to, or why only 1 XLM moved first. So we changed it in version
0.3.1: the right tab opens by itself, the screen says that it goes in two parts, and the page says when we see nothing more.
[The script](demo/one-by-one.mjs) checks this now.

**What this does not show:** it was test money, and the sample wallet site was still online.

## One token at a time, without our contract

Run on 25 December 2026 with `npm run test:one-by-one`, on testnet. This is the way that we built for real money. No
contract of ours is in between: the passkey approves one plain transfer on the token itself, and the new wallet sends it and
pays the cost. [The script](demo/one-by-one.mjs) went through our real pages and the real extension code. The website of the
wallet was switched off before.

Old wallet: [`CA7C6WT574UMO3DQUGOPBXGGOI2LNNLWQELH7LRHLMWH3RSZV44IHLLC`](https://stellar.expert/explorer/testnet/contract/CA7C6WT574UMO3DQUGOPBXGGOI2LNNLWQELH7LRHLMWH3RSZV44IHLLC)

| What moved | Network cost | Transaction |
|---|---|---|
| First a small part: 1 XLM | 0.0209575 XLM | [d3ba1133…](https://stellar.expert/explorer/testnet/tx/d3ba1133358db3c45fadeb62aea68bfe2261a5a9a3e7c70892707012ca82f411) |
| Then the rest: 99 XLM | 0.0013115 XLM | [1ef3ca22…](https://stellar.expert/explorer/testnet/tx/1ef3ca2256ed661c2e7e988d75b950701a2ca625de0d02e422ad79b637be1ee8) |
| 3 test USDC | 0.0013336 XLM | [3b699a47…](https://stellar.expert/explorer/testnet/tx/3b699a47bb93a96724c0081afce57296e6461c23bea1685038099eefd3580109) |

Before the first move the screen said that it costs at most 0.0428279 XLM.

One token could not go at first, because the new wallet did not accept it yet. The other one went without it. The
script also tried three attacks with a real approval: the same approval twice, a new wallet of somebody else, and a bigger
amount. Stellar refused all three in the trial. They were not sent, so there are no links.

**Somebody else can send an approval that they have seen.** The script tried this too, in a second run on the same day: a stranger
sent a copied approval first, in [their own transaction](https://stellar.expert/explorer/testnet/tx/afc3a2cd56dd3da6ff45114b57e1960eef9212c496a25cd287bef50119c61a2e). The money went to the
right new wallet, because the approval names it. Our page and the extension both noticed it.

[Tests with the real files of all thirteen wallet codes](tests/rescue/src/real/direct.rs) try the right passkey, a wrong one, a
changed amount, a changed new wallet, an approval used twice, and one that is too old.

**What this does not show:** the passkey reader was virtual, a script did the clicking, and it was test money.

## A dress rehearsal for real money

Run on 25 December 2026 with `npm run test:real-money`. We send nothing on mainnet to test our screens. So
[the script](tests/real-money/run.mjs) starts a private Stellar network on the computer and gives it the name of mainnet. The
website and the extension were built with real rescues switched on. They cannot see a difference, except that the money is worth nothing.

| What moved | Network cost |
|---|---|
| First a small part: 1 XLM | 0.0209 XLM |
| Then 500 XLM, our limit for one move | 0.0013 XLM |
| Then the last 99 XLM | 0.0013 XLM |

The script also caused these problems, and nothing moved each time:

- One of the two connections lied about the wallet, or only one answered. The rescue stopped.
- Varial (formerly Freighter) was on the wrong network, also right before the signature. Nothing was signed until it was right again.
- We came from the page with test money. The test wallet was forgotten, and none was offered.

**What this does not show:** real money, a real passkey reader, or the real prices of mainnet. A private network has no public links.

## Our own small story, with test money

Run on 25 December 2026 with `npm run test:own-money`, on testnet. It is the story that we wanted to do with 5 XLM of
our own real money. [The script](demo/own-money.mjs) made a wallet on [a small site of our own](demo/own-money-site),
deleted that site, saw the answer 404, and rescued the money one token at a time.

| Step | Transaction |
|---|---|
| The wallet is made | [ee363d57…](https://stellar.expert/explorer/testnet/tx/ee363d57e06e099667f0215acd62d31a14e497a1c97474edd236a639079362d2) |
| 5 XLM go into it | [0180ccb0…](https://stellar.expert/explorer/testnet/tx/0180ccb0c7fb47aaff737a9b874e8372c039e7489a54bc1af33678d9d748228b) |
| Rescued: 1 XLM | [f1f67d24…](https://stellar.expert/explorer/testnet/tx/f1f67d247a198d8b5a8df6bc70c6ab5764817fdbf394e4b27696190a91c57cc1) |
| Rescued: the other 4 XLM | [4b6a1a3a…](https://stellar.expert/explorer/testnet/tx/4b6a1a3a4e611973f841b339cb1c1e5534a1427ab932e1a66d075f449f2cbb48) |

**What this does not show:** the site was on the computer and not on the internet, the passkey reader was virtual, and the money was
test money. One day later we did it [with real money](#real-money-after-the-website-was-deleted).

## A wallet that sleeps

Stellar puts everything to sleep that nobody uses for some months. A dead website causes exactly that.
We cannot wait for months, so [the script](tests/asleep/run.mjs) starts a private Stellar network with the
real Stellar software, where everything falls asleep after about a minute. Run on 23 December 2026 with
`npm run test:asleep`. It made one passkey wallet with each of the three wallet codes that we accept,
waited until all three lay in Stellar's archive, and rescued them with the rescue contract.

| Wallet code | What we said before | Real cost |
|---|---|---|
| `1b5f4534…` | at most 0.0389032 XLM | 0.0342299 XLM |
| `203e2970…` | at most 0.0369026 XLM | 0.0323360 XLM |
| `c514d35e…` | at most 0.0373706 XLM | 0.0327892 XLM |

Each time all 100 XLM arrived. **What this does not show:** the prices of mainnet. There, whoever wakes up
an old wallet also pays for the next months of its code, and that can cost 40 to 90 XLM. We read this from
mainnet with trials that send nothing. The extension says the price before it asks for the passkey.
A private network has no public links, so there is no transaction to open.

## Only a browser, everything online

Run on 23 December 2026 with [`npm run test:online`](demo/online.mjs). A wallet was made on
<https://tea-caddy-wallet.vercel.app>. The extension came from the download button of
<https://outlive-stellar.vercel.app/rescue>. The site still answered, so the extension warned and
asked for its name. Then the passkey opened the wallet, and 100 XLM moved in
[one transaction](https://stellar.expert/explorer/testnet/tx/51788fdf1a7bc21e6fcb5fed865ff173773680b3bf8624dcfd5a37139c9bb8dd).
Afterwards the extension gave back the permission for the site. This rescue used the exit contract.

**What this does not show:** the passkey reader was virtual, and a script allowed the permission
on Chrome’s own extensions page, because no script can press that button.

## The very first deployment

We deployed twice. The first time, the code was new to testnet, so these are the
real first-time costs. That contract is not used.

| What | Network cost | Transaction |
|---|---|---|
| Upload exit code | 2.4720490 XLM | [c9191f59…](https://stellar.expert/explorer/testnet/tx/c9191f59d7ad9ffff8602eb9ea215abf4ad024554f40804ce3ec7dac9868289b) |
| Create exit contract | 0.0052490 XLM | [bf11146b…](https://stellar.expert/explorer/testnet/tx/bf11146b7658f2e0871babd903dc6185319288e1966bab9f3e5b5b31270b3243) |
| One real exit of 100 XLM | 0.0015099 XLM | [5b212cc7…](https://stellar.expert/explorer/testnet/tx/5b212cc7a9b597493055869392ce927f1168319a98a092d496b374b15634b511) |

**Keeping code alive is the expensive part.** Testnet keeps new contract code
for only 7 days. Making it last 170 days cost 57.5 XLM. Mainnet has its own prices. On 25 December 2026
we asked mainnet for them, without sending anything: uploading our rescue contract would cost 9.86 XLM, with 120 days of life for its
code. We do not need it there, because [the way for real money](#one-token-at-a-time-without-our-contract) uses no contract of ours.

## A real finger, 23 December 2026

Three tests, each with its own passkey. They check who the answer is for and that the person was verified. They do
not check the signature itself, and no money moved.

### 1. A real web address, deleted, with a finger on a phone

The sample wallet website was put on `outlive-sample-wallet.vercel.app`. A real
finger on an Android phone made a wallet there, with 100 XLM of test money. Then
the website was deleted, and its address answered 404. The extension asked for
the passkey again, and the same finger signed for the deleted site.

![Result on a deleted web address: PASS](docs/images/real-address-pass.png)

From the passkey name in this picture, our finder gives the address
[`CBSCG6ICLXNUY4HTD7U7QGJWTTOI5XGP7X56RH54OCI2UMYTDDGZVWEP`](https://stellar.expert/explorer/testnet/contract/CBSCG6ICLXNUY4HTD7U7QGJWTTOI5XGP7X56RH54OCI2UMYTDDGZVWEP).
It is the same address that the website showed before it was deleted.
[A test](packages/core/test/passkey.test.ts) repeats this without internet.

The money in that wallet was [rescued later](#a-person-rescues-a-wallet-from-a-deleted-website).

### 2. The first try, on `localhost`, with a finger on a phone

A passkey was made on `localhost` with an Android phone. Then the site was
switched off. The [test extension](tests/dead-site/extension) asked for the passkey, a real
finger touched the phone, and the same passkey signed for the dead site.

![Result of the test: PASS](docs/images/localhost-pass.png)

### 3. On `localhost`, with a Windows Hello PIN on the laptop

The same test passed on the laptop with a passkey made there and a Windows
Hello PIN. It was a different passkey from the phone one.

![Result with a Windows Hello PIN: PASS](docs/images/laptop-pin-pass.png)
