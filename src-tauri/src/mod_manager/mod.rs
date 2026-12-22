use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zip::ZipArchive;
use crate::error::{FkaError, FkaResult};

const MAX_ENTRY_BYTES: u64 = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModInfoJson {
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub factorio_version: String,
    #[serde(default)]
    pub homepage: String,
    #[serde(default)]
    pub dependencies: Vec<String>,
}

/// Validates a ZIP entry path strictly against Zip Slip / path traversal attacks.
pub fn is_safe_archive_path(entry_name: &str) -> bool {
    let normalized = entry_name.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains("..") {
        return false;
    }
    if normalized.len() >= 2 && normalized.as_bytes()[1] == b':' {
        return false;
    }
    true
}

/// Detects Factorio installation directories on Windows.
pub fn detect_factorio_paths() -> (Option<PathBuf>, Option<PathBuf>) {
    let data_candidates = [
        std::env::var("FACTORIO_DATA_PATH").ok().map(PathBuf::from),
        Some(PathBuf::from("M:/steam/steamapps/common/Factorio/data")),
        Some(PathBuf::from("C:/Program Files (x86)/Steam/steamapps/common/Factorio/data")),
        Some(PathBuf::from("C:/Program Files/Factorio/data")),
        Some(PathBuf::from("D:/SteamLibrary/steamapps/common/Factorio/data")),
    ];
    let mods_candidates = [
        std::env::var("FACTORIO_MODS_PATH").ok().map(PathBuf::from),
        std::env::var("APPDATA").ok().map(|a| PathBuf::from(a).join("Factorio/mods")),
    ];
    let data_dir = data_candidates.into_iter().flatten().find(|p| p.exists());
    let mods_dir = mods_candidates.into_iter().flatten().find(|p| p.exists());
    (data_dir, mods_dir)
}

/// Safely reads info.json and computes deterministic SHA-256 fingerprint from a mod ZIP.
pub fn inspect_mod_zip(zip_path: &Path) -> FkaResult<(ModInfoJson, String, u64)> {
    let file = std::fs::File::open(zip_path)?;
    let meta = file.metadata()?;
    let mut hasher = Sha256::new();
    hasher.update(meta.len().to_le_bytes());
    let mut archive = ZipArchive::new(file)?;
    let mut total_read = 0u64;

    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        if !is_safe_archive_path(entry.name()) {
            return Err(FkaError::Security(format!("Zip Slip path blocked: {}", entry.name())));
        }
        if entry.name().ends_with("/info.json") || entry.name() == "info.json" {
            if entry.size() > MAX_ENTRY_BYTES {
                return Err(FkaError::Security("info.json exceeds maximum allowed size".into()));
            }
            total_read += entry.size();
            if total_read > MAX_TOTAL_BYTES {
                return Err(FkaError::Security("Archive exceeds decompression limit".into()));
            }
            let mut buf = String::new();
            entry.take(MAX_ENTRY_BYTES).read_to_string(&mut buf)?;
            let info: ModInfoJson = serde_json::from_str(&buf)?;
            hasher.update(buf.as_bytes());
            return Ok((info, hex::encode(&hasher.finalize()[..8]), meta.len()));
        }
    }
    Err(FkaError::NotFound("info.json not found in archive".into()))
}

/// Parses Factorio dependency expressions: `"base >= 2.0.0"`, `"(?) space-age"`, `"! conflict"`.
pub fn analyze_dependencies(
    deps: &[String],
    installed: &HashMap<String, String>,
) -> (Vec<String>, Vec<String>, Vec<String>) {
    let mut missing = Vec::new();
    let mut conflicts = Vec::new();
    let mut incompatible = Vec::new();
    let re = regex::Regex::new(r"^([!?~+]|\(\?\))?\s*([A-Za-z0-9 _-]+?)(?:\s*(>=|>|<=|<|=)\s*(\d+(?:\.\d+)*))?$").unwrap();

    for dep in deps {
        let trimmed = dep.trim();
        if let Some(caps) = re.captures(trimmed) {
            let prefix = caps.get(1).map(|m| m.as_str()).unwrap_or("");
            let name = caps.get(2).map(|m| m.as_str().trim()).unwrap_or("");
            let op = caps.get(3).map(|m| m.as_str());
            let ver = caps.get(4).map(|m| m.as_str());

            if prefix == "!" {
                if installed.contains_key(name) {
                    incompatible.push(name.to_string());
                }
                continue;
            }
            let is_optional = prefix == "?" || prefix == "(?)";
            match installed.get(name) {
                None if !is_optional && name != "base" => missing.push(trimmed.to_string()),
                Some(inst_ver) if op.is_some() && ver.is_some() => {
                    if let (Ok(iv), Ok(rv)) = (parse_loose_semver(inst_ver), parse_loose_semver(ver.unwrap())) {
                        let ok = match op.unwrap() {
                            ">=" => iv >= rv,
                            ">" => iv > rv,
                            "<=" => iv <= rv,
                            "<" => iv < rv,
                            "=" => iv == rv,
                            _ => true,
                        };
                        if !ok {
                            conflicts.push(format!("{} (installed {})", trimmed, inst_ver));
                        }
                    }
                }
                _ => {}
            }
        }
    }
    (missing, conflicts, incompatible)
}

fn parse_loose_semver(s: &str) -> Result<semver::Version, semver::Error> {
    let parts: Vec<&str> = s.split('.').collect();
    let normalized = match parts.len() {
        1 => format!("{}.0.0", parts[0]),
        2 => format!("{}.{}.0", parts[0], parts[1]),
        _ => format!("{}.{}.{}", parts[0], parts[1], parts[2]),
    };
    semver::Version::parse(&normalized)
}

/// Fetches mod metadata from the official Factorio Mod Portal when ONLINE mode is enabled.
pub fn fetch_mod_portal_info(mod_name: &str, offline_mode: bool) -> FkaResult<serde_json::Value> {
    if offline_mode {
        return Err(FkaError::Offline("Cannot query Factorio Mod Portal in Offline mode".into()));
    }
    let url = format!("https://mods.factorio.com/api/mods/{}/full", mod_name);
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| FkaError::Network(e.to_string()))?;
    let resp = client.get(&url).send().map_err(|e| FkaError::Network(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(FkaError::Network(format!("Portal returned HTTP {}", resp.status())));
    }
    resp.json::<serde_json::Value>().map_err(|e| FkaError::Network(e.to_string()))
}
