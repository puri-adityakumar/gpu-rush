use anchor_lang::{
    prelude::*,
    solana_program::{entrypoint::ProgramResult, instruction::Instruction},
    system_program, InstructionData,
};
use ephemeral_rollups_sdk::vrf::{
    compat::slot_hashes,
    consts::{
        program_identity_pubkey, scoped_vrf_identity_const, DEFAULT_QUEUE, VRF_PROGRAM_ID,
        VRF_PROGRAM_IDENTITY,
    },
    types::RequestRandomness,
};
use gpu_rush::{entry, instruction, Phase, Round, ID, ROUND, SERVER};
use solana_sha256_hasher::hashv;
use solana_sysvar::program_stubs::{set_syscall_stubs, SyscallStubs};
use std::sync::{Arc, Mutex};

const UUID: [u8; 16] = [1; 16];
const NONCE: [u8; 16] = [2; 16];
const RANDOMNESS: [u8; 32] = [3; 32];
const DIGEST: [u8; 32] = [4; 32];
const SIZE: usize = 8 + Round::INIT_SPACE;

fn round_key() -> Pubkey {
    Pubkey::find_program_address(&[ROUND, &UUID], &ID).0
}

#[derive(Default, Clone)]
struct LocalRuntime(Arc<Mutex<Vec<Instruction>>>);

impl SyscallStubs for LocalRuntime {
    fn sol_get_rent_sysvar(&self, output: *mut u8) -> u64 {
        unsafe { output.cast::<Rent>().write_unaligned(Rent::default()) };
        0
    }

    fn sol_invoke_signed(
        &self,
        ix: &Instruction,
        accounts: &[AccountInfo],
        seeds: &[&[&[u8]]],
    ) -> ProgramResult {
        let signer = Pubkey::create_program_address(seeds[0], &ID).unwrap();
        assert_eq!(ix.accounts[1].pubkey, signer);
        assert!(ix.accounts[1].is_signer);
        if ix.program_id == system_program::ID {
            assert_eq!(signer, round_key());
            **accounts[1].try_borrow_mut_lamports()? = Rent::default().minimum_balance(SIZE);
        } else {
            assert_eq!(ix.program_id, VRF_PROGRAM_ID);
            assert_eq!(signer, program_identity_pubkey(&ID));
            assert_eq!(ix.accounts[0].pubkey, SERVER);
            assert_eq!(ix.accounts[2].pubkey, DEFAULT_QUEUE);
            self.0.lock().unwrap().push(ix.clone());
        }
        Ok(())
    }
}

fn request(data: &mut [u8], payer: Pubkey, signed: bool, queue: Pubkey) -> ProgramResult {
    let mut server_balance = 1_000_000_000;
    let mut round_balance = 0;
    let round = round_key();
    let identity = program_identity_pubkey(&ID);
    let mut balances = [0; 5];
    let [a, b, c, d, e] = &mut balances;
    let ix = instruction::Request {
        round_id: UUID,
        nonce: NONCE,
    }
    .data();
    let accounts = [
        AccountInfo::new(
            &payer,
            signed,
            true,
            &mut server_balance,
            &mut [],
            &system_program::ID,
            false,
        ),
        AccountInfo::new(&round, false, true, &mut round_balance, data, &ID, false),
        AccountInfo::new(&queue, false, true, a, &mut [], &VRF_PROGRAM_ID, false),
        AccountInfo::new(
            &identity,
            false,
            false,
            b,
            &mut [],
            &system_program::ID,
            false,
        ),
        AccountInfo::new(
            &VRF_PROGRAM_ID,
            false,
            false,
            c,
            &mut [],
            &system_program::ID,
            true,
        ),
        AccountInfo::new(
            &slot_hashes::ID,
            false,
            false,
            d,
            &mut [],
            &system_program::ID,
            false,
        ),
        AccountInfo::new(
            &system_program::ID,
            false,
            false,
            e,
            &mut [],
            &system_program::ID,
            true,
        ),
    ];
    entry(&ID, &accounts, &ix)
}

fn invoke(data: &mut [u8], key: Pubkey, signed: bool, ix: Vec<u8>) -> ProgramResult {
    let round = round_key();
    let mut signer_balance = 1;
    let mut round_balance = Rent::default().minimum_balance(SIZE);
    let accounts = [
        AccountInfo::new(
            &key,
            signed,
            false,
            &mut signer_balance,
            &mut [],
            &system_program::ID,
            false,
        ),
        AccountInfo::new(&round, false, true, &mut round_balance, data, &ID, false),
    ];
    entry(&ID, &accounts, &ix)
}

fn consume(round_id: [u8; 16]) -> Vec<u8> {
    instruction::Consume {
        randomness: RANDOMNESS,
        round_id,
    }
    .data()
}

fn settle(round_id: [u8; 16]) -> Vec<u8> {
    instruction::Settle {
        round_id,
        player_score: 277,
        bot_score: 267,
        digest: DIGEST,
    }
    .data()
}

fn decode(data: &[u8]) -> Round {
    Round::try_deserialize(&mut &data[..]).unwrap()
}

