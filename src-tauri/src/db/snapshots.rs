use std::path::Path;
use rusqlite::params;
use sha2::{Digest, Sha256};
use crate::db::Database;
use crate::error::{FkaError, FkaResult};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SnapshotRecord {
    pub id: String,
    pub profile_id: String,
    pub label: String,
    pub reason: String,
    pub backup_path: String,
    pub checksum: String,
    pub created_at: String,
}

pub fn create_snapshot(
    db: &Database,
    backup_dir: &Path,
    profile_id: &str,
    label: &str,
    reason: &str,
) -> FkaResult<SnapshotRecord> {
    std::fs::create_dir_all(backup_dir)?;
    let id = uuid::Uuid::new_v4().to_string();
    let dest = backup_dir.join(format!("snapshot-{}.sqlite", id));
    db.backup_to(&dest)?;
    let bytes = std::fs::read(&dest)?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let checksum = hex::encode(hasher.finalize());
    let created_at = chrono::Utc::now().to_rfc3339();

    let rec = SnapshotRecord {
        id: id.clone(),
        profile_id: profile_id.to_string(),
        label: label.to_string(),
        reason: reason.to_string(),
        backup_path: dest.to_string_lossy().to_string(),
        checksum: checksum.clone(),
        created_at: created_at.clone(),
    };
    let conn = db.conn.lock().unwrap();
    conn.execute(
        "INSERT INTO snapshots (id, profile_id, label, reason, backup_path, checksum, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![rec.id, rec.profile_id, rec.label, rec.reason, rec.backup_path, rec.checksum, rec.created_at],
    )?;
    Ok(rec)
}

pub fn list_snapshots(db: &Database) -> FkaResult<Vec<SnapshotRecord>> {
    let conn = db.conn.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, profile_id, label, reason, backup_path, checksum, created_at
         FROM snapshots ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SnapshotRecord {
            id: r.get(0)?,
            profile_id: r.get(1)?,
            label: r.get(2)?,
            reason: r.get(3)?,
            backup_path: r.get(4)?,
            checksum: r.get(5)?,
            created_at: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

pub fn rollback_snapshot(db: &Database, snapshot_id: &str) -> FkaResult<()> {
    let backup_path: String = {
        let conn = db.conn.lock().unwrap();
        conn.query_row(
            "SELECT backup_path FROM snapshots WHERE id = ?1",
            [snapshot_id],
            |r| r.get(0),
        )
        .map_err(|_| FkaError::NotFound(format!("Snapshot {} not found", snapshot_id)))?
    };
    let path = Path::new(&backup_path);
    if !path.exists() {
        return Err(FkaError::NotFound(format!("Backup file missing: {}", backup_path)));
    }
    db.restore_from(path)
}
