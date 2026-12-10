extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Env,
};

const UNIT: i128 = 10_000_000; // 1 token = 10^7 base units
const FACE: i128 = 10_000 * UNIT;
const PRICE: i128 = 9_600 * UNIT; // 4% discount
const RESERVE_BPS: u32 = 1_000; // 10% of the funding is held as recourse reserve
const RESERVE: i128 = 960 * UNIT;
const FUNDING_DEADLINE: u64 = 2_000;
const DUE: u64 = 10_000;

struct Setup<'a> {
    env: Env,
    client: DuplicataServicingClient<'a>,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
    cedente: Address,
    sacado: Address,
    inv1: Address,
    inv2: Address,
    inv3: Address,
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

    let contract_id = env.register(DuplicataServicing, (sac.address(),));
    let client = DuplicataServicingClient::new(&env, &contract_id);

    let cedente = Address::generate(&env);
    let sacado = Address::generate(&env);
    let inv1 = Address::generate(&env);
    let inv2 = Address::generate(&env);
    let inv3 = Address::generate(&env);
    for a in [&cedente, &sacado, &inv1, &inv2, &inv3] {
        token_admin.mint(a, &(20_000 * UNIT));
    }
    Setup { env, client, token, token_admin, cedente, sacado, inv1, inv2, inv3 }
}

fn create(s: &Setup) -> u64 {
    let reg = BytesN::from_array(&s.env, &[7u8; 32]);
    s.client.create(
        &s.cedente,
        &s.sacado,
        &reg,
        &FACE,
        &PRICE,
        &RESERVE_BPS,
        &FUNDING_DEADLINE,
        &DUE,
    )
}

/// 3 investors: 5000 / 3000 / 2000 of face value.
fn fund(s: &Setup, id: u64) {
    s.client.invest(&id, &s.inv1, &(5_000 * UNIT));
    s.client.invest(&id, &s.inv2, &(3_000 * UNIT));
    s.client.invest(&id, &s.inv3, &(2_000 * UNIT));
}

#[test]
fn happy_path_full_payment() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    let r = s.client.get(&id);
    assert_eq!(r.status, Status::Active);
    assert_eq!(r.raised, PRICE);
    assert_eq!(r.reserve, RESERVE);

    // The seller receives the funding minus the recourse reserve.
    assert_eq!(s.client.withdraw_funding(&id), PRICE - RESERVE);
    assert_eq!(s.token.balance(&s.cedente), 20_000 * UNIT + PRICE - RESERVE);
    // The reserve cannot be released while the duplicata is unpaid.
    assert_eq!(s.client.try_release_reserve(&id), Err(Ok(Error::WrongStatus)));

    s.client.pay(&id, &s.sacado, &FACE);
    assert_eq!(s.client.get(&id).status, Status::Paid);
    assert_eq!(s.client.release_reserve(&id), RESERVE);
    assert_eq!(s.client.try_release_reserve(&id), Err(Ok(Error::NoReserve)));

    assert_eq!(s.client.claim(&id, &s.inv1), 5_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv2), 3_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv3), 2_000 * UNIT);
    // inv1 paid 4800 and got 5000 back.
    assert_eq!(s.token.balance(&s.inv1), 20_000 * UNIT + 200 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 0);
    assert_eq!(s.client.try_claim(&id, &s.inv1), Err(Ok(Error::NothingToClaim)));
}

#[test]
fn partial_payment_is_shared_pro_rata_then_completed() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);

    s.client.pay(&id, &s.sacado, &(4_000 * UNIT));
    assert_eq!(s.client.get(&id).status, Status::PartiallyPaid);
    assert_eq!(s.client.claimable(&id, &s.inv1), 2_000 * UNIT);
    assert_eq!(s.client.claimable(&id, &s.inv2), 1_200 * UNIT);
    assert_eq!(s.client.claimable(&id, &s.inv3), 800 * UNIT);
    s.client.claim(&id, &s.inv1);

    s.client.pay(&id, &s.sacado, &(6_000 * UNIT));
    assert_eq!(s.client.get(&id).status, Status::Paid);
    assert_eq!(s.client.claim(&id, &s.inv1), 3_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv2), 3_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv3), 2_000 * UNIT);
    // Only the unwithdrawn funding remains in the contract.
    assert_eq!(s.token.balance(&s.client.address), PRICE);
}

#[test]
fn overpayment_is_rejected() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.client.pay(&id, &s.sacado, &(9_000 * UNIT));
    assert_eq!(
        s.client.try_pay(&id, &s.sacado, &(1_001 * UNIT)),
        Err(Ok(Error::ExceedsRemaining))
    );
}