#[test]
fn node_interface_matches_program() {
    let abi: serde_json::Value =
        serde_json::from_str(include_str!("../../../interface.json")).unwrap();
    assert_eq!(abi["program"], ID.to_string());
    assert_eq!(abi["server"], SERVER.to_string());
    assert_eq!(abi["queue"], DEFAULT_QUEUE.to_string());
    assert_eq!(abi["vrf"], VRF_PROGRAM_ID.to_string());
    assert_eq!(abi["size"], SIZE);
    assert_eq!(
        abi["request"],
        serde_json::json!(instruction::Request::DISCRIMINATOR)
    );
    assert_eq!(
        abi["settle"],
        serde_json::json!(instruction::Settle::DISCRIMINATOR)
    );
    assert_eq!(abi["round"], serde_json::json!(Round::DISCRIMINATOR));

    let ix = settle(UUID);
    assert_eq!(&ix[8..24], &UUID);
    assert_eq!(&ix[24..32], &[21, 1, 0, 0, 11, 1, 0, 0]);
    assert_eq!(&ix[32..], &DIGEST);
    let mut data = Vec::new();
    Round {
        id: UUID,
        queue: DEFAULT_QUEUE,
        phase: Phase::Ready,
        seed: RANDOMNESS,
        player_score: 0,
        bot_score: 0,
        digest: [0; 32],
    }
    .try_serialize(&mut data)
    .unwrap();
    assert_eq!(data.len(), SIZE);
    assert_eq!(&data[8..24], &UUID);
    assert_eq!(&data[24..56], DEFAULT_QUEUE.as_ref());
    assert_eq!(data[56], 1);
    assert_eq!(&data[57..89], &RANDOMNESS);
}

#[test]
fn native_request_callback_and_settlement() {
    let runtime = LocalRuntime::default();
    let old = set_syscall_stubs(Box::new(runtime.clone()));
    let mut data = [0; SIZE];
    let outsider = Pubkey::new_unique();
    assert!(request(&mut data, outsider, true, DEFAULT_QUEUE).is_err());
    assert!(request(&mut data, SERVER, false, DEFAULT_QUEUE).is_err());
    assert!(request(&mut data, SERVER, true, outsider).is_err());
    assert!(runtime.0.lock().unwrap().is_empty());
    request(&mut data, SERVER, true, DEFAULT_QUEUE).unwrap();
    set_syscall_stubs(old);
    let requests = runtime.0.lock().unwrap();
    assert_eq!(requests.len(), 1);
    let ix = &requests[0];
    assert_eq!(ix.data[0], 10);
    let payload = RequestRandomness::try_from_slice(&ix.data[8..]).unwrap();
    assert_eq!(payload.callback_program_id, ID);
    assert_eq!(
        payload.callback_discriminator,
        instruction::Consume::DISCRIMINATOR
    );
    assert_eq!(payload.callback_args, UUID);
    assert_eq!(
        payload.caller_seed,
        hashv(&[b"gpu-rush/request/v1", &UUID, &NONCE]).to_bytes()
    );
    assert_eq!(payload.callback_accounts_metas.len(), 1);
    let meta = &payload.callback_accounts_metas[0];
    assert_eq!(meta.pubkey, round_key());
    assert!(meta.is_writable && !meta.is_signer);
    assert_eq!(decode(&data).phase, Phase::Pending);
    let pending = data;
    let scoped = Pubkey::new_from_array(scoped_vrf_identity_const(&ID).0);
    assert!(invoke(&mut data, SERVER, true, settle(UUID)).is_err());
    assert!(invoke(&mut data, outsider, true, consume(UUID)).is_err());
    assert!(invoke(&mut data, VRF_PROGRAM_IDENTITY, true, consume(UUID)).is_err());
    assert!(invoke(&mut data, scoped, false, consume(UUID)).is_err());
    assert!(invoke(&mut data, scoped, true, consume([5; 16])).is_err());
    assert_eq!(data, pending);
    invoke(&mut data, scoped, true, consume(UUID)).unwrap();
    let ready = data;
    let round = decode(&ready);
    assert_eq!(round.phase, Phase::Ready);
    assert_eq!(
        round.seed,
        hashv(&[b"gpu-rush/seed/v1", &UUID, &RANDOMNESS]).to_bytes()
    );
    assert!(invoke(&mut data, scoped, true, consume(UUID)).is_err());
    assert!(invoke(&mut data, outsider, true, settle(UUID)).is_err());
    assert!(invoke(&mut data, SERVER, false, settle(UUID)).is_err());
    assert!(invoke(&mut data, SERVER, true, settle([5; 16])).is_err());
    assert_eq!(data, ready);
    invoke(&mut data, SERVER, true, settle(UUID)).unwrap();
    let settled = decode(&data);
    assert_eq!(settled.phase, Phase::Settled);
    assert_eq!(settled.id, UUID);
    assert_eq!(settled.seed, round.seed);
    assert_eq!((settled.player_score, settled.bot_score), (277, 267));
    assert_eq!(settled.digest, DIGEST);
    assert!(invoke(&mut data, SERVER, true, settle(UUID)).is_err());
    assert!(invoke(&mut data, scoped, true, consume(UUID)).is_err());
}
