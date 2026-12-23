# Evidence

Every contract and transaction here is ours. All of it is on Stellar **testnet**.
Each transaction was checked on Horizon, a second source next to the connection
that sent it. The same facts for programs: [deployments/testnet.json](deployments/testnet.json).

## Contracts

| Contract | Address | File size | Code fingerprint |
|---|---|---|---|
| Exit | [`CA5Y3GA6UWNXB4VQOI3V4VIEIKJ52GC4NVUPE4NSDQD37POJC4EKBGFA`](https://stellar.expert/explorer/testnet/contract/CA5Y3GA6UWNXB4VQOI3V4VIEIKJ52GC4NVUPE4NSDQD37POJC4EKBGFA) | 6,462 bytes | `2b4809a9d1f68e89…` |
| Guides | [`CDVVPRHTCWK6PGW34CN4BNX64ZTR626DAJVJEBNRRU4NQSC4CEYPD5UQ`](https://stellar.expert/explorer/testnet/contract/CDVVPRHTCWK6PGW34CN4BNX64ZTR626DAJVJEBNRRU4NQSC4CEYPD5UQ) | 4,472 bytes | `c5fe93a7d80f1a1d…` |

The deploy script downloads both contracts again and checks that they are byte
for byte the files we built. GitHub also builds them from a fresh clone on
Linux. [Its files](https://github.com/Prashant-Mishra-12569/outlive/actions/runs/51254557911)
have the same fingerprints as the ones on testnet. Both are paid for until about ledger
9,326,129, 169 days after 23 December 2026.

## Transactions

| What | Network cost | Transaction |
|---|---|---|
| Create exit contract | 0.0052490 XLM | [f50276ce…](https://stellar.expert/explorer/testnet/tx/f50276ce0c456e91df601b6c586188f87de99c97023434b0a20af6c9ba15392d) |
| Keep exit address alive | 0.1114730 XLM | [a9606320…](https://stellar.expert/explorer/testnet/tx/a9606320f37250531da5e13d95c34003ef897b6d51d8638bc95d8c07474ec58a) |
| Keep exit code alive | 57.5114663 XLM | [88a6890b…](https://stellar.expert/explorer/testnet/tx/88a6890b5f784daa0124e21a6efa788605aa64a5d2568e94f6f1b75c9b7dd090) |
| Create guides contract | 0.0052500 XLM | [afa036c3…](https://stellar.expert/explorer/testnet/tx/afa036c34c062ac2c8562c3181e019c636bbeb69b1a722f00cb2aab3b22f7e7b) |
| Keep guides address alive | 0.1114730 XLM | [be82b346…](https://stellar.expert/explorer/testnet/tx/be82b346c79576b475a8286a69e91cbb44e5ea931702f02de377721656571683) |
| Keep guides code alive | 0.0006239 XLM | [9565a2e6…](https://stellar.expert/explorer/testnet/tx/9565a2e6b3d732984e69a45be61f56b372d3cfd36961854aa0897fc5203cab5b) |
| Publish the Phoenix guide | 1.0582846 XLM | [cc431f23…](https://stellar.expert/explorer/testnet/tx/cc431f23e69eaee6cc902a2d0437f110a43b4f1a2eb0ccb944fb5b8f8c7d2d9d) |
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

**What this does not show:** the test wallet of our page signed, not Freighter.

## One command shows it all

`npm run demo` does the whole story with the real extension, our real page and a small
wallet website. This is one run on 23 December 2026. Yours gives new wallets and new links.

| Step | Transaction |
|---|---|
| Made a wallet with a passkey | [961f4fdb…](https://stellar.expert/explorer/testnet/tx/961f4fdbe0a9033138520d5a75873a63dff70470018ac674e9bf7d82b8946357) |
| Put 100 XLM in it | [0e94f872…](https://stellar.expert/explorer/testnet/tx/0e94f8725f070c3a796af54fb52a34c4654fac668f86f7c60b61b2e6bd51273c) |
| Turned its website off, then rescued it with Outlive | [5abe19f2…](https://stellar.expert/explorer/testnet/tx/5abe19f2dd77d970f474c281f22fcc1e7e2e301140215ce9b5e80ac802160187) |

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 10000.0000000 XLM | 10099.9721428 XLM |

The network cost was 0.0278572 XLM, paid by the new wallet.

### Three attacks in the same run, all refused

They were sent to Stellar just before the money moved, while the old wallet was still full.

| Attack | Transaction |
|---|---|
| Someone else's passkey | [f715dda2…](https://stellar.expert/explorer/testnet/tx/f715dda2340350eaacd3d5207d3feb14976179df5043c99689d945a4c892b1ae) |
| Amount changed after the approval | [4c7d02a9…](https://stellar.expert/explorer/testnet/tx/4c7d02a926064c0ce570501daa82fa657e39fa5a31876819fa61cd6ab0e5cc66) |
| New address changed after the approval | [ba01b1dd…](https://stellar.expert/explorer/testnet/tx/ba01b1ddac203b9a8316774e7b7b6dc6b8962d53dda91edde0e5bf0cd9683c8d) |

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
reader, on 23 December 2026, at the size of a phone and of a computer. Each time it checked these things:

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

The network cost was 0.0256877 XLM, paid by the new wallet.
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
be copied from the screen that asks for them. They are now hidden until they are
typed. [The script](demo/rescue.mjs) checks that.

## A passkey rescue after the website is gone

Run on 23 December 2026 with `npm run gate-2`. A small website made a wallet with
the real Smart Account Kit. Then the website was switched off, and the script
checked that it did not answer. From the passkey alone, our code found the same
wallet address that the kit had shown.

| What | Result | Network cost | Transaction |
|---|---|---|---|
| The sample wallet is made | worked | 0.0132763 XLM | [21c2cca4…](https://stellar.expert/explorer/testnet/tx/21c2cca46614963b89bd6ebc7c8eeeff021d9d63257def7619a53f898d93877c) |
| 100 XLM goes into it | worked | 0.0119389 XLM | [5562c9ed…](https://stellar.expert/explorer/testnet/tx/5562c9ed5954318bb68d5478704cabf24128d09e225f179ecfe249e0f98db40c) |
| The rescue | worked | 0.0253041 XLM | [dd8f3004…](https://stellar.expert/explorer/testnet/tx/dd8f300427584b0ed7bcb5fecb946b85057f9f2ce4e594e86d60c9c9e0d76089) |

| | Before | After |
|---|---|---|
| Old wallet | 100.0000000 XLM | 0.0000000 XLM |
| New wallet | 9,999.9936453 XLM | 10,099.9683412 XLM |

The new wallet got the full 100 XLM and paid the 0.0253041 XLM network cost.

### Three attacks, refused

Each was sent to testnet for real, just before the rescue. Each changes one
thing and keeps the rest. The script reads the network's own log, so an attack
that fails for another reason does not count.

| Attack | Why the network refused | Transaction |
|---|---|---|
| Someone else's passkey | The wallet checked the passkey and said no (error 3002) | [47d4f756…](https://stellar.expert/explorer/testnet/tx/47d4f75645bf48eb57d8dc26978d63e05aff6a19379a4e8576d874736da0b1a0) |
| Amount changed after the approval | Not the call that was approved | [12f3695c…](https://stellar.expert/explorer/testnet/tx/12f3695cf8f0e2ff525cfcde668474ced401a443dccdcc1c3662e632b2f602eb) |
| New address changed after the approval | Not the call that was approved | [688fb402…](https://stellar.expert/explorer/testnet/tx/688fb4023561598c86d64f114b5db57e1c3f52fad25a91ec4490b9e47e30b96a) |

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

Run on 23 December 2026 with `npm run test:rescue`. This time everything went
through the real screens: our page made a new wallet and sent only its address to
the extension. The extension found the old wallet, tried the exit, asked for the
passkey and gave the approval back. Then the new wallet signed on our page.

It moved 100 XLM and 25.50 SAMPLE, a token of our own, in
[one transaction](https://stellar.expert/explorer/testnet/tx/39b05d8b8da1927707fed8f7de6501003bf01827c9441fc8bd8a51ba8175401d).
The script read the balances from Stellar itself, not from the screen.

On the way it caused these problems for real, and each one stopped the rescue
with nothing moved: a site that still answers, no passkey, a passkey of another
wallet, an unknown wallet type, no internet, a token the new wallet did not accept
yet, a passkey that was cancelled, and a closed tab.

**What this does not show:** the passkey reader was virtual. The test build of the
extension may use `localhost` from the start, because a script cannot answer
Chrome's permission question. [A test](apps/extension/test/manifest.test.ts)
checks that nothing else differs from the real build.

## Only a browser, everything online

Run on 23 December 2026 with [`npm run test:online`](demo/online.mjs). A wallet was made on
<https://tea-caddy-wallet.vercel.app>. The extension came from the download button of
<https://outlive-stellar.vercel.app/rescue>. The site still answered, so the extension warned and
asked for its name. Then the passkey opened the wallet, and 100 XLM moved in
[one transaction](https://stellar.expert/explorer/testnet/tx/51788fdf1a7bc21e6fcb5fed865ff173773680b3bf8624dcfd5a37139c9bb8dd).
Afterwards the extension gave back the permission for the site.

**What this does not show:** the passkey reader was virtual, and a script allowed the permission
on Chrome’s own extensions page, because no script can press that button.

## The very first deployment

We deployed twice. The first time, the code was new to testnet, so these are the
real first-time costs. Its contracts are not used.

| What | Network cost | Transaction |
|---|---|---|
| Upload exit code | 2.4720490 XLM | [c9191f59…](https://stellar.expert/explorer/testnet/tx/c9191f59d7ad9ffff8602eb9ea215abf4ad024554f40804ce3ec7dac9868289b) |
| Create exit contract | 0.0052490 XLM | [bf11146b…](https://stellar.expert/explorer/testnet/tx/bf11146b7658f2e0871babd903dc6185319288e1966bab9f3e5b5b31270b3243) |
| Upload guides code | 1.7575476 XLM | [4397b436…](https://stellar.expert/explorer/testnet/tx/4397b436624ed1925f8bb130612c4b41c18f6ef87950e0fb60fe67cad81a0800) |
| Create guides contract | 0.0052500 XLM | [f5dbcf43…](https://stellar.expert/explorer/testnet/tx/f5dbcf433d485a4b26864ecf10a9a9ce6f468f484908c38ebddce69ef26f3e26) |
| Publish the Phoenix guide | 42.0560468 XLM | [853fe6c1…](https://stellar.expert/explorer/testnet/tx/853fe6c11fe11f15d0fb5af97a60946723882e248bfad027558349531d462c0b) |
| One real exit of 100 XLM | 0.0015099 XLM | [5b212cc7…](https://stellar.expert/explorer/testnet/tx/5b212cc7a9b597493055869392ce927f1168319a98a092d496b374b15634b511) |

**Keeping code alive is the expensive part.** Testnet keeps new contract code
for only 7 days. Making it last 170 days cost 57.5 XLM for Exit. For Guides,
the first guide paid for that, which is why it cost 42.1 XLM. The next one
cost 1.06 XLM. Mainnet has its own prices. We have not measured them.

## The guide

[guides/phoenix-xlm-usdc.json](guides/phoenix-xlm-usdc.json) describes how to
leave Phoenix's XLM and USDC pool. Before publishing, the script read the pool's
code from mainnet and checked that its fingerprint is still the one in the guide.
Then it read the guide back from testnet: all 694 bytes were the same.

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
switched off. The test extension in `gate-1/` asked for the passkey, a real
finger touched the phone, and the same passkey signed for the dead site.

![Result of the test: PASS](docs/images/gate-1-pass.png)

### 3. On `localhost`, with a Windows Hello PIN on the laptop

The same test passed on the laptop with a passkey made there and a Windows
Hello PIN. It was a different passkey from the phone one.

![Result with a Windows Hello PIN: PASS](docs/images/laptop-pin-pass.png)
