use std::path::Path;
use crate::db::{repository::upsert_dataset_tx, Database};
use crate::error::FkaResult;
use crate::models::KnowledgeDataset;

/// Imports a structured JSON dataset (vanilla seed, `--dump-data`, or `fka-exporter` output)
/// inside a single atomic SQLite transaction so a failure never leaves partial state.
pub fn import_json_file(db: &Database, profile_id: &str, json_path: &Path) -> FkaResult<usize> {
    let raw = std::fs::read_to_string(json_path)?;
    let ds: KnowledgeDataset = serde_json::from_str(&raw)?;
    let count = ds.items.len() + ds.fluids.len() + ds.recipes.len() + ds.technologies.len() + ds.buildings.len();

    let mut conn = db.conn.lock().unwrap();
    let tx = conn.transaction()?;
    upsert_dataset_tx(&tx, profile_id, &ds)?;
    tx.execute(
        "INSERT INTO import_logs (profile_id, source, status, summary, created_at)
         VALUES (?1, ?2, 'ok', ?3, ?4)",
        rusqlite::params![
            profile_id,
            json_path.to_string_lossy().to_string(),
            format!("Imported {} entities", count),
            chrono::Utc::now().to_rfc3339()
        ],
    )?;
    tx.commit()?;
    Ok(count)
}
