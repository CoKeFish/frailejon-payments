#![no_std]
//! On-chain servicing of a fractioned Brazilian *duplicata* (trade receivable).
//!
//! The duplicata is assumed to be already registered off-chain by a licensed registrar;
//! only a hash of that registration is stored here. The contract does what is still done by
//! hand after the receivable is sold:
//!
//! 1. Investors buy fractions of the face value at a discount until it is fully funded
//!    (or get their money back if funding does not complete in time).
//! 2. The seller (cedente) withdraws the funding.
//! 3. The debtor (sacado) pays the face value, in one go or in parts.
//! 4. Each investor claims their pro-rata share of whatever has been paid (pull pattern:
//!    an investor who cannot receive does not block the others).
//! 5. If the debtor has not paid in full after the due date, anyone can mark it defaulted,
//!    and the seller can repurchase the outstanding balance (recourse / coobrigação).
//!
//! Investor protection that the contract enforces, not just promises:
//!
//! - **One listing per registered duplicata.** The registrar reference can only back one open
//!   listing, so the same receivable cannot be sold twice through this contract.
//! - **Recourse reserve.** `reserve_bps` of the funding stays locked in the contract instead of
//!   going to the seller. After a default anyone can apply it to the outstanding balance; the
//!   seller gets whatever is left of it only once the duplicata is paid or repurchased.
//!
//! Amounts are in the settlement asset's smallest unit (7 decimals for Stellar assets).

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidDates = 2,
    NotFound = 3,
    WrongStatus = 4,
    FundingClosed = 5,
    ExceedsRemaining = 6,
    FundingStillOpen = 7,
    AlreadyWithdrawn = 8,
    NothingToClaim = 9,
    NotOverdue = 10,
    NoPosition = 11,
    AlreadyListed = 12,
    InvalidParties = 13,
    NoReserve = 14,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    /// Investors are buying fractions.
    Funding,
    /// Funding did not complete before the funding deadline; investors get refunds.
    FundingFailed,
    /// Fully funded; waiting for the debtor.
    Active,
    /// The debtor paid part of the face value.
    PartiallyPaid,
    /// Past due with an outstanding balance.
    Defaulted,
    /// The debtor paid the full face value.
    Paid,
    /// The seller paid the outstanding balance after a default.
    Repurchased,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receivable {
    pub cedente: Address,
    pub sacado: Address,
    /// Hash of the registrar's identifier for this duplicata. No business data on-chain.
    pub registry_ref: BytesN<32>,
    pub face_value: i128,
    /// What investors pay in total for the full face value (face value minus discount).
    pub price: i128,
    pub funding_deadline: u64,
    pub due_date: u64,
    /// Share of the funding, in basis points, kept as a recourse reserve.
    pub reserve_bps: u32,
    /// Face value already sold to investors.
    pub sold: i128,
    /// Money investors paid in.
    pub raised: i128,
    pub funding_withdrawn: bool,
    /// Recourse reserve, fixed when funding completes (`raised * reserve_bps / 10_000`).
    pub reserve: i128,
    /// Part of the reserve already paid to investors after a default.
    pub reserve_used: i128,
    pub reserve_released: bool,
    /// Face value collected so far (debtor payments, reserve and repurchase).
    pub collected: i128,
    pub status: Status,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Position {
    /// Face value this investor owns.
    pub face: i128,
    /// What the investor paid for it.
    pub cost: i128,
    /// What the investor has already claimed from collections.
    pub claimed: i128,
    pub refunded: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Created {
    #[topic]
    pub id: u64,
    pub cedente: Address,
    pub face_value: i128,
    pub price: i128,
    pub due_date: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invested {
    #[topic]
    pub id: u64,
    pub investor: Address,
    pub face: i128,
    pub cost: i128,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Paid {
    #[topic]
    pub id: u64,
    pub payer: Address,
    pub amount: i128,
    pub collected: i128,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claimed {
    #[topic]
    pub id: u64,
    pub investor: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FundingWithdrawn {
    #[topic]
    pub id: u64,
    pub cedente: Address,
    pub amount: i128,
    pub reserve: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvestmentRefunded {
    #[topic]
    pub id: u64,
    pub investor: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReserveApplied {
    #[topic]
    pub id: u64,
    pub amount: i128,
    pub collected: i128,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Repurchased {
    #[topic]
    pub id: u64,
    pub cedente: Address,
    pub amount: i128,
    pub reserve_used: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReserveReleased {
    #[topic]
    pub id: u64,
    pub cedente: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StatusChanged {
    #[topic]
    pub id: u64,
    pub status: Status,
}

#[contracttype]
enum DataKey {
    Token,
    NextId,
    Receivable(u64),
    Position(u64, Address),
    /// Registrar reference -> id of the listing that uses it.
    Registry(BytesN<32>),
}

#[contract]
pub struct DuplicataServicing;

#[contractimpl]
impl DuplicataServicing {
    /// `token` is the Stellar Asset Contract of the settlement asset.
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::NextId, &0u64);
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    /// The seller lists a registered duplicata for fractional funding.
    ///
    /// A registrar reference can back only one listing at a time; it becomes free again only
    /// if that listing's funding failed.
    #[allow(clippy::too_many_arguments)]
    pub fn create(
        env: Env,
        cedente: Address,
        sacado: Address,
        registry_ref: BytesN<32>,
        face_value: i128,
        price: i128,
        reserve_bps: u32,
        funding_deadline: u64,
        due_date: u64,
    ) -> Result<u64, Error> {
        cedente.require_auth();
        if cedente == sacado {
            return Err(Error::InvalidParties);
        }
        if face_value <= 0 || price <= 0 || price > face_value || reserve_bps > 10_000 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if funding_deadline <= now || due_date <= funding_deadline {
            return Err(Error::InvalidDates);
        }
        let reg_key = DataKey::Registry(registry_ref.clone());
        if let Some(prev_id) = env.storage().persistent().get::<_, u64>(&reg_key) {
            let mut prev = load(&env, prev_id)?;
            let funding_lapsed =
                prev.status == Status::Funding && now > prev.funding_deadline;
            if funding_lapsed {
                prev.status = Status::FundingFailed;
                save(&env, prev_id, &prev);
                StatusChanged { id: prev_id, status: prev.status }.publish(&env);
            } else if prev.status != Status::FundingFailed {
                return Err(Error::AlreadyListed);
            }
        }
        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap();
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        let r = Receivable {
            cedente: cedente.clone(),
            sacado,
            registry_ref,
            face_value,
            price,
            funding_deadline,
            due_date,
            reserve_bps,
            sold: 0,
            raised: 0,
            funding_withdrawn: false,
            reserve: 0,
            reserve_used: 0,
            reserve_released: false,
            collected: 0,
            status: Status::Funding,
        };
        save(&env, id, &r);
        env.storage().persistent().set(&reg_key, &id);
        env.storage()
            .persistent()
            .extend_ttl(&reg_key, TTL_THRESHOLD, TTL_EXTEND_TO);
        Created { id, cedente, face_value, price, due_date }.publish(&env);
        Ok(id)
    }

    /// An investor buys `face` units of face value. The cost is the pro-rata price, rounded
    /// up so the seller never receives less than the agreed price.
    pub fn invest(env: Env, id: u64, investor: Address, face: i128) -> Result<i128, Error> {
        investor.require_auth();
        let mut r = load(&env, id)?;
        if r.status != Status::Funding {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() > r.funding_deadline {
            return Err(Error::FundingClosed);
        }
        if face <= 0 {
            return Err(Error::InvalidAmount);
        }
        if face > r.face_value - r.sold {
            return Err(Error::ExceedsRemaining);
        }
        let cost = ceil_div(face * r.price, r.face_value);

        token_client(&env).transfer(&investor, env.current_contract_address(), &cost);

        let mut pos = load_position(&env, id, &investor).unwrap_or(Position {
            face: 0,
            cost: 0,
            claimed: 0,
            refunded: false,
        });
        pos.face += face;
        pos.cost += cost;
        save_position(&env, id, &investor, &pos);

        r.sold += face;
        r.raised += cost;
        if r.sold == r.face_value {
            r.status = Status::Active;
            r.reserve = r.raised * r.reserve_bps as i128 / 10_000;
        }
        save(&env, id, &r);
        Invested { id, investor, face, cost, status: r.status }.publish(&env);
        Ok(cost)
    }

    /// The seller withdraws what investors paid, minus the recourse reserve, once the
    /// duplicata is fully funded.
    pub fn withdraw_funding(env: Env, id: u64) -> Result<i128, Error> {
        let mut r = load(&env, id)?;
        r.cedente.require_auth();
        if matches!(r.status, Status::Funding | Status::FundingFailed) {
            return Err(Error::WrongStatus);
        }
        if r.funding_withdrawn {
            return Err(Error::AlreadyWithdrawn);
        }
        let amount = r.raised - r.reserve;
        token_client(&env).transfer(&env.current_contract_address(), &r.cedente, &amount);
        r.funding_withdrawn = true;
        save(&env, id, &r);
        FundingWithdrawn { id, cedente: r.cedente.clone(), amount, reserve: r.reserve }
            .publish(&env);
        Ok(amount)
    }

    /// After the funding deadline, an investor in a duplicata that was not fully funded gets
    /// back exactly what they paid. Anyone can trigger it: the money only goes to the investor.
    pub fn refund_investment(env: Env, id: u64, investor: Address) -> Result<i128, Error> {
        let mut r = load(&env, id)?;
        if r.status == Status::Funding {
            if env.ledger().timestamp() <= r.funding_deadline {
                return Err(Error::FundingStillOpen);
            }
            r.status = Status::FundingFailed;
            save(&env, id, &r);
            StatusChanged { id, status: r.status }.publish(&env);
        }
        if r.status != Status::FundingFailed {
            return Err(Error::WrongStatus);
        }
        let mut pos = load_position(&env, id, &investor).ok_or(Error::NoPosition)?;
        if pos.refunded {
            return Err(Error::NothingToClaim);
        }
        token_client(&env).transfer(&env.current_contract_address(), &investor, &pos.cost);
        pos.refunded = true;
        save_position(&env, id, &investor, &pos);
        InvestmentRefunded { id, investor, amount: pos.cost }.publish(&env);
        Ok(pos.cost)
    }

    /// The debtor (or anyone on their behalf) pays all or part of the outstanding face value.
    /// Payments are accepted after a default too.
    pub fn pay(env: Env, id: u64, payer: Address, amount: i128) -> Result<Receivable, Error> {
        payer.require_auth();
        let mut r = load(&env, id)?;
        if !matches!(
            r.status,
            Status::Active | Status::PartiallyPaid | Status::Defaulted
        ) {
            return Err(Error::WrongStatus);
        }
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if amount > r.face_value - r.collected {
            return Err(Error::ExceedsRemaining);
        }
        token_client(&env).transfer(&payer, env.current_contract_address(), &amount);
        r.collected += amount;
        if r.collected == r.face_value {
            r.status = Status::Paid;
        } else if r.status == Status::Active {
            r.status = Status::PartiallyPaid;
        }
        save(&env, id, &r);
        Paid { id, payer, amount, collected: r.collected, status: r.status }.publish(&env);
        Ok(r)
    }

    /// After the due date, anyone can mark an unpaid duplicata as defaulted.
    pub fn mark_default(env: Env, id: u64) -> Result<Receivable, Error> {
        let mut r = load(&env, id)?;
        if !matches!(r.status, Status::Active | Status::PartiallyPaid) {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() <= r.due_date {
            return Err(Error::NotOverdue);
        }
        r.status = Status::Defaulted;
        save(&env, id, &r);
        StatusChanged { id, status: r.status }.publish(&env);
        Ok(r)
    }

    /// After a default, anyone can apply the recourse reserve to the outstanding balance, so
    /// investors are covered without waiting for the seller.
    pub fn apply_reserve(env: Env, id: u64) -> Result<Receivable, Error> {
        let mut r = load(&env, id)?;
        if r.status != Status::Defaulted {
            return Err(Error::WrongStatus);
        }
        let amount = use_reserve(&mut r);
        if amount == 0 {
            return Err(Error::NoReserve);
        }
        save(&env, id, &r);
        ReserveApplied { id, amount, collected: r.collected, status: r.status }.publish(&env);
        Ok(r)
    }

    /// After a default, the seller pays the outstanding balance (recourse). The reserve is
    /// applied first, so the seller only pays what it does not cover.
    pub fn repurchase(env: Env, id: u64) -> Result<Receivable, Error> {
        let mut r = load(&env, id)?;
        r.cedente.require_auth();
        if r.status != Status::Defaulted {
            return Err(Error::WrongStatus);
        }
        use_reserve(&mut r);
        let amount = r.face_value - r.collected;
        if amount > 0 {
            token_client(&env).transfer(&r.cedente, env.current_contract_address(), &amount);
        }
        r.collected = r.face_value;
        r.status = Status::Repurchased;
        save(&env, id, &r);
        Repurchased { id, cedente: r.cedente.clone(), amount, reserve_used: r.reserve_used }
            .publish(&env);
        Ok(r)
    }

    /// Once the duplicata is paid or repurchased, the seller gets back what is left of the
    /// recourse reserve.
    pub fn release_reserve(env: Env, id: u64) -> Result<i128, Error> {
        let mut r = load(&env, id)?;
        r.cedente.require_auth();
        if !matches!(r.status, Status::Paid | Status::Repurchased) {
            return Err(Error::WrongStatus);
        }
        let amount = r.reserve - r.reserve_used;
        if r.reserve_released || amount == 0 {
            return Err(Error::NoReserve);
        }
        token_client(&env).transfer(&env.current_contract_address(), &r.cedente, &amount);
        r.reserve_released = true;
        save(&env, id, &r);
        ReserveReleased { id, cedente: r.cedente.clone(), amount }.publish(&env);
        Ok(amount)
    }

    /// An investor claims their share of what has been collected so far.
    pub fn claim(env: Env, id: u64, investor: Address) -> Result<i128, Error> {
        investor.require_auth();
        let r = load(&env, id)?;
        let mut pos = load_position(&env, id, &investor).ok_or(Error::NoPosition)?;
        let amount = claimable_amount(&r, &pos);
        if amount <= 0 {
            return Err(Error::NothingToClaim);
        }
        token_client(&env).transfer(&env.current_contract_address(), &investor, &amount);
        pos.claimed += amount;
        save_position(&env, id, &investor, &pos);
        Claimed { id, investor, amount }.publish(&env);
        Ok(amount)
    }

    pub fn get(env: Env, id: u64) -> Result<Receivable, Error> {
        load(&env, id)
    }

    pub fn position(env: Env, id: u64, investor: Address) -> Result<Position, Error> {
        load_position(&env, id, &investor).ok_or(Error::NoPosition)
    }

    /// What `investor` could claim right now.
    pub fn claimable(env: Env, id: u64, investor: Address) -> Result<i128, Error> {
        let r = load(&env, id)?;
        let pos = load_position(&env, id, &investor).ok_or(Error::NoPosition)?;
        Ok(claimable_amount(&r, &pos))
    }

    pub fn count(env: Env) -> u64 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }
}

/// Pro-rata share of collections, rounded down. When everything is collected the share is
/// exactly the investor's face value, so no dust is left behind at settlement.
fn claimable_amount(r: &Receivable, pos: &Position) -> i128 {
    if matches!(r.status, Status::Funding | Status::FundingFailed) {
        return 0;
    }
    let entitled = if r.collected == r.face_value {
        pos.face
    } else {
        r.collected * pos.face / r.face_value
    };
    entitled - pos.claimed
}

/// Moves as much of the unused reserve as needed into collections. If that covers the whole
/// face value the duplicata counts as repurchased: the reserve is the seller's money.
fn use_reserve(r: &mut Receivable) -> i128 {
    let available = r.reserve - r.reserve_used;
    let outstanding = r.face_value - r.collected;
    let amount = if available < outstanding { available } else { outstanding };
    r.reserve_used += amount;
    r.collected += amount;
    if r.collected == r.face_value {
        r.status = Status::Repurchased;
    }
    amount
}

fn ceil_div(a: i128, b: i128) -> i128 {
    (a + b - 1) / b
}

fn token_client(env: &Env) -> token::TokenClient<'_> {
    let token: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    token::TokenClient::new(env, &token)
}

fn load(env: &Env, id: u64) -> Result<Receivable, Error> {
    let key = DataKey::Receivable(id);
    let r = env.storage().persistent().get(&key).ok_or(Error::NotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    Ok(r)
}

fn save(env: &Env, id: u64, r: &Receivable) {
    let key = DataKey::Receivable(id);
    env.storage().persistent().set(&key, r);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn load_position(env: &Env, id: u64, investor: &Address) -> Option<Position> {
    let key = DataKey::Position(id, investor.clone());
    let pos = env.storage().persistent().get(&key);
    if pos.is_some() {
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    pos
}

fn save_position(env: &Env, id: u64, investor: &Address, pos: &Position) {
    let key = DataKey::Position(id, investor.clone());
    env.storage().persistent().set(&key, pos);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
