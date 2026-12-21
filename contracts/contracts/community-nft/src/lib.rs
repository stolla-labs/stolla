#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN,
    Env, String, Vec,
};
use stellar_access::ownable::{set_owner, Ownable};
use stellar_governance::votes::Votes;
use stellar_macros::only_owner;
use stellar_tokens::non_fungible::{votes::NonFungibleVotes, Base, NonFungibleToken};

#[contracttype]
pub enum DataKey {
    TokenUri(u32),
    BootstrapOwner,
    ClaimCampaign,
    Claimed(u32, Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimCampaign {
    pub id: u32,
    pub root: Option<BytesN<32>>,
    pub allowlist_uri: String,
    pub token_uri: String,
    pub cap: u32,
    pub claimed: u32,
    pub active: bool,
    pub ends_at_ledger: u32,
}

/// Stable errors returned by the Community NFT contract.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum CommunityNftError {
    /// The per-token metadata URI must contain at least one byte.
    EmptyTokenUri = 1,
    InvalidCampaign = 2,
    ClaimClosed = 3,
    ClaimExhausted = 4,
    AlreadyClaimed = 5,
    NotEligible = 6,
}

const DAY_IN_LEDGERS: u32 = 17_280;
pub const STORAGE_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
pub const STORAGE_TTL_THRESHOLD: u32 = STORAGE_EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contract]
pub struct CommunityNft;

fn bump_instance_ttl(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(STORAGE_TTL_THRESHOLD, STORAGE_EXTEND_AMOUNT);
}

fn mint_token(e: &Env, to: &Address, token_uri: &String) -> u32 {
    if token_uri.len() == 0 {
        panic_with_error!(e, CommunityNftError::EmptyTokenUri);
    }
    bump_instance_ttl(e);
    let token_id = NonFungibleVotes::sequential_mint(e, to);
    let key = DataKey::TokenUri(token_id);
    e.storage().persistent().set(&key, token_uri);
    e.storage()
        .persistent()
        .extend_ttl(&key, STORAGE_TTL_THRESHOLD, STORAGE_EXTEND_AMOUNT);
    token_id
}

fn valid_proof(e: &Env, account: &Address, proof: &Vec<BytesN<32>>, root: &BytesN<32>) -> bool {
    if proof.len() > 32 {
        return false;
    }
    let mut hash = e
        .crypto()
        .sha256(&account.to_string().to_bytes())
        .to_bytes();
    for sibling in proof.iter() {
        let (first, second) = if hash <= sibling {
            (hash.clone(), sibling)
        } else {
            (sibling, hash)
        };
        let mut pair = Bytes::new(e);
        pair.append(&first.to_bytes());
        pair.append(&second.to_bytes());
        hash = e.crypto().sha256(&pair).to_bytes();
    }
    hash == *root
}

#[contractimpl]
impl CommunityNft {
    pub fn __constructor(e: &Env, uri: String, name: String, symbol: String, owner: Address) {
        Base::set_metadata(e, uri, name, symbol);
        set_owner(e, &owner);
        e.storage().instance().set(&DataKey::BootstrapOwner, &owner);
        bump_instance_ttl(e);
    }

    /// The current OZ owner is the sole upgrade authority. Transfer ownership
    /// to the community Timelock before enabling executable governance.
    #[only_owner]
    pub fn upgrade(e: &Env, new_wasm_hash: BytesN<32>) {
        bump_instance_ttl(e);
        e.deployer().update_current_contract_wasm(new_wasm_hash);
    }

    /// Public evidence that the constructor's bootstrap owner no longer owns
    /// this instance. Only the current owner can transfer ownership again.
    pub fn bootstrap_authority_remaining(e: &Env) -> bool {
        let bootstrap: Option<Address> = e.storage().instance().get(&DataKey::BootstrapOwner);
        bootstrap.is_some() && Self::get_owner(e) == bootstrap
    }

    /// Mint an NFT with an unchanged, non-empty metadata URI.
    ///
    /// Whitespace is significant and is neither trimmed nor rejected.
    ///
    /// # Errors
    ///
    /// Panics with [`CommunityNftError::EmptyTokenUri`] before changing any
    /// token, ownership, URI, counter, or voting-power state when `token_uri`
    /// has zero bytes.
    #[only_owner]
    pub fn mint(e: &Env, to: Address, token_uri: String) -> u32 {
        mint_token(e, &to, &token_uri)
    }

