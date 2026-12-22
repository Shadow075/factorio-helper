use rusqlite::Connection;
use crate::error::FkaResult;

pub const SCHEMA_VERSION: i64 = 1;

pub fn run_migrations(conn: &Connection) -> FkaResult<()> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;

        CREATE TABLE IF NOT EXISTS schema_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS profiles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            factorio_version TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 0,
            last_import_at TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mods (
            profile_id TEXT NOT NULL,
            name TEXT NOT NULL,
            version TEXT NOT NULL,
            title TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            factorio_version TEXT NOT NULL DEFAULT '2.1',
            homepage TEXT NOT NULL DEFAULT '',
            dependencies_json TEXT NOT NULL DEFAULT '[]',
            enabled INTEGER NOT NULL DEFAULT 1,
            installed INTEGER NOT NULL DEFAULT 1,
            imported INTEGER NOT NULL DEFAULT 0,
            archive_path TEXT,
            file_size INTEGER NOT NULL DEFAULT 0,
            fingerprint TEXT NOT NULL DEFAULT '',
            is_asset_pack INTEGER NOT NULL DEFAULT 0,
            extracted_counts_json TEXT NOT NULL DEFAULT '{}',
            PRIMARY KEY (profile_id, name),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS items (
            profile_id TEXT NOT NULL,
            id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            name_en TEXT NOT NULL,
            name_ru TEXT NOT NULL,
            description_en TEXT NOT NULL DEFAULT '',
            description_ru TEXT NOT NULL DEFAULT '',
            icon TEXT,
            category TEXT NOT NULL DEFAULT 'other',
            order_str TEXT NOT NULL DEFAULT '',
            source_mod TEXT NOT NULL,
            stack_size INTEGER NOT NULL DEFAULT 1,
            fuel_value TEXT,
            fuel_category TEXT,
            place_result TEXT,
            weight REAL,
            hidden INTEGER NOT NULL DEFAULT 0,
            properties_json TEXT NOT NULL DEFAULT '{}',
            PRIMARY KEY (profile_id, id),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS fluids (
            profile_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name_en TEXT NOT NULL,
            name_ru TEXT NOT NULL,
            description_en TEXT NOT NULL DEFAULT '',
            description_ru TEXT NOT NULL DEFAULT '',
            icon TEXT,
            subgroup TEXT NOT NULL DEFAULT 'fluid',
            source_mod TEXT NOT NULL,
            default_temperature REAL NOT NULL DEFAULT 15,
            max_temperature REAL NOT NULL DEFAULT 100,
            heat_capacity TEXT,
            fuel_value TEXT,
            base_color TEXT,
            flow_color TEXT,
            auto_barrel INTEGER NOT NULL DEFAULT 1,
            hidden INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (profile_id, id),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS recipes (
            profile_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name_en TEXT NOT NULL,
            name_ru TEXT NOT NULL,
            description_en TEXT NOT NULL DEFAULT '',
            description_ru TEXT NOT NULL DEFAULT '',
            icon TEXT,
            category TEXT NOT NULL DEFAULT 'crafting',
            categories_json TEXT NOT NULL DEFAULT '[]',
            subgroup TEXT,
            energy_required REAL NOT NULL DEFAULT 0.5,
            enabled_default INTEGER NOT NULL DEFAULT 1,
            allow_productivity INTEGER NOT NULL DEFAULT 0,
            main_product TEXT,
            ingredients_json TEXT NOT NULL DEFAULT '[]',
            results_json TEXT NOT NULL DEFAULT '[]',
            source_mod TEXT NOT NULL,
            override_history_json TEXT NOT NULL DEFAULT '[]',
            hidden INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (profile_id, id),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS technologies (
            profile_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name_en TEXT NOT NULL,
            name_ru TEXT NOT NULL,
            description_en TEXT NOT NULL DEFAULT '',
            description_ru TEXT NOT NULL DEFAULT '',
            icon TEXT,
            prerequisites_json TEXT NOT NULL DEFAULT '[]',
            effects_json TEXT NOT NULL DEFAULT '[]',
            unit_json TEXT,
            research_trigger_json TEXT,
            source_mod TEXT NOT NULL,
            order_str TEXT NOT NULL DEFAULT '',
            hidden INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (profile_id, id),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS buildings (
            profile_id TEXT NOT NULL,
            id TEXT NOT NULL,
            building_type TEXT NOT NULL,
            name_en TEXT NOT NULL,
            name_ru TEXT NOT NULL,
            description_en TEXT NOT NULL DEFAULT '',
            description_ru TEXT NOT NULL DEFAULT '',
            icon TEXT,
            crafting_speed REAL NOT NULL DEFAULT 1,
            energy_usage TEXT,
            energy_usage_watts REAL,
            energy_source_type TEXT NOT NULL DEFAULT 'none',
            crafting_categories_json TEXT NOT NULL DEFAULT '[]',
            module_slots INTEGER NOT NULL DEFAULT 0,
            allowed_effects_json TEXT NOT NULL DEFAULT '[]',
            width INTEGER,
            height INTEGER,
            belt_speed REAL,
            source_mod TEXT NOT NULL,
            hidden INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (profile_id, id),
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS relationships (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id TEXT NOT NULL,
            source_type TEXT NOT NULL,
            source_id TEXT NOT NULL,
            relation TEXT NOT NULL,
            target_type TEXT NOT NULL,
            target_id TEXT NOT NULL,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_rel_source ON relationships(profile_id, source_type, source_id);
        CREATE INDEX IF NOT EXISTS idx_rel_target ON relationships(profile_id, target_type, target_id);
        CREATE INDEX IF NOT EXISTS idx_rel_relation ON relationships(profile_id, relation);

        CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
            profile_id UNINDEXED,
            entity_type UNINDEXED,
            entity_id,
            name_en,
            name_ru,
            description_en,
            description_ru,
            category,
            source_mod,
            extra_tokens,
            tokenize = 'unicode61 remove_diacritics 2'
        );

        CREATE TABLE IF NOT EXISTS snapshots (
            id TEXT PRIMARY KEY,
            profile_id TEXT NOT NULL,
            label TEXT NOT NULL,
            reason TEXT NOT NULL DEFAULT '',
            backup_path TEXT NOT NULL,
            checksum TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS recent_views (
            profile_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            viewed_at TEXT NOT NULL,
            PRIMARY KEY (profile_id, entity_type, entity_id)
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS import_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id TEXT NOT NULL,
            source TEXT NOT NULL,
            status TEXT NOT NULL,
            summary TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        ",
    )?;

    conn.execute(
        "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?1)",
        [SCHEMA_VERSION.to_string()],
    )?;
    Ok(())
}
