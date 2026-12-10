#![no_std]
//! Rental security deposit (*caução*) whose return at the end of the lease does not depend
//! on the landlord.
//!
//! The tenant deposits up to three months of rent (the cap in art. 38 §2 of Brazil's
//! Lei 8.245/1991). After the lease ends the landlord has a review window to propose
//! itemised deductions. The tenant accepts or disputes each one. When the review closes:
//!
//! - accepted deductions (and proposals the tenant left unanswered) go to the landlord,
//! - everything nobody disputes goes back to the tenant at once,
//! - only the disputed amounts stay held, until the landlord offers a settlement the tenant
//!   accepts, drops the claim, or the dispute window ends (then they return to the tenant:
//!   the deposit is the tenant's unless the landlord proves otherwise, in court if needed).
//!
//! Each party withdraws what is due to them (pull pattern). Only hashes of the lease and of
//! each deduction's evidence are stored on-chain.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_IN_LEDGERS;
const MAX_DEDUCTIONS: u32 = 10;
/// Art. 38 §2, Lei 8.245/1991: a cash deposit cannot exceed three months of rent.
const MAX_RENT_MONTHS: i128 = 3;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    DepositAboveLegalCap = 2,
    InvalidDates = 3,
    NotFound = 4,
    WrongStatus = 5,
    LeaseNotEnded = 6,
    ReviewClosed = 7,
    ReviewStillOpen = 8,
    ExceedsDeposit = 9,
    TooManyDeductions = 10,
    DeductionNotFound = 11,
    WrongDeductionState = 12,
    DisputeWindowOpen = 13,
    NothingToClaim = 14,
    NotAParty = 15,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    AwaitingDeposit,
    /// Deposit held during the lease and the review window.
    Active,
    /// Review closed; some deductions are still disputed and held.
    Disputed,
    /// Everything is allocated; parties withdraw what is due to them.
    Settled,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DeductionState {
    Proposed,
    Accepted,
    Disputed,
    /// The landlord offered to settle a disputed deduction for `offer`.
    SettlementOffered,
    /// Resolved: `landlord_share` went to the landlord, the rest to the tenant.
    Resolved,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deduction {
    pub amount: i128,
    pub evidence: BytesN<32>,
    pub state: DeductionState,
    pub offer: i128,
    pub landlord_share: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lease {
    pub landlord: Address,
    pub tenant: Address,
    pub lease_ref: BytesN<32>,
    pub monthly_rent: i128,
    pub deposit: i128,
    pub end_date: u64,
    pub review_window: u64,
    pub dispute_window: u64,
    pub review_closed: bool,
    pub deductions: Vec<Deduction>,
    pub tenant_due: i128,
    pub landlord_due: i128,
    pub tenant_claimed: i128,
    pub landlord_claimed: i128,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeductionProposed {
    #[topic]
    pub id: u64,
    pub index: u32,
    pub amount: i128,
    pub evidence: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeductionAnswered {
    #[topic]
    pub id: u64,
    pub index: u32,
    pub state: DeductionState,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LeaseStatus {
    #[topic]
    pub id: u64,
    pub status: Status,
    pub tenant_due: i128,
    pub landlord_due: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdrawn {
    #[topic]
    pub id: u64,
    pub party: Address,
    pub amount: i128,
}

#[contracttype]
enum DataKey {
    Token,
    NextId,
    Lease(u64),
}

#[contract]
pub struct CaucaoEscrow;

#[contractimpl]
impl CaucaoEscrow {
    /// `token` is the Stellar Asset Contract of the settlement asset (USDC on testnet).
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::NextId, &0u64);
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    /// The landlord registers the lease terms. Windows are in seconds.
    pub fn create_lease(
        env: Env,
        landlord: Address,
        tenant: Address,
        lease_ref: BytesN<32>,
        monthly_rent: i128,
        deposit: i128,
        end_date: u64,
        review_window: u64,
        dispute_window: u64,
    ) -> Result<u64, Error> {
        landlord.require_auth();
        if monthly_rent <= 0 || deposit <= 0 {
            return Err(Error::InvalidAmount);
        }
        if deposit > MAX_RENT_MONTHS * monthly_rent {
            return Err(Error::DepositAboveLegalCap);
        }
        if end_date <= env.ledger().timestamp() || review_window == 0 || dispute_window == 0 {
            return Err(Error::InvalidDates);
        }
        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap();
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        let lease = Lease {
            landlord,
            tenant,
            lease_ref,
            monthly_rent,
            deposit,
            end_date,
            review_window,
            dispute_window,
            review_closed: false,
            deductions: Vec::new(&env),
            tenant_due: 0,
            landlord_due: 0,
            tenant_claimed: 0,
            landlord_claimed: 0,
            status: Status::AwaitingDeposit,
        };
        save(&env, id, &lease);
        Ok(id)
    }

    /// The tenant funds the deposit.
    pub fn deposit(env: Env, id: u64) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        lease.tenant.require_auth();
        if lease.status != Status::AwaitingDeposit {
            return Err(Error::WrongStatus);
        }
        token_client(&env).transfer(&lease.tenant, &env.current_contract_address(), &lease.deposit);
        lease.status = Status::Active;
        save(&env, id, &lease);
        emit_status(&env, id, &lease);
        Ok(lease)
    }

    /// After the lease ends and within the review window, the landlord proposes a deduction
    /// backed by evidence (hash of the inspection report, invoice, etc.).
    pub fn propose_deduction(
        env: Env,
        id: u64,
        amount: i128,
        evidence: BytesN<32>,
    ) -> Result<u32, Error> {
        let mut lease = load(&env, id)?;
        lease.landlord.require_auth();
        check_in_review(&env, &lease)?;
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if lease.deductions.len() >= MAX_DEDUCTIONS {
            return Err(Error::TooManyDeductions);
        }
        if total_claimed_by_landlord(&lease) + amount > lease.deposit {
            return Err(Error::ExceedsDeposit);
        }
        let index = lease.deductions.len();
        lease.deductions.push_back(Deduction {
            amount,
            evidence: evidence.clone(),
            state: DeductionState::Proposed,
            offer: 0,
            landlord_share: 0,
        });
        save(&env, id, &lease);
        DeductionProposed { id, index, amount, evidence }.publish(&env);
        Ok(index)
    }

    /// The tenant accepts or disputes a proposed deduction during the review window.
    pub fn respond(env: Env, id: u64, index: u32, accept: bool) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        lease.tenant.require_auth();
        check_in_review(&env, &lease)?;
        let mut d = lease.deductions.get(index).ok_or(Error::DeductionNotFound)?;
        if d.state != DeductionState::Proposed {
            return Err(Error::WrongDeductionState);
        }
        d.state = if accept {
            DeductionState::Accepted
        } else {
            DeductionState::Disputed
        };
        lease.deductions.set(index, d.clone());
        save(&env, id, &lease);
        DeductionAnswered { id, index, state: d.state }.publish(&env);
        Ok(lease)
    }

    /// Closes the review: when the window has ended (anyone may call), or earlier if the
    /// landlord calls it to say there will be no more deductions. Releases everything that
    /// is not disputed.
    pub fn close_review(env: Env, id: u64) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        if lease.status != Status::Active || lease.review_closed {
            return Err(Error::WrongStatus);
        }
        let now = env.ledger().timestamp();
        if now <= lease.end_date {
            return Err(Error::LeaseNotEnded);
        }
        if now <= review_end(&lease) {
            // Early close is the landlord's call only.
            lease.landlord.require_auth();
        }
        let mut landlord = 0i128;
        let mut disputed = 0i128;
        let mut i = 0u32;
        while i < lease.deductions.len() {
            let mut d = lease.deductions.get(i).unwrap();
            match d.state {
                // Unanswered proposals count as accepted once the window closes.
                DeductionState::Proposed | DeductionState::Accepted => {
                    d.state = DeductionState::Accepted;
                    landlord += d.amount;
                }
                DeductionState::Disputed => disputed += d.amount,
                _ => {}
            }
            lease.deductions.set(i, d);
            i += 1;
        }
        lease.landlord_due += landlord;
        lease.tenant_due += lease.deposit - landlord - disputed;
        lease.review_closed = true;
        lease.status = if disputed > 0 {
            Status::Disputed
        } else {
            Status::Settled
        };
        save(&env, id, &lease);
        emit_status(&env, id, &lease);
        Ok(lease)
    }

    /// The landlord offers to settle a disputed deduction for a lower amount (0 drops it).
    /// Dropping takes effect at once; a non-zero offer needs the tenant's acceptance.
    pub fn offer_settlement(env: Env, id: u64, index: u32, offer: i128) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        lease.landlord.require_auth();
        if lease.status != Status::Disputed {
            return Err(Error::WrongStatus);
        }
        let mut d = lease.deductions.get(index).ok_or(Error::DeductionNotFound)?;
        if !matches!(
            d.state,
            DeductionState::Disputed | DeductionState::SettlementOffered
        ) {
            return Err(Error::WrongDeductionState);
        }
        if offer < 0 || offer >= d.amount {
            return Err(Error::InvalidAmount);
        }
        if offer == 0 {
            resolve(&mut lease, index, d, 0);
        } else {
            d.state = DeductionState::SettlementOffered;
            d.offer = offer;
            lease.deductions.set(index, d);
        }
        refresh_status(&mut lease);
        save(&env, id, &lease);
        emit_status(&env, id, &lease);
        Ok(lease)
    }

    /// The tenant accepts the landlord's settlement offer.
    pub fn accept_settlement(env: Env, id: u64, index: u32) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        lease.tenant.require_auth();
        if lease.status != Status::Disputed {
            return Err(Error::WrongStatus);
        }
        let d = lease.deductions.get(index).ok_or(Error::DeductionNotFound)?;
        if d.state != DeductionState::SettlementOffered {
            return Err(Error::WrongDeductionState);
        }
        let offer = d.offer;
        resolve(&mut lease, index, d, offer);
        refresh_status(&mut lease);
        save(&env, id, &lease);
        emit_status(&env, id, &lease);
        Ok(lease)
    }

    /// After the dispute window, anyone may return unresolved disputed amounts to the
    /// tenant. The landlord keeps the right to claim them off-chain.
    pub fn expire_disputes(env: Env, id: u64) -> Result<Lease, Error> {
        let mut lease = load(&env, id)?;
        if lease.status != Status::Disputed {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() <= review_end(&lease) + lease.dispute_window {
            return Err(Error::DisputeWindowOpen);
        }
        let mut i = 0u32;
        while i < lease.deductions.len() {
            let d = lease.deductions.get(i).unwrap();
            if matches!(
                d.state,
                DeductionState::Disputed | DeductionState::SettlementOffered
            ) {
                resolve(&mut lease, i, d, 0);
            }
            i += 1;
        }
        refresh_status(&mut lease);
        save(&env, id, &lease);
        emit_status(&env, id, &lease);
        Ok(lease)
    }

    /// The tenant or the landlord withdraws what is due to them so far.
    pub fn withdraw(env: Env, id: u64, party: Address) -> Result<i128, Error> {
        party.require_auth();
        let mut lease = load(&env, id)?;
        let amount = if party == lease.tenant {
            let a = lease.tenant_due - lease.tenant_claimed;
            lease.tenant_claimed += a;
            a
        } else if party == lease.landlord {
            let a = lease.landlord_due - lease.landlord_claimed;
            lease.landlord_claimed += a;
            a
        } else {
            return Err(Error::NotAParty);
        };
        if amount <= 0 {
            return Err(Error::NothingToClaim);
        }
        token_client(&env).transfer(&env.current_contract_address(), &party, &amount);
        save(&env, id, &lease);
        Withdrawn { id, party, amount }.publish(&env);
        Ok(amount)
    }

    pub fn get_lease(env: Env, id: u64) -> Result<Lease, Error> {
        load(&env, id)
    }

    pub fn count(env: Env) -> u64 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }
}

