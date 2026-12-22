pub mod ai;
pub mod blueprint;
pub mod commands;
pub mod compare;
pub mod db;
pub mod error;
pub mod graph;
pub mod importer;
pub mod lua_parser;
pub mod mod_manager;
pub mod models;
pub mod planner;
pub mod search;

use std::path::PathBuf;
use commands::AppState;
use db::{repository::ensure_default_profile, Database};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let data_dir = std::env::current_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("data");
    let db_path = data_dir.join("fka.sqlite");
    let backup_dir = data_dir.join("backups");

    let db = Database::open(&db_path).expect("Failed to open SQLite knowledge base");
    {
        let conn = db.conn.lock().unwrap();
        let _ = ensure_default_profile(&conn, "2.1.28");
    }

    let state = AppState { db, backup_dir };

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_profiles,
            commands::switch_profile,
            commands::search_entities,
            commands::reverse_search_cmd,
            commands::get_production_graph,
            commands::plan_production,
            commands::compare_mod_profiles,
            commands::detect_factorio_cmd,
            commands::mod_portal_lookup,
            commands::create_db_snapshot,
            commands::list_db_snapshots,
            commands::rollback_db_snapshot,
            commands::check_db_integrity,
            commands::ask_ai,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Factorio Knowledge Assistant");
}
