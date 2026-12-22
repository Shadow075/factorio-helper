pub mod migrations;
pub mod repository;
pub mod snapshots;

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use rusqlite::Connection;
use crate::error::FkaResult;

pub struct Database {
    pub path: PathBuf,
    pub conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> FkaResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        migrations::run_migrations(&conn)?;
        Ok(Self {
            path: path.to_path_buf(),
            conn: Mutex::new(conn),
        })
    }

    pub fn open_in_memory() -> FkaResult<Self> {
        let conn = Connection::open_in_memory()?;
        migrations::run_migrations(&conn)?;
        Ok(Self {
            path: PathBuf::from(":memory:"),
            conn: Mutex::new(conn),
        })
    }

    pub fn integrity_check(&self) -> FkaResult<String> {
        let conn = self.conn.lock().unwrap();
        let status: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        Ok(status)
    }

    pub fn backup_to(&self, dest: &Path) -> FkaResult<()> {
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let src = self.conn.lock().unwrap();
        let mut dst = Connection::open(dest)?;
        let backup = rusqlite::backup::Backup::new(&src, &mut dst)?;
        backup.run_to_completion(100, std::time::Duration::from_millis(10), None)?;
        Ok(())
    }

    pub fn restore_from(&self, backup_path: &Path) -> FkaResult<()> {
        let src = Connection::open(backup_path)?;
        let mut dst = self.conn.lock().unwrap();
        let backup = rusqlite::backup::Backup::new(&src, &mut dst)?;
        backup.run_to_completion(100, std::time::Duration::from_millis(10), None)?;
        Ok(())
    }
}