#[test]
fn default_then_repurchase_by_the_seller() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.client.withdraw_funding(&id);
    s.client.pay(&id, &s.sacado, &(2_500 * UNIT));

    // Too early to default.
    assert_eq!(s.client.try_mark_default(&id), Err(Ok(Error::NotOverdue)));

    s.env.ledger().set_timestamp(DUE + 1);
    assert_eq!(s.client.mark_default(&id).status, Status::Defaulted);

    // Investors can already claim their share of the 2500 collected.
    assert_eq!(s.client.claim(&id, &s.inv2), 750 * UNIT);

    // The seller covers the 7500 outstanding: 960 come from the reserve, 6540 are paid now.
    let before = s.token.balance(&s.cedente);
    let r = s.client.repurchase(&id);
    assert_eq!(r.status, Status::Repurchased);
    assert_eq!(r.collected, FACE);
    assert_eq!(r.reserve_used, RESERVE);
    assert_eq!(before - s.token.balance(&s.cedente), 7_500 * UNIT - RESERVE);
    assert_eq!(s.client.try_release_reserve(&id), Err(Ok(Error::NoReserve)));
    assert_eq!(s.client.claim(&id, &s.inv1), 5_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv2), 2_250 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv3), 2_000 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn debtor_can_still_pay_after_default() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.env.ledger().set_timestamp(DUE + 1);
    s.client.mark_default(&id);
    s.client.pay(&id, &s.sacado, &FACE);
    assert_eq!(s.client.get(&id).status, Status::Paid);
    assert_eq!(s.client.try_repurchase(&id), Err(Ok(Error::WrongStatus)));
}

#[test]
fn failed_funding_refunds_each_investor_exactly() {
    let s = setup();
    let id = create(&s);
    let cost1 = s.client.invest(&id, &s.inv1, &(5_000 * UNIT));
    let cost2 = s.client.invest(&id, &s.inv2, &(1_000 * UNIT));

    assert_eq!(
        s.client.try_refund_investment(&id, &s.inv1),
        Err(Ok(Error::FundingStillOpen))
    );
    s.env.ledger().set_timestamp(FUNDING_DEADLINE + 1);
    assert_eq!(
        s.client.try_invest(&id, &s.inv3, &(4_000 * UNIT)),
        Err(Ok(Error::FundingClosed))
    );
    assert_eq!(s.client.refund_investment(&id, &s.inv1), cost1);
    assert_eq!(s.client.get(&id).status, Status::FundingFailed);
    assert_eq!(s.client.refund_investment(&id, &s.inv2), cost2);
    assert_eq!(
        s.client.try_refund_investment(&id, &s.inv1),
        Err(Ok(Error::NothingToClaim))
    );
    assert_eq!(s.token.balance(&s.inv1), 20_000 * UNIT);
    assert_eq!(s.client.try_withdraw_funding(&id), Err(Ok(Error::WrongStatus)));
}

#[test]
fn investor_who_cannot_receive_does_not_block_the_others() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.client.pay(&id, &s.sacado, &FACE);

    s.token_admin.set_authorized(&s.inv3, &false);
    assert!(s.client.try_claim(&id, &s.inv3).is_err());
    assert_eq!(s.client.claim(&id, &s.inv1), 5_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv2), 3_000 * UNIT);
    // inv3's share waits in the contract.
    assert_eq!(s.client.claimable(&id, &s.inv3), 2_000 * UNIT);

    s.token_admin.set_authorized(&s.inv3, &true);
    assert_eq!(s.client.claim(&id, &s.inv3), 2_000 * UNIT);
}