    /// Replaces the current campaign. A new ID permits a new claim per wallet.
    /// The current NFT owner signs the root and policy in this transaction.
    #[only_owner]
    pub fn configure_claim(
        e: &Env,
        root: Option<BytesN<32>>,
        allowlist_uri: String,
        token_uri: String,
        cap: u32,
    ) -> u32 {
        if cap == 0 || token_uri.len() == 0 || (root.is_some() && allowlist_uri.len() == 0) {
            panic_with_error!(e, CommunityNftError::InvalidCampaign);
        }
        let previous: Option<ClaimCampaign> = e.storage().instance().get(&DataKey::ClaimCampaign);
        let id = previous
            .map(|campaign| campaign.id.checked_add(1).unwrap())
            .unwrap_or(1);
        // A claim marker lives for 30 days. End the campaign before its first
        // marker can expire, so an old claimant can never claim twice.
        let ends_at_ledger = e
            .ledger()
            .sequence()
            .checked_add(STORAGE_EXTEND_AMOUNT - 1)
            .unwrap_or_else(|| panic_with_error!(e, CommunityNftError::InvalidCampaign));
        let campaign = ClaimCampaign {
            id,
            root,
            allowlist_uri,
            token_uri,
            cap,
            claimed: 0,
            active: true,
            ends_at_ledger,
        };
        e.storage()
            .instance()
            .set(&DataKey::ClaimCampaign, &campaign);
        bump_instance_ttl(e);
        id
    }

    #[only_owner]
    pub fn set_claim_active(e: &Env, active: bool) {
        let mut campaign: ClaimCampaign = e
            .storage()
            .instance()
            .get(&DataKey::ClaimCampaign)
            .unwrap_or_else(|| panic_with_error!(e, CommunityNftError::InvalidCampaign));
        if active && e.ledger().sequence() >= campaign.ends_at_ledger {
            panic_with_error!(e, CommunityNftError::ClaimClosed);
        }
        campaign.active = active;
        e.storage()
            .instance()
            .set(&DataKey::ClaimCampaign, &campaign);
        bump_instance_ttl(e);
    }

    pub fn get_claim_campaign(e: &Env) -> Option<ClaimCampaign> {
        bump_instance_ttl(e);
        e.storage().instance().get(&DataKey::ClaimCampaign)
    }

    pub fn has_claimed(e: &Env, account: Address) -> bool {
        let campaign: Option<ClaimCampaign> = e.storage().instance().get(&DataKey::ClaimCampaign);
        campaign
            .map(|c| {
                let key = DataKey::Claimed(c.id, account);
                let claimed = e.storage().persistent().has(&key);
                if claimed {
                    e.storage().persistent().extend_ttl(
                        &key,
                        STORAGE_TTL_THRESHOLD,
                        STORAGE_EXTEND_AMOUNT,
                    );
                }
                claimed
            })
            .unwrap_or(false)
    }

    /// The claimant authorizes the transaction and receives the NFT directly.
    /// Policy checks and the claim marker are atomic with the mint.
    pub fn claim(e: &Env, account: Address, proof: Vec<BytesN<32>>) -> u32 {
        account.require_auth();
        let mut campaign: ClaimCampaign = e
            .storage()
            .instance()
            .get(&DataKey::ClaimCampaign)
            .unwrap_or_else(|| panic_with_error!(e, CommunityNftError::ClaimClosed));
        if !campaign.active || e.ledger().sequence() >= campaign.ends_at_ledger {
            panic_with_error!(e, CommunityNftError::ClaimClosed);
        }
        if campaign.claimed >= campaign.cap {
            panic_with_error!(e, CommunityNftError::ClaimExhausted);
        }
        let key = DataKey::Claimed(campaign.id, account.clone());
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, CommunityNftError::AlreadyClaimed);
        }
        if let Some(root) = &campaign.root {
            if !valid_proof(e, &account, &proof, root) {
                panic_with_error!(e, CommunityNftError::NotEligible);
            }
        }
        let token_id = mint_token(e, &account, &campaign.token_uri);
        campaign.claimed += 1;
        e.storage()
            .instance()
            .set(&DataKey::ClaimCampaign, &campaign);
        e.storage().persistent().set(&key, &true);
        e.storage()
            .persistent()
            .extend_ttl(&key, STORAGE_TTL_THRESHOLD, STORAGE_EXTEND_AMOUNT);
        token_id
    }

    pub fn custom_token_uri(e: &Env, token_id: u32) -> String {
        bump_instance_ttl(e);
        let key = DataKey::TokenUri(token_id);
        e.storage()
            .persistent()
            .get(&key)
            .inspect(|_| {
                e.storage().persistent().extend_ttl(
                    &key,
                    STORAGE_TTL_THRESHOLD,
                    STORAGE_EXTEND_AMOUNT,
                );
            })
            .unwrap_or_else(|| Base::token_uri(e, token_id))
    }

    /// Permissionlessly renew the contract instance and its configuration.
    ///
    /// Scalable persistent records are renewed separately when they are read.
    pub fn extend_instance_ttl(e: &Env) {
        bump_instance_ttl(e);
    }
}

#[contractimpl(contracttrait)]
impl NonFungibleToken for CommunityNft {
    type ContractType = NonFungibleVotes;
}

#[contractimpl(contracttrait)]
impl Votes for CommunityNft {}

#[contractimpl(contracttrait)]
impl Ownable for CommunityNft {}
