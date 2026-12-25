//! The way for real money: no contract of ours. The passkey approves one plain `transfer` on the token
//! itself, and the new wallet sends it. Every wallet code that Outlive accepts is tried with real signatures.
use super::*;

/// All thirteen: three of Smart Account Kit, ten of passkey-kit.
fn worlds_on(network: &str) -> List<World> {
    let smart = WALLETS.map(|code| world_on(network, code, only_the_passkey));
    let kits = kit::KITS.map(|k| kit::kit_world_on(network, k, kit::FREE));
    smart.into_iter().chain(kits).collect()
}

#[derive(Clone)]
struct Transfer {
    token: Address,
    to: Address,
    amount: i128,
}

impl World {
    fn one(&self) -> Transfer {
        Transfer {
            token: self.xlm.clone(),
            to: self.new.address.clone(),
            amount: 100,
        }
    }
    fn calls(&self, t: &Transfer) -> SorobanAuthorizedInvocation {
        let e = &self.e;
        let args = std::vec![
            sc(e, self.old.clone()),
            sc(e, t.to.clone()),
            sc(e, t.amount)
        ];
        node(&t.token, "transfer", args, std::vec![])
    }
    fn approves_transfer(
        &self,
        t: &Transfer,
        finger: &Passkey,
        nonce: i64,
    ) -> SorobanAuthorizationEntry {
        let (e, inv) = (&self.e, self.calls(t));
        if self.code.starts_with("passkey-kit") {
            return self.kit_approves(inv, finger, nonce);
        }
        let until = e.ledger().sequence() + 60;
        // One call, so one rule number.
        let ids = soroban_sdk::vec![e, 0u32];
        let message = self.message(&payload(e, nonce, until, &inv), &ids);
        let mut signers = Map::new(e);
        signers.set(
            self.owner.signer(e, &self.checker),
            finger.answer(e, &message),
        );
        let auth = AuthPayload {
            signers,
            context_rule_ids: ids,
        };
        entry(&self.old, nonce, until, sc(e, auth), inv)
    }
    /// Anybody may send it. The token asks only the old wallet.
    fn send_transfer(&self, t: &Transfer, approval: &SorobanAuthorizationEntry) -> bool {
        let given = std::vec![approval.clone()];
        if self.e.host().set_authorization_entries(given).is_err() {
            return false;
        }
        TokenClient::new(&self.e, &t.token)
            .try_transfer(&self.old, &t.to, &t.amount)
            .is_ok()
    }
}

#[test]
fn a_plain_transfer_moves_one_token_out_of_every_wallet_code() {
    let all = worlds_on(MAINNET);
    assert_eq!(all.len(), 13);
    for w in all {
        let t = w.one();
        assert!(w.send_transfer(&t, &w.approves_transfer(&t, &w.owner, 1)));
        assert_eq!(w.has(&w.xlm, &w.new.address), START + 100, "{}", w.code);
        // The other token did not move. It needs an approval of its own.
        assert_eq!(w.has(&w.usdc, &w.old), 50);
        let usdc = Transfer {
            token: w.usdc.clone(),
            amount: 50,
            ..t
        };
        assert!(w.send_transfer(&usdc, &w.approves_transfer(&usdc, &w.owner, 2)));
        w.all_arrived();
    }
}

#[test]
fn a_plain_transfer_needs_the_right_passkey() {
    for w in worlds_on(MAINNET) {
        let t = w.one();
        assert!(!w.send_transfer(&t, &w.approves_transfer(&t, &passkey(8), 1)));
        w.nothing_moved("another passkey");
    }
}

/// To be sure that only the signature says no, every changed version also runs with an honest one.
#[test]
fn a_changed_plain_transfer_moves_nothing() {
    for change in ["amount", "address", "token"] {
        for w in worlds_on(MAINNET) {
            let signed = w.one();
            let mut sent = signed.clone();
            match change {
                "amount" => sent.amount = 99,
                "address" => sent.to = account(&w.e, 66).address,
                _ => {
                    sent.token = w.usdc.clone();
                    w.e.mock_all_auths();
                    StellarAssetClient::new(&w.e, &w.usdc).mint(&w.old, &100);
                    TokenClient::new(&w.e, &w.usdc).transfer(&w.old, &w.issuer.address, &100);
                    StellarAssetClient::new(&w.e, &w.usdc).mint(&w.old, &50);
                    w.e.set_auths(&[]);
                }
            }
            let approval = w.approves_transfer(&signed, &w.owner, 1);
            assert!(!w.send_transfer(&sent, &approval), "{change}");
            let mut forged = approval;
            forged.root_invocation = w.calls(&sent);
            assert!(!w.send_transfer(&sent, &forged), "{change}, forged");
            assert_eq!(w.has(&w.xlm, &w.old), 100, "{change}");
            let honest = w.approves_transfer(&sent, &w.owner, 1);
            assert!(w.send_transfer(&sent, &honest), "{change}, honest");
        }
    }
}

#[test]
fn a_plain_transfer_works_once() {
    for w in worlds_on(MAINNET) {
        let mut t = w.one();
        t.amount = 40;
        let approval = w.approves_transfer(&t, &w.owner, 1);
        assert!(w.send_transfer(&t, &approval));
        assert!(!w.send_transfer(&t, &approval), "{}", w.code);
        assert_eq!(w.has(&w.xlm, &w.old), 60);
    }
}

#[test]
fn a_plain_transfer_runs_out_after_sixty_ledgers() {
    for (later, works) in [(60, true), (61, false)] {
        for w in worlds_on(MAINNET) {
            let t = w.one();
            let approval = w.approves_transfer(&t, &w.owner, 1);
            w.e.ledger().with_mut(|l| l.sequence_number += later);
            assert_eq!(w.send_transfer(&t, &approval), works, "{}", w.code);
        }
    }
}

#[test]
fn a_plain_transfer_for_one_network_is_nothing_on_the_other() {
    for (here, there) in [(TESTNET, MAINNET), (MAINNET, TESTNET)] {
        for w in worlds_on(here) {
            let t = w.one();
            let approval = w.approves_transfer(&t, &w.owner, 1);
            w.e.ledger().set_network_id(Sha256::digest(there).into());
            assert!(!w.send_transfer(&t, &approval), "{}", w.code);
            w.nothing_moved("an approval of the other network");
        }
    }
}

#[test]
fn a_plain_transfer_out_of_a_wallet_that_slept_for_a_year_works() {
    for w in worlds_on(MAINNET) {
        w.e.ledger().with_mut(|l| l.sequence_number += 365 * 17_280);
        let t = w.one();
        assert!(w.send_transfer(&t, &w.approves_transfer(&t, &w.owner, 1)));
        assert_eq!(w.has(&w.xlm, &w.new.address), START + 100, "{}", w.code);
    }
}

/// The approval of a plain transfer is worth nothing inside our contract, and the other way round.
#[test]
fn the_two_ways_do_not_mix() {
    for code in WALLETS {
        let w = world(code);
        let mut ask = w.ask();
        ask.moves.truncate(1);
        let plain = w.approves_transfer(&w.one(), &w.owner, 1);
        assert!(!w.send(&ask, &[plain, w.new_approves(&ask)]));
        let whole = w.old_approves(&ask);
        assert!(!w.send_transfer(&w.one(), &whole));
        w.nothing_moved("the other way");
    }
}
