use anchor_lang::{Discriminator, Space};
use ephemeral_rollups_sdk::vrf::consts::{DEFAULT_QUEUE, VRF_PROGRAM_ID};
use gpu_rush::{instruction, Round, ID, SERVER};
use serde_json::json;

fn main() {
    let interface = json!({
        "program": ID.to_string(),
        "server": SERVER.to_string(),
        "queue": DEFAULT_QUEUE.to_string(),
        "vrf": VRF_PROGRAM_ID.to_string(),
        "request": instruction::Request::DISCRIMINATOR,
        "settle": instruction::Settle::DISCRIMINATOR,
        "round": Round::DISCRIMINATOR,
        "size": Round::DISCRIMINATOR.len() + Round::INIT_SPACE,
    });
    println!("{}", serde_json::to_string_pretty(&interface).unwrap());
}