fn review_end(lease: &Lease) -> u64 {
    lease.end_date + lease.review_window
}

fn check_in_review(env: &Env, lease: &Lease) -> Result<(), Error> {
    if lease.status != Status::Active || lease.review_closed {
        return Err(Error::WrongStatus);
    }
    let now = env.ledger().timestamp();
    if now <= lease.end_date {
        return Err(Error::LeaseNotEnded);
    }
    if now > review_end(lease) {
        return Err(Error::ReviewClosed);
    }
    Ok(())
}

/// Sum of every deduction the landlord still claims (proposed, accepted or disputed).
fn total_claimed_by_landlord(lease: &Lease) -> i128 {
    let mut total = 0i128;
    for d in lease.deductions.iter() {
        total += d.amount;
    }
    total
}

fn resolve(lease: &mut Lease, index: u32, mut d: Deduction, landlord_share: i128) {
    lease.landlord_due += landlord_share;
    lease.tenant_due += d.amount - landlord_share;
    d.landlord_share = landlord_share;
    d.state = DeductionState::Resolved;
    lease.deductions.set(index, d);
}

fn refresh_status(lease: &mut Lease) {
    let open = lease.deductions.iter().any(|d| {
        matches!(
            d.state,
            DeductionState::Disputed | DeductionState::SettlementOffered
        )
    });
    if !open {
        lease.status = Status::Settled;
    }
}

fn emit_status(env: &Env, id: u64, lease: &Lease) {
    LeaseStatus {
        id,
        status: lease.status,
        tenant_due: lease.tenant_due,
        landlord_due: lease.landlord_due,
    }
    .publish(env);
}

fn token_client(env: &Env) -> token::TokenClient<'_> {
    let token: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    token::TokenClient::new(env, &token)
}

fn load(env: &Env, id: u64) -> Result<Lease, Error> {
    let key = DataKey::Lease(id);
    let lease = env.storage().persistent().get(&key).ok_or(Error::NotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    Ok(lease)
}

fn save(env: &Env, id: u64, lease: &Lease) {
    let key = DataKey::Lease(id);
    env.storage().persistent().set(&key, lease);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
