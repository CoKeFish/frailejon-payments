#![no_std]
//! Cash-out guarantee for remittance payout agents.
//!
//! A sender locks a stablecoin amount for a named payout agent before the agent hands
//! cash to the beneficiary. The beneficiary gives the agent a one-time code; with it the
//! agent claims the locked funds, in full or in parts. Whatever the agent has not claimed
//! by the deadline goes back to the sender. Nobody else holds the funds or arbitrates.
//!
//! Only the SHA-256 hash of the code is stored on-chain.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Bytes,
    BytesN, Env,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 60 * DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidDeadline = 2,
    OrderNotFound = 3,
    WrongCode = 4,
    DeadlinePassed = 5,
    DeadlineNotReached = 6,
    ExceedsRemaining = 7,
    AlreadySettled = 8,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    /// Funds locked, nothing claimed yet.
    Locked,
    /// The agent claimed part of the amount; the rest is still locked.
    PartiallyClaimed,
    /// The agent claimed everything.
    Claimed,
    /// The deadline passed and the unclaimed rest went back to the sender.
    Refunded,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub sender: Address,
    pub agent: Address,
    pub amount: i128,
    pub claimed: i128,
    pub refunded: i128,
    pub code_hash: BytesN<32>,
    pub deadline: u64,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderCreated {
    #[topic]
    pub id: u64,
    pub sender: Address,
    pub agent: Address,
    pub amount: i128,
    pub deadline: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderClaimed {
    #[topic]
    pub id: u64,
    pub amount: i128,
    pub claimed_total: i128,
    pub status: Status,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderRefunded {
    #[topic]
    pub id: u64,
    pub refunded: i128,
    pub claimed_total: i128,
}

#[contracttype]
enum DataKey {
    Token,
    NextId,
    Order(u64),
}

#[contract]
pub struct RemesaEscrow;

#[contractimpl]
impl RemesaEscrow {
    /// `token` is the Stellar Asset Contract of the settlement asset (USDC on testnet).
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::NextId, &0u64);
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    /// The sender locks `amount` for `agent` until `deadline` (unix seconds).
    pub fn create_order(
        env: Env,
        sender: Address,
        agent: Address,
        amount: i128,
        code_hash: BytesN<32>,
        deadline: u64,
    ) -> Result<u64, Error> {
        sender.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if deadline <= env.ledger().timestamp() {
            return Err(Error::InvalidDeadline);
        }

        token_client(&env).transfer(&sender, &env.current_contract_address(), &amount);

        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap();
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        let order = Order {
            sender: sender.clone(),
            agent: agent.clone(),
            amount,
            claimed: 0,
            refunded: 0,
            code_hash,
            deadline,
            status: Status::Locked,
        };
        save(&env, id, &order);
        OrderCreated { id, sender, agent, amount, deadline }.publish(&env);
        Ok(id)
    }

    /// The agent claims `amount` (all or part of what is left) with the beneficiary's code.
    pub fn claim(env: Env, id: u64, code: Bytes, amount: i128) -> Result<Order, Error> {
        let mut order = load(&env, id)?;
        order.agent.require_auth();
        if matches!(order.status, Status::Claimed | Status::Refunded) {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() > order.deadline {
            return Err(Error::DeadlinePassed);
        }
        let hash: BytesN<32> = env.crypto().sha256(&code).to_bytes();
        if hash != order.code_hash {
            return Err(Error::WrongCode);
        }
        let remaining = order.amount - order.claimed;
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if amount > remaining {
            return Err(Error::ExceedsRemaining);
        }

        token_client(&env).transfer(&env.current_contract_address(), &order.agent, &amount);

        order.claimed += amount;
        order.status = if order.claimed == order.amount {
            Status::Claimed
        } else {
            Status::PartiallyClaimed
        };
        save(&env, id, &order);
        OrderClaimed {
            id,
            amount,
            claimed_total: order.claimed,
            status: order.status,
        }
        .publish(&env);
        Ok(order)
    }

    /// After the deadline anyone may trigger the refund; the unclaimed rest always goes to
    /// the sender.
    pub fn refund(env: Env, id: u64) -> Result<Order, Error> {
        let mut order = load(&env, id)?;
        if matches!(order.status, Status::Claimed | Status::Refunded) {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() <= order.deadline {
            return Err(Error::DeadlineNotReached);
        }
        let remaining = order.amount - order.claimed;

        token_client(&env).transfer(&env.current_contract_address(), &order.sender, &remaining);

        order.refunded = remaining;
        order.status = Status::Refunded;
        save(&env, id, &order);
        OrderRefunded {
            id,
            refunded: remaining,
            claimed_total: order.claimed,
        }
        .publish(&env);
        Ok(order)
    }

    pub fn get_order(env: Env, id: u64) -> Result<Order, Error> {
        load(&env, id)
    }

    pub fn order_count(env: Env) -> u64 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }
}

fn token_client(env: &Env) -> token::TokenClient<'_> {
    let token: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    token::TokenClient::new(env, &token)
}

fn load(env: &Env, id: u64) -> Result<Order, Error> {
    let key = DataKey::Order(id);
    let order = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(Error::OrderNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    Ok(order)
}

fn save(env: &Env, id: u64, order: &Order) {
    let key = DataKey::Order(id);
    env.storage().persistent().set(&key, order);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
