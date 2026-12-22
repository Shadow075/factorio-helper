use tauri::State;
use crate::ai::{ask_assistant, AiAnswer};
use crate::compare::compare_profiles;
use crate::db::{repository::list_profiles, snapshots, Database};
use crate::error::FkaResult;
use crate::graph::build_production_graph;
use crate::mod_manager::{detect_factorio_paths, fetch_mod_portal_info};
use crate::models::*;
use crate::planner::calculate_production;
use crate::search::{reverse_search, universal_search};
use std::collections::HashMap;
use std::path::PathBuf;

pub struct AppState {
    pub db: Database,
    pub backup_dir: PathBuf,
}

#[tauri::command]
pub fn get_profiles(state: State<'_, AppState>) -> FkaResult<Vec<ProfileRecord>> {
    let conn = state.db.conn.lock().unwrap();
    list_profiles(&conn)
}

#[tauri::command]
pub fn switch_profile(state: State<'_, AppState>, profile_id: String) -> FkaResult<()> {
    let conn = state.db.conn.lock().unwrap();
    conn.execute("UPDATE profiles SET is_active = 0", [])?;
    conn.execute("UPDATE profiles SET is_active = 1 WHERE id = ?1", [&profile_id])?;
    Ok(())
}

#[tauri::command]
pub fn search_entities(
    state: State<'_, AppState>,
    profile_id: String,
    query: String,
    entity_type: Option<String>,
    limit: Option<i64>,
) -> FkaResult<Vec<SearchHit>> {
    let conn = state.db.conn.lock().unwrap();
    universal_search(&conn, &profile_id, &query, entity_type.as_deref(), limit.unwrap_or(50))
}

#[tauri::command]
pub fn reverse_search_cmd(
    state: State<'_, AppState>,
    profile_id: String,
    mode: String,
    value: String,
) -> FkaResult<Vec<SearchHit>> {
    let conn = state.db.conn.lock().unwrap();
    reverse_search(&conn, &profile_id, &mode, &value)
}

#[tauri::command]
pub fn get_production_graph(
    state: State<'_, AppState>,
    profile_id: String,
    root_id: String,
    direction: String,
    max_depth: i32,
    recipe_overrides: HashMap<String, String>,
) -> FkaResult<ProductionGraph> {
    let conn = state.db.conn.lock().unwrap();
    build_production_graph(&conn, &profile_id, &root_id, &direction, max_depth, &recipe_overrides)
}

#[tauri::command]
pub fn plan_production(state: State<'_, AppState>, request: PlannerRequest) -> FkaResult<PlannerResult> {
    let conn = state.db.conn.lock().unwrap();
    calculate_production(&conn, &request)
}

#[tauri::command]
pub fn compare_mod_profiles(
    state: State<'_, AppState>,
    left_id: String,
    right_id: String,
) -> FkaResult<ProfileDiff> {
    let conn = state.db.conn.lock().unwrap();
    compare_profiles(&conn, &left_id, &right_id)
}

#[tauri::command]
pub fn detect_factorio_cmd() -> (Option<String>, Option<String>) {
    let (d, m) = detect_factorio_paths();
    (d.map(|p| p.to_string_lossy().to_string()), m.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn mod_portal_lookup(mod_name: String, offline_mode: bool) -> FkaResult<serde_json::Value> {
    fetch_mod_portal_info(&mod_name, offline_mode)
}

#[tauri::command]
pub fn create_db_snapshot(
    state: State<'_, AppState>,
    profile_id: String,
    label: String,
    reason: String,
) -> FkaResult<snapshots::SnapshotRecord> {
    snapshots::create_snapshot(&state.db, &state.backup_dir, &profile_id, &label, &reason)
}

#[tauri::command]
pub fn list_db_snapshots(state: State<'_, AppState>) -> FkaResult<Vec<snapshots::SnapshotRecord>> {
    snapshots::list_snapshots(&state.db)
}

#[tauri::command]
pub fn rollback_db_snapshot(state: State<'_, AppState>, snapshot_id: String) -> FkaResult<()> {
    snapshots::rollback_snapshot(&state.db, &snapshot_id)
}

#[tauri::command]
pub fn check_db_integrity(state: State<'_, AppState>) -> FkaResult<String> {
    state.db.integrity_check()
}

#[tauri::command]
pub fn ask_ai(
    state: State<'_, AppState>,
    profile_id: String,
    question: String,
    ollama_url: String,
    model: String,
) -> FkaResult<AiAnswer> {
    ask_assistant(&state.db, &profile_id, &question, &ollama_url, &model)
}
