extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Bytes, Env,
};

const UNIT: i128 = 10_000_000; // 1 USDC = 10^7 stroops

struct Setup<'a> {
    env: Env,
    client: RemesaEscrowClient<'a>,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
    sender: Address,
    agent: Address,
    code: Bytes,
}

fn setup() -> Setup<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    // Like Circle's USDC issuer, the test issuer can revoke authorization.
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    let token = TokenClient::new(&env, &sac.address());
    let token_admin = StellarAssetClient::new(&env, &sac.address());

    let contract_id = env.register(RemesaEscrow, (sac.address(),));
    let client = RemesaEscrowClient::new(&env, &contract_id);

    let sender = Address::generate(&env);
    let agent = Address::generate(&env);
    token_admin.mint(&sender, &(100 * UNIT));
    let code = Bytes::from_slice(&env, b"ALTO-4821");

    Setup { env, client, token, token_admin, sender, agent, code }
}

fn hash(env: &Env, code: &Bytes) -> BytesN<32> {
    env.crypto().sha256(code).to_bytes()
}

fn create(s: &Setup, amount: i128, deadline: u64) -> u64 {
    s.client
        .create_order(&s.sender, &s.agent, &amount, &hash(&s.env, &s.code), &deadline)
}

#[test]
fn full_claim_with_correct_code() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);
    assert_eq!(s.token.balance(&s.sender), 10 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 90 * UNIT);

    let order = s.client.claim(&id, &s.code, &(90 * UNIT));
    assert_eq!(order.status, Status::Claimed);
    assert_eq!(s.token.balance(&s.agent), 90 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn wrong_code_is_rejected_and_funds_stay_locked() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);
    let bad = Bytes::from_slice(&s.env, b"ALTO-0000");
    assert_eq!(
        s.client.try_claim(&id, &bad, &(90 * UNIT)),
        Err(Ok(Error::WrongCode))
    );
    assert_eq!(s.client.get_order(&id).status, Status::Locked);
    assert_eq!(s.token.balance(&s.client.address), 90 * UNIT);
}

#[test]
fn partial_claim_then_refund_of_the_rest_after_deadline() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);

    // The agent only had cash for 60.
    let order = s.client.claim(&id, &s.code, &(60 * UNIT));
    assert_eq!(order.status, Status::PartiallyClaimed);

    // Refund is not possible before the deadline.
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::DeadlineNotReached)));

    s.env.ledger().set_timestamp(2_001);
    // The agent can no longer claim after the deadline.
    assert_eq!(
        s.client.try_claim(&id, &s.code, &(30 * UNIT)),
        Err(Ok(Error::DeadlinePassed))
    );
    let order = s.client.refund(&id);
    assert_eq!(order.status, Status::Refunded);
    assert_eq!(order.refunded, 30 * UNIT);
    assert_eq!(s.token.balance(&s.agent), 60 * UNIT);
    assert_eq!(s.token.balance(&s.sender), 40 * UNIT);

    // Conservation: locked = claimed + refunded, and nothing is left in the contract.
    assert_eq!(order.amount, order.claimed + order.refunded);
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn second_refund_is_rejected() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);
    s.env.ledger().set_timestamp(2_001);
    s.client.refund(&id);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.token.balance(&s.sender), 100 * UNIT);
}

#[test]
fn claim_over_remaining_is_rejected() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);
    s.client.claim(&id, &s.code, &(50 * UNIT));
    assert_eq!(
        s.client.try_claim(&id, &s.code, &(41 * UNIT)),
        Err(Ok(Error::ExceedsRemaining))
    );
}

#[test]
fn agent_that_cannot_receive_fails_and_order_stays_locked() {
    let s = setup();
    let id = create(&s, 90 * UNIT, 2_000);

    // The agent's balance for the asset is not authorized (like a missing or frozen
    // trustline). The claim reverts as a whole; nothing moves.
    s.token_admin.set_authorized(&s.agent, &false);
    assert!(s.client.try_claim(&id, &s.code, &(90 * UNIT)).is_err());
    assert_eq!(s.client.get_order(&id).status, Status::Locked);
    assert_eq!(s.token.balance(&s.client.address), 90 * UNIT);

    // Once the agent can receive again, the same claim goes through.
    s.token_admin.set_authorized(&s.agent, &true);
    assert_eq!(s.client.claim(&id, &s.code, &(90 * UNIT)).status, Status::Claimed);
}

#[test]
fn sender_without_funds_cannot_create() {
    let s = setup();
    assert!(s
        .client
        .try_create_order(&s.sender, &s.agent, &(500 * UNIT), &hash(&s.env, &s.code), &2_000)
        .is_err());
    assert_eq!(s.client.order_count(), 0);
}

#[test]
fn invalid_inputs_are_rejected() {
    let s = setup();
    let h = hash(&s.env, &s.code);
    assert_eq!(
        s.client.try_create_order(&s.sender, &s.agent, &0, &h, &2_000),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        s.client.try_create_order(&s.sender, &s.agent, &UNIT, &h, &500),
        Err(Ok(Error::InvalidDeadline))
    );
    assert_eq!(s.client.try_get_order(&7), Err(Ok(Error::OrderNotFound)));
}
