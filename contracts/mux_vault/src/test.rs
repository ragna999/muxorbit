use super::*;
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    IntoVal,
};

fn setup(env: &Env) -> (MuxVaultClient<'_>, Policy) {
    let admin = Address::generate(env);
    let token = env.register_stellar_asset_contract_v2(admin).address();
    let p = Policy {
        owner: Address::generate(env),
        treasury: Address::generate(env),
        token,
    };
    let vault = env.register(MuxVault, (&p.owner, &p.treasury, &p.token));
    StellarAssetClient::new(env, &p.token)
        .mock_all_auths()
        .mint(&vault, &100);
    (MuxVaultClient::new(env, &vault), p)
}

#[test]
fn only_bound_treasury_gets_paid() {
    let e = Env::default();
    let (vault, p) = setup(&e);
    assert_eq!(vault.policy(), p);
    vault
        .mock_auths(&[MockAuth {
            address: &p.owner,
            invoke: &MockAuthInvoke {
                contract: &vault.address,
                fn_name: "withdraw",
                args: (65_i128,).into_val(&e),
                sub_invokes: &[],
            },
        }])
        .withdraw(&65);
    let token = TokenClient::new(&e, &p.token);
    assert_eq!(token.balance(&vault.address), 35);
    assert_eq!(token.balance(&p.treasury), 65);
    assert_eq!(token.balance(&p.owner), 0);
}

#[test]
fn stranger_cannot_withdraw() {
    let e = Env::default();
    let (vault, p) = setup(&e);
    let other = Address::generate(&e);
    assert!(vault
        .mock_auths(&[MockAuth {
            address: &other,
            invoke: &MockAuthInvoke {
                contract: &vault.address,
                fn_name: "withdraw",
                args: (100_i128,).into_val(&e),
                sub_invokes: &[],
            }
        }])
        .try_withdraw(&100)
        .is_err());
    assert_eq!(TokenClient::new(&e, &p.token).balance(&vault.address), 100);
}

#[test]
fn bounds_are_enforced() {
    let e = Env::default();
    let (vault, p) = setup(&e);
    for n in [0, -1, i128::MIN] {
        assert_eq!(
            vault.mock_all_auths().try_withdraw(&n),
            Err(Ok(Error::InvalidAmount))
        );
    }
    assert_eq!(
        vault.mock_all_auths().try_withdraw(&101),
        Err(Ok(Error::InsufficientBalance))
    );
    vault.mock_all_auths().withdraw(&100);
    assert_eq!(TokenClient::new(&e, &p.token).balance(&p.treasury), 100);
}
