extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Env,
};

const UNIT: i128 = 10_000_000; // 1 USDC = 10^7 stroops
const RENT: i128 = 550 * UNIT;
const DEPOSIT: i128 = 1_650 * UNIT; // 3 months
const END: u64 = 10_000;
const REVIEW: u64 = 1_000;
const DISPUTE: u64 = 2_000;

struct Setup<'a> {
    env: Env,
    client: CaucaoEscrowClient<'a>,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
    landlord: Address,
    tenant: Address,
}

fn setup() -> Setup<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    let token = TokenClient::new(&env, &sac.address());
    let token_admin = StellarAssetClient::new(&env, &sac.address());

    let contract_id = env.register(CaucaoEscrow, (sac.address(),));
    let client = CaucaoEscrowClient::new(&env, &contract_id);

    let landlord = Address::generate(&env);
    let tenant = Address::generate(&env);
    token_admin.mint(&tenant, &(2_000 * UNIT));
    Setup { env, client, token, token_admin, landlord, tenant }
}

fn ev(s: &Setup, b: u8) -> BytesN<32> {
    BytesN::from_array(&s.env, &[b; 32])
}

fn active_lease(s: &Setup) -> u64 {
    let id = s.client.create_lease(
        &s.landlord, &s.tenant, &ev(s, 9), &RENT, &DEPOSIT, &END, &REVIEW, &DISPUTE,
    );
    s.client.deposit(&id);
    id
}

#[test]
fn deposit_above_three_rents_is_rejected() {
    let s = setup();
    assert_eq!(
        s.client.try_create_lease(
            &s.landlord, &s.tenant, &ev(&s, 9), &RENT, &(DEPOSIT + 1), &END, &REVIEW, &DISPUTE,
        ),
        Err(Ok(Error::DepositAboveLegalCap))
    );
}

#[test]
fn tenant_without_funds_cannot_deposit() {
    let s = setup();
    let poor = Address::generate(&s.env);
    let id = s.client.create_lease(
        &s.landlord, &poor, &ev(&s, 9), &RENT, &DEPOSIT, &END, &REVIEW, &DISPUTE,
    );
    assert!(s.client.try_deposit(&id).is_err());
    assert_eq!(s.client.get_lease(&id).status, Status::AwaitingDeposit);
}

#[test]
fn no_deductions_everything_returns_to_tenant() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + 1);
    // Before the window ends only the landlord can close early; with mock auths this
    // models the landlord calling it.
    let lease = s.client.close_review(&id);
    assert_eq!(lease.status, Status::Settled);
    assert_eq!(s.client.withdraw(&id, &s.tenant), DEPOSIT);
    assert_eq!(s.token.balance(&s.tenant), 2_000 * UNIT);
}

#[test]
fn undisputed_part_is_released_and_only_the_dispute_is_held() {
    let s = setup();
    let id = active_lease(&s);
    assert_eq!(
        s.client.try_propose_deduction(&id, &(100 * UNIT), &ev(&s, 1)),
        Err(Ok(Error::LeaseNotEnded))
    );
    s.env.ledger().set_timestamp(END + 10);
    let wall = s.client.propose_deduction(&id, &(300 * UNIT), &ev(&s, 1));
    let iptu = s.client.propose_deduction(&id, &(200 * UNIT), &ev(&s, 2));
    s.client.respond(&id, &wall, &true);
    s.client.respond(&id, &iptu, &false); // charged twice: disputed

    s.env.ledger().set_timestamp(END + REVIEW + 1);
    let lease = s.client.close_review(&id);
    assert_eq!(lease.status, Status::Disputed);
    assert_eq!(lease.landlord_due, 300 * UNIT);
    assert_eq!(lease.tenant_due, 1_150 * UNIT);

    // Both withdraw their undisputed parts right away; 200 stays held.
    assert_eq!(s.client.withdraw(&id, &s.tenant), 1_150 * UNIT);
    assert_eq!(s.client.withdraw(&id, &s.landlord), 300 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 200 * UNIT);

    // The landlord offers to settle for 80; the tenant accepts.
    s.client.offer_settlement(&id, &iptu, &(80 * UNIT));
    let lease = s.client.accept_settlement(&id, &iptu);
    assert_eq!(lease.status, Status::Settled);
    assert_eq!(s.client.withdraw(&id, &s.tenant), 120 * UNIT);
    assert_eq!(s.client.withdraw(&id, &s.landlord), 80 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 0);
    assert_eq!(s.client.try_withdraw(&id, &s.tenant), Err(Ok(Error::NothingToClaim)));
}

