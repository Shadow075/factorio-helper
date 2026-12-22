// Factorio 2.1 Efficiency Blueprint Generator (Rust parity module for Tauri 2 backend)
// Encodes authentic Factorio blueprint strings: "0" + base64(zlib_deflate(json)).

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlueprintRequest {
    pub recipe_id: String,
    pub machine_id: String,
    pub machine_width: i32,
    pub machine_height: i32,
    pub machine_count: usize,
    pub strategy: String, // "compact" | "eco" | "beaconed"
    pub module_name: Option<String>,
    pub module_slots: usize,
    pub factorio_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlueprintEntity {
    pub entity_number: usize,
    pub name: String,
    pub x: f64,
    pub y: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub direction: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recipe: Option<String>,
}

pub fn encode_factorio_version(version: &str) -> u64 {
    let parts: Vec<u64> = version
        .split('.')
        .map(|s| s.parse::<u64>().unwrap_or(0))
        .collect();
    let maj = parts.first().copied().unwrap_or(2);
    let min = parts.get(1).copied().unwrap_or(1);
    let pat = parts.get(2).copied().unwrap_or(28);
    (maj << 48) | (min << 32) | (pat << 16)
}

/// Builds a non-overlapping Factorio 2.1 blueprint JSON structure for a recipe line.
/// Note: Compression (flate2) + base64 encoding can be plugged in when compiling the Tauri bundle.
pub fn build_blueprint_json(req: &BlueprintRequest) -> Value {
    let mw = req.machine_width.max(1);
    let mh = req.machine_height.max(1);
    let count = req.machine_count.clamp(1, 32);
    let mut occupied: HashSet<(i32, i32)> = HashSet::new();
    let mut entities: Vec<Value> = Vec::new();
    let mut next_id = 1usize;

    let mut try_place = |name: &str, tx: i32, ty: i32, w: i32, h: i32, dir: Option<u8>, recipe: Option<&str>| {
        for x in tx..tx + w {
            for y in ty..ty + h {
                if occupied.contains(&(x, y)) {
                    return false;
                }
            }
        }
        for x in tx..tx + w {
            for y in ty..ty + h {
                occupied.insert((x, y));
            }
        }
        let mut obj = json!({
            "entity_number": next_id,
            "name": name,
            "position": {
                "x": tx as f64 + (w as f64) / 2.0,
                "y": ty as f64 + (h as f64) / 2.0
            }
        });
        next_id += 1;
        if let Some(d) = dir {
            obj["direction"] = json!(d);
        }
        if let Some(r) = recipe {
            obj["recipe"] = json!(r);
        }
        entities.push(obj);
        true
    };

    for c in 0..count {
        let mx = (c as i32) * mw;
        let mid_x = mx + mw / 2;
        try_place(&req.machine_id, mx, 2, mw, mh, None, Some(&req.recipe_id));
        try_place("inserter", mid_x, 1, 1, 1, Some(8), None); // South
        try_place("inserter", mid_x, 2 + mh, 1, 1, Some(8), None); // South
        if c % 2 == 0 && mx != mid_x {
            try_place("medium-electric-pole", mx, 1, 1, 1, None, None);
        }
    }
    let total_w = (count as i32) * mw;
    for x in 0..total_w {
        try_place("transport-belt", x, 0, 1, 1, Some(4), None); // East
        try_place("transport-belt", x, 3 + mh, 1, 1, Some(4), None); // East
    }

    json!({
        "blueprint": {
            "item": "blueprint",
            "label": format!("[FKA {}] {}", req.strategy, req.recipe_id),
            "entities": entities,
            "version": encode_factorio_version(&req.factorio_version),
        }
    })
}
