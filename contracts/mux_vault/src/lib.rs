#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, Env,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub owner: Address,
    pub treasury: Address,
    pub token: Address,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientBalance = 2,
    InvalidDestination = 3,
}

/// A single-merchant vault. Incoming W-address transfers are recorded by the SAC.
/// The contract never accepts an arbitrary caller-supplied payout destination.
#[contract]
pub struct MuxVault;

#[contractimpl]
impl MuxVault {
    pub fn __constructor(
        env: Env,
        owner: Address,
        treasury: Address,
        token: Address,
    ) -> Result<(), Error> {
        if treasury == env.current_contract_address() {
            return Err(Error::InvalidDestination);
        }
        env.storage().instance().set(
            &(),
            &Policy {
                owner,
                treasury,
                token,
            },
        );
        Ok(())
    }

    pub fn policy(env: Env) -> Policy {
        env.storage().instance().get(&()).unwrap()
    }

    pub fn withdraw(env: Env, amount: i128) -> Result<(), Error> {
        let policy = Self::policy(env.clone());
        policy.owner.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let token = TokenClient::new(&env, &policy.token);
        let vault = env.current_contract_address();
        if amount > token.balance(&vault) {
            return Err(Error::InsufficientBalance);
        }
        token.transfer(&vault, &policy.treasury.into(), &amount);
        Ok(())
    }
}

#[cfg(test)]
mod test;