#[test]
fn unanswered_proposal_counts_as_accepted_when_the_window_closes() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + 10);
    s.client.propose_deduction(&id, &(250 * UNIT), &ev(&s, 1));
    s.env.ledger().set_timestamp(END + REVIEW + 1);
    assert_eq!(
        s.client.try_respond(&id, &0, &false),
        Err(Ok(Error::ReviewClosed))
    );
    let lease = s.client.close_review(&id);
    assert_eq!(lease.status, Status::Settled);
    assert_eq!(lease.landlord_due, 250 * UNIT);
    assert_eq!(lease.tenant_due, 1_400 * UNIT);
}

#[test]
fn unresolved_dispute_returns_to_tenant_after_dispute_window() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + 10);
    s.client.propose_deduction(&id, &(500 * UNIT), &ev(&s, 1));
    s.client.respond(&id, &0, &false);
    s.env.ledger().set_timestamp(END + REVIEW + 1);
    s.client.close_review(&id);
    assert_eq!(s.client.try_expire_disputes(&id), Err(Ok(Error::DisputeWindowOpen)));

    s.env.ledger().set_timestamp(END + REVIEW + DISPUTE + 1);
    let lease = s.client.expire_disputes(&id);
    assert_eq!(lease.status, Status::Settled);
    assert_eq!(lease.tenant_due, DEPOSIT);
    assert_eq!(lease.landlord_due, 0);
}

#[test]
fn landlord_can_drop_a_disputed_claim() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + 10);
    s.client.propose_deduction(&id, &(500 * UNIT), &ev(&s, 1));
    s.client.respond(&id, &0, &false);
    s.env.ledger().set_timestamp(END + REVIEW + 1);
    s.client.close_review(&id);
    let lease = s.client.offer_settlement(&id, &0, &0);
    assert_eq!(lease.status, Status::Settled);
    assert_eq!(lease.tenant_due, DEPOSIT);
}

#[test]
fn deductions_cannot_exceed_the_deposit() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + 10);
    s.client.propose_deduction(&id, &(1_000 * UNIT), &ev(&s, 1));
    assert_eq!(
        s.client.try_propose_deduction(&id, &(651 * UNIT), &ev(&s, 2)),
        Err(Ok(Error::ExceedsDeposit))
    );
}

#[test]
fn tenant_who_cannot_receive_keeps_her_balance_pending() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + REVIEW + 1);
    s.client.close_review(&id);

    s.token_admin.set_authorized(&s.tenant, &false);
    assert!(s.client.try_withdraw(&id, &s.tenant).is_err());
    let lease = s.client.get_lease(&id);
    assert_eq!(lease.tenant_due - lease.tenant_claimed, DEPOSIT);

    s.token_admin.set_authorized(&s.tenant, &true);
    assert_eq!(s.client.withdraw(&id, &s.tenant), DEPOSIT);
}

#[test]
fn strangers_cannot_withdraw() {
    let s = setup();
    let id = active_lease(&s);
    s.env.ledger().set_timestamp(END + REVIEW + 1);
    s.client.close_review(&id);
    let stranger = Address::generate(&s.env);
    assert_eq!(s.client.try_withdraw(&id, &stranger), Err(Ok(Error::NotAParty)));
}
