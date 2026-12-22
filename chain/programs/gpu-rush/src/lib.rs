use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::vrf,
    vrf::{
        consts::{program_identity_pubkey, scoped_vrf_identity_const, DEFAULT_QUEUE},
        instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
        types::SerializableAccountMeta,
    },
};
use solana_sha256_hasher::hashv;

declare_id!("9xu6CtfVzaycKTx7EmP8XkzgWdbhjDdPgnnfgcc2ZUc6");
pub const SERVER: Pubkey = pubkey!("9CLXCN3xjybJonqerRR1mA3a6K42qYCNYPhcr7JviuTH");
pub const ROUND: &[u8] = b"round";
const IDENTITY: Pubkey = program_identity_pubkey(&ID);
const ORACLE_SIGNER: Pubkey = Pubkey::new_from_array(scoped_vrf_identity_const(&ID).0);

#[program]
pub mod gpu_rush {
    use super::*;

    pub fn request(ctx: Context<Request>, round_id: [u8; 16], nonce: [u8; 16]) -> Result<()> {
        let round = &mut ctx.accounts.round;
        round.id = round_id;
        round.queue = ctx.accounts.oracle_queue.key();
        round.phase = Phase::Pending;

        let ix = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: ctx.accounts.server.key(),
                oracle_queue: round.queue,
                callback_program_id: ID,
                callback_discriminator: instruction::Consume::DISCRIMINATOR.to_vec(),
                caller_seed: hashv(&[b"gpu-rush/request/v1", &round_id, &nonce]).to_bytes(),
                callback_args: Some(round_id.to_vec()),
                accounts_metas: Some(vec![SerializableAccountMeta {
                    pubkey: round.key(),
                    is_writable: true,
                    is_signer: false,
                }]),
            },
            IDENTITY,
        );
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.server.to_account_info(), &ix)?;
        Ok(())
    }

    pub fn consume(ctx: Context<Consume>, randomness: [u8; 32], round_id: [u8; 16]) -> Result<()> {
        let round = &mut ctx.accounts.round;
        require!(round.phase == Phase::Pending, GameError::NotPending);
        require!(
            round.id == round_id && round.queue == DEFAULT_QUEUE,
            GameError::WrongRequest
        );
        round.seed = hashv(&[b"gpu-rush/seed/v1", &round_id, &randomness]).to_bytes();
        round.phase = Phase::Ready;
        Ok(())
    }

    pub fn settle(
        ctx: Context<Settle>,
        round_id: [u8; 16],
        player_score: u32,
        bot_score: u32,
        digest: [u8; 32],
    ) -> Result<()> {
        let round = &mut ctx.accounts.round;
        require!(round.id == round_id, GameError::WrongRequest);
        require!(round.phase == Phase::Ready, GameError::NotReady);
        round.player_score = player_score;
        round.bot_score = bot_score;
        round.digest = digest;
        round.phase = Phase::Settled;
        Ok(())
    }
}

#[vrf]
#[derive(Accounts)]
#[instruction(round_id: [u8; 16])]
pub struct Request<'info> {
    #[account(mut, address = SERVER)]
    pub server: Signer<'info>,
    #[account(init, payer = server, space = 8 + Round::INIT_SPACE, seeds = [ROUND, &round_id], bump)]
    pub round: Account<'info, Round>,
    /// CHECK: Only MagicBlock's base-layer queue is permitted.
    #[account(mut, address = DEFAULT_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[derive(Accounts)]
#[instruction(randomness: [u8; 32], round_id: [u8; 16])]
pub struct Consume<'info> {
    #[account(address = ORACLE_SIGNER)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut, seeds = [ROUND, &round_id], bump)]
    pub round: Account<'info, Round>,
}

#[derive(Accounts)]
#[instruction(round_id: [u8; 16])]
pub struct Settle<'info> {
    #[account(address = SERVER)]
    pub server: Signer<'info>,
    #[account(mut, seeds = [ROUND, &round_id], bump)]
    pub round: Account<'info, Round>,
}

#[account]
#[derive(InitSpace)]
pub struct Round {
    pub id: [u8; 16],
    pub queue: Pubkey,
    pub phase: Phase,
    pub seed: [u8; 32],
    pub player_score: u32,
    pub bot_score: u32,
    pub digest: [u8; 32],
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, PartialEq, Eq, Debug)]
pub enum Phase {
    Pending,
    Ready,
    Settled,
}

#[error_code]
pub enum GameError {
    #[msg("This round already received its randomness")]
    NotPending,
    #[msg("The callback does not match the request")]
    WrongRequest,
    #[msg("Only an unscored round with a verified seed can settle")]
    NotReady,
}