#[test]
fn rounding_never_leaves_dust_and_never_overpays() {
    let s = setup();
    let reg = BytesN::from_array(&s.env, &[1u8; 32]);
    // Face value and shares chosen so pro-rata division is not exact.
    let face: i128 = 1_000_003;
    let id = s.client.create(&s.cedente, &s.sacado, &reg, &face, &999_999, &0, &2_000, &3_000);
    s.client.invest(&id, &s.inv1, &333_334);
    s.client.invest(&id, &s.inv2, &333_334);
    s.client.invest(&id, &s.inv3, &333_335);
    let r = s.client.get(&id);
    assert!(r.raised >= 999_999);

    s.client.pay(&id, &s.sacado, &500_001);
    let shares = [(&s.inv1, 333_334i128), (&s.inv2, 333_334), (&s.inv3, 333_335)];
    let mut partial = 0;
    for (inv, share) in shares {
        let got = s.client.claim(&id, inv);
        // Exactly the pro-rata share, rounded down.
        assert_eq!(got, 500_001 * share / face);
        partial += got;
    }
    // Rounding down never pays out more than was collected, and loses less than 1 unit each.
    assert!(partial <= 500_001 && 500_001 - partial < 3);

    s.client.pay(&id, &s.sacado, &(face - 500_001));
    let rest: i128 = [&s.inv1, &s.inv2, &s.inv3]
        .iter()
        .map(|i| s.client.claim(&id, i))
        .sum();
    assert_eq!(partial + rest, face);
    s.client.withdraw_funding(&id);
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn invalid_inputs_are_rejected() {
    let s = setup();
    let reg = BytesN::from_array(&s.env, &[0u8; 32]);
    assert_eq!(
        s.client
            .try_create(&s.cedente, &s.sacado, &reg, &FACE, &(FACE + 1), &0, &2_000, &3_000),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        s.client
            .try_create(&s.cedente, &s.sacado, &reg, &FACE, &PRICE, &10_001, &2_000, &3_000),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        s.client
            .try_create(&s.cedente, &s.sacado, &reg, &FACE, &PRICE, &0, &3_000, &2_000),
        Err(Ok(Error::InvalidDates))
    );
    // A seller drawing a duplicata on itself (the classic "cold" duplicata) is rejected.
    assert_eq!(
        s.client
            .try_create(&s.cedente, &s.cedente, &reg, &FACE, &PRICE, &0, &2_000, &3_000),
        Err(Ok(Error::InvalidParties))
    );
    let id = create(&s);
    assert_eq!(
        s.client.try_invest(&id, &s.inv1, &(FACE + 1)),
        Err(Ok(Error::ExceedsRemaining))
    );
    assert_eq!(s.client.try_pay(&id, &s.sacado, &UNIT), Err(Ok(Error::WrongStatus)));
    assert_eq!(s.client.try_claim(&id, &s.inv1), Err(Ok(Error::NoPosition)));
}

#[test]
fn reserve_covers_investors_after_default_without_the_seller() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.client.withdraw_funding(&id);
    s.client.pay(&id, &s.sacado, &(2_500 * UNIT));
    assert_eq!(s.client.try_apply_reserve(&id), Err(Ok(Error::WrongStatus)));

    s.env.ledger().set_timestamp(DUE + 1);
    s.client.mark_default(&id);
    // Anyone can apply the reserve; the seller does not have to cooperate.
    let r = s.client.apply_reserve(&id);
    assert_eq!(r.collected, 2_500 * UNIT + RESERVE);
    assert_eq!(r.status, Status::Defaulted);
    assert_eq!(s.client.try_apply_reserve(&id), Err(Ok(Error::NoReserve)));
    // inv1 owns half of the face value: half of 3460.
    assert_eq!(s.client.claim(&id, &s.inv1), 1_730 * UNIT);

    // The debtor pays the rest late; investors are made whole.
    s.client.pay(&id, &s.sacado, &(FACE - 2_500 * UNIT - RESERVE));
    assert_eq!(s.client.get(&id).status, Status::Paid);
    assert_eq!(s.client.claim(&id, &s.inv1), 3_270 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv2), 3_000 * UNIT);
    assert_eq!(s.client.claim(&id, &s.inv3), 2_000 * UNIT);
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn reserve_larger_than_the_shortfall_returns_the_rest_to_the_seller() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);
    s.client.withdraw_funding(&id);
    s.client.pay(&id, &s.sacado, &(9_500 * UNIT));
    s.env.ledger().set_timestamp(DUE + 1);
    s.client.mark_default(&id);

    let r = s.client.apply_reserve(&id);
    assert_eq!(r.reserve_used, 500 * UNIT);
    assert_eq!(r.status, Status::Repurchased);
    assert_eq!(s.client.release_reserve(&id), RESERVE - 500 * UNIT);
    for inv in [&s.inv1, &s.inv2, &s.inv3] {
        s.client.claim(&id, inv);
    }
    assert_eq!(s.token.balance(&s.client.address), 0);
}

#[test]
fn the_same_registered_duplicata_cannot_be_listed_twice() {
    let s = setup();
    let first = create(&s);
    let reg = BytesN::from_array(&s.env, &[7u8; 32]);
    assert_eq!(
        s.client.try_create(
            &s.cedente, &s.sacado, &reg, &FACE, &PRICE, &RESERVE_BPS, &FUNDING_DEADLINE, &DUE
        ),
        Err(Ok(Error::AlreadyListed))
    );

    // Once the first listing's funding has lapsed, the reference is free again.
    s.env.ledger().set_timestamp(FUNDING_DEADLINE + 1);
    let second = s.client.create(
        &s.cedente, &s.sacado, &reg, &FACE, &PRICE, &RESERVE_BPS, &(DUE - 1), &DUE,
    );
    assert_ne!(first, second);
    assert_eq!(s.client.get(&first).status, Status::FundingFailed);
}

#[test]
fn money_movements_require_the_right_signer() {
    let s = setup();
    let id = create(&s);
    fund(&s, id);

    s.client.withdraw_funding(&id);
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.cedente);

    s.client.pay(&id, &s.sacado, &FACE);
    assert_eq!(s.env.auths()[0].0, s.sacado);

    s.client.claim(&id, &s.inv2);
    assert_eq!(s.env.auths()[0].0, s.inv2);
}

#[test]
fn refunds_can_be_triggered_by_anyone() {
    let s = setup();
    let id = create(&s);
    let cost = s.client.invest(&id, &s.inv1, &(1_000 * UNIT));
    s.env.ledger().set_timestamp(FUNDING_DEADLINE + 1);
    assert_eq!(s.client.refund_investment(&id, &s.inv1), cost);
    // No signature was needed: the money can only go back to the investor.
    assert!(s.env.auths().is_empty());
}
