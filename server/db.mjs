// Real SQLite + FTS5 Database Engine (Node 22 native node:sqlite)
// Mirrors src-tauri/src/db/* schema 1:1 for full parity between Tauri and local standalone runtime.

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SCHEMA_VERSION = 1;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  runMigrations(db);
  return db;
}

export function runMigrations(db) {
  db.exec(`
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

    CREATE TABLE IF NOT EXISTS blueprint_library (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT '',
      factorio_version TEXT NOT NULL DEFAULT '',
      parent_book TEXT,
      is_book INTEGER NOT NULL DEFAULT 0,
      inner_count INTEGER NOT NULL DEFAULT 0,
      entity_count INTEGER NOT NULL DEFAULT 0,
      top_entities_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      blueprint_string TEXT NOT NULL,
      imported_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bp_cat ON blueprint_library(category);

    CREATE TABLE IF NOT EXISTS saved_plans (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_item TEXT NOT NULL,
      target_rate_per_min REAL NOT NULL,
      plan_json TEXT NOT NULL,
      checklist_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
  `);

  db.prepare("INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?)").run(
    String(SCHEMA_VERSION)
  );
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertDataset(db, profileId, dataset, sourceLabel = 'import') {
  const insItem = db.prepare(`
    INSERT OR REPLACE INTO items (
      profile_id, id, item_type, name_en, name_ru, description_en, description_ru,
      icon, category, order_str, source_mod, stack_size, fuel_value, fuel_category,
      place_result, weight, hidden, properties_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insFluid = db.prepare(`
    INSERT OR REPLACE INTO fluids (
      profile_id, id, name_en, name_ru, description_en, description_ru,
      icon, subgroup, source_mod, default_temperature, max_temperature,
      heat_capacity, fuel_value, base_color, flow_color, auto_barrel, hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const getPrevRecipe = db.prepare(
    'SELECT source_mod, override_history_json FROM recipes WHERE profile_id = ? AND id = ?'
  );
  const insRecipe = db.prepare(`
    INSERT OR REPLACE INTO recipes (
      profile_id, id, name_en, name_ru, description_en, description_ru,
      icon, category, categories_json, subgroup, energy_required,
      enabled_default, allow_productivity, main_product,
      ingredients_json, results_json, source_mod, override_history_json, hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insTech = db.prepare(`
    INSERT OR REPLACE INTO technologies (
      profile_id, id, name_en, name_ru, description_en, description_ru,
      icon, prerequisites_json, effects_json, unit_json, research_trigger_json,
      source_mod, order_str, hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insBldg = db.prepare(`
    INSERT OR REPLACE INTO buildings (
      profile_id, id, building_type, name_en, name_ru, description_en, description_ru,
      icon, crafting_speed, energy_usage, energy_usage_watts, energy_source_type,
      crafting_categories_json, module_slots, allowed_effects_json,
      width, height, belt_speed, source_mod, hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  withTransaction(db, () => {
    for (const it of dataset.items || []) {
      insItem.run(
        profileId,
        it.id,
        it.item_type || 'item',
        it.localized_names?.en || it.name || it.id,
        it.localized_names?.ru || it.name || it.id,
        it.localized_descriptions?.en || it.description || '',
        it.localized_descriptions?.ru || it.description || '',
        it.icon || null,
        it.category || 'other',
        it.order_str || '',
        it.source_mod || 'base',
        it.stack_size ?? 1,
        it.fuel_value || null,
        it.fuel_category || null,
        it.place_result || null,
        it.weight ?? null,
        it.hidden ? 1 : 0,
        JSON.stringify(it.properties || {})
      );
    }

    for (const fl of dataset.fluids || []) {
      insFluid.run(
        profileId,
        fl.id,
        fl.localized_names?.en || fl.name || fl.id,
        fl.localized_names?.ru || fl.name || fl.id,
        fl.localized_descriptions?.en || fl.description || '',
        fl.localized_descriptions?.ru || fl.description || '',
        fl.icon || null,
        fl.subgroup || 'fluid',
        fl.source_mod || 'base',
        fl.default_temperature ?? 15,
        fl.max_temperature ?? 100,
        fl.heat_capacity || null,
        fl.fuel_value || null,
        fl.base_color || null,
        fl.flow_color || null,
        fl.auto_barrel === false ? 0 : 1,
        fl.hidden ? 1 : 0
      );
    }

    for (const rc of dataset.recipes || []) {
      const prev = getPrevRecipe.get(profileId, rc.id);
      let history = [];
      if (prev) {
        try { history = JSON.parse(prev.override_history_json || '[]'); } catch { history = []; }
        if (prev.source_mod && prev.source_mod !== (rc.source_mod || 'base') && !history.includes(prev.source_mod)) {
          history.push(prev.source_mod);
        }
      }
      insRecipe.run(
        profileId,
        rc.id,
        rc.localized_names?.en || rc.name || rc.id,
        rc.localized_names?.ru || rc.name || rc.id,
        rc.localized_descriptions?.en || rc.description || '',
        rc.localized_descriptions?.ru || rc.description || '',
        rc.icon || null,
        rc.category || 'crafting',
        JSON.stringify(rc.categories || [rc.category || 'crafting']),
        rc.subgroup || null,
        rc.energy_required ?? 0.5,
        rc.enabled_default === false ? 0 : 1,
        rc.allow_productivity ? 1 : 0,
        rc.main_product || rc.results?.[0]?.name || rc.id,
        JSON.stringify(rc.ingredients || []),
        JSON.stringify(rc.results || []),
        rc.source_mod || 'base',
        JSON.stringify(history),
        rc.hidden ? 1 : 0
      );
    }

    for (const t of dataset.technologies || []) {
      insTech.run(
        profileId,
        t.id,
        t.localized_names?.en || t.name || t.id,
        t.localized_names?.ru || t.name || t.id,
        t.localized_descriptions?.en || t.description || '',
        t.localized_descriptions?.ru || t.description || '',
        t.icon || null,
        JSON.stringify(t.prerequisites || []),
        JSON.stringify(t.effects || []),
        t.unit ? JSON.stringify(t.unit) : null,
        t.research_trigger ? JSON.stringify(t.research_trigger) : null,
        t.source_mod || 'base',
        t.order_str || '',
        t.hidden ? 1 : 0
      );
    }

    for (const b of dataset.buildings || []) {
      insBldg.run(
        profileId,
        b.id,
        b.building_type || 'assembling-machine',
        b.localized_names?.en || b.name || b.id,
        b.localized_names?.ru || b.name || b.id,
        b.localized_descriptions?.en || b.description || '',
        b.localized_descriptions?.ru || b.description || '',
        b.icon || null,
        b.crafting_speed ?? 1,
        b.energy_usage || null,
        b.energy_usage_watts ?? null,
        b.energy_source_type || 'none',
        JSON.stringify(b.crafting_categories || []),
        b.module_slots ?? 0,
        JSON.stringify(b.allowed_effects || []),
        b.width ?? null,
        b.height ?? null,
        b.belt_speed ?? null,
        b.source_mod || 'base',
        b.hidden ? 1 : 0
      );
    }

    rebuildRelationshipsAndFts(db, profileId);
    const now = new Date().toISOString();
    db.prepare('UPDATE profiles SET last_import_at = ? WHERE id = ?').run(now, profileId);
    const total =
      (dataset.items?.length || 0) +
      (dataset.fluids?.length || 0) +
      (dataset.recipes?.length || 0) +
      (dataset.technologies?.length || 0) +
      (dataset.buildings?.length || 0);
    db.prepare(
      'INSERT INTO import_logs (profile_id, source, status, summary, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(profileId, sourceLabel, 'ok', `Imported ${total} entities`, now);
  });
}

export function rebuildRelationshipsAndFts(db, profileId) {
  db.prepare('DELETE FROM relationships WHERE profile_id = ?').run(profileId);
  db.prepare('DELETE FROM search_fts WHERE profile_id = ?').run(profileId);

  const insRel = db.prepare(`
    INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const buildings = db
    .prepare('SELECT id, crafting_categories_json, source_mod FROM buildings WHERE profile_id = ?')
    .all(profileId)
    .map((b) => ({ id: b.id, cats: JSON.parse(b.crafting_categories_json || '[]'), source_mod: b.source_mod }));

  const recipes = db
    .prepare('SELECT id, categories_json, ingredients_json, results_json, source_mod FROM recipes WHERE profile_id = ?')
    .all(profileId);

  for (const r of recipes) {
    const cats = JSON.parse(r.categories_json || '[]');
    const ings = JSON.parse(r.ingredients_json || '[]');
    const res = JSON.parse(r.results_json || '[]');
    for (const ing of ings) {
      insRel.run(profileId, ing.type || 'item', ing.name, 'used_in', 'recipe', r.id, JSON.stringify({ amount: ing.amount }));
    }
    for (const prod of res) {
      insRel.run(
        profileId,
        'recipe',
        r.id,
        'produces',
        prod.type || 'item',
        prod.name,
        JSON.stringify({ expected_amount: prod.expected_amount ?? prod.amount ?? 1, probability: prod.probability ?? 1 })
      );
    }
    for (const b of buildings) {
      if (cats.some((c) => b.cats.includes(c))) {
        insRel.run(profileId, 'recipe', r.id, 'crafted_in', 'building', b.id, '{}');
      }
    }
    insRel.run(profileId, 'recipe', r.id, 'added_by', 'mod', r.source_mod, '{}');
  }

  const techs = db
    .prepare('SELECT id, prerequisites_json, effects_json, source_mod FROM technologies WHERE profile_id = ?')
    .all(profileId);
  for (const t of techs) {
    const prereqs = JSON.parse(t.prerequisites_json || '[]');
    const effs = JSON.parse(t.effects_json || '[]');
    for (const p of prereqs) {
      insRel.run(profileId, 'technology', t.id, 'requires', 'technology', p, '{}');
    }
    for (const e of effs) {
      if (e.type === 'unlock-recipe' && e.recipe) {
        insRel.run(profileId, 'technology', t.id, 'unlocks', 'recipe', e.recipe, '{}');
      }
    }
    insRel.run(profileId, 'technology', t.id, 'added_by', 'mod', t.source_mod, '{}');
  }

  // Rebuild FTS5 index
  db.prepare(`
    INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
    SELECT profile_id, 'item', id, name_en, name_ru, description_en, description_ru, category, source_mod, item_type || ' ' || COALESCE(place_result, '')
    FROM items WHERE profile_id = ?
  `).run(profileId);
  db.prepare(`
    INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
    SELECT profile_id, 'fluid', id, name_en, name_ru, description_en, description_ru, subgroup, source_mod, 'fluid жидкость'
    FROM fluids WHERE profile_id = ?
  `).run(profileId);
  db.prepare(`
    INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
    SELECT profile_id, 'recipe', id, name_en, name_ru, description_en, description_ru, category, source_mod, ingredients_json || ' ' || results_json
    FROM recipes WHERE profile_id = ?
  `).run(profileId);
  db.prepare(`
    INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
    SELECT profile_id, 'technology', id, name_en, name_ru, description_en, description_ru, 'technology', source_mod, effects_json || ' ' || prerequisites_json
    FROM technologies WHERE profile_id = ?
  `).run(profileId);
  db.prepare(`
    INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
    SELECT profile_id, 'building', id, name_en, name_ru, description_en, description_ru, building_type, source_mod, crafting_categories_json || ' ' || energy_source_type
    FROM buildings WHERE profile_id = ?
  `).run(profileId);
}

export function createSnapshot(db, dbPath, backupDir, profileId, label, reason = 'manual') {
  fs.mkdirSync(backupDir, { recursive: true });
  const id = crypto.randomUUID();
  const dest = path.join(backupDir, `snapshot-${id}.sqlite`);
  // Flush WAL and copy safely
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(dbPath, dest);
  const checksum = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO snapshots (id, profile_id, label, reason, backup_path, checksum, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, profileId, label, reason, dest, checksum, createdAt);
  return { id, profile_id: profileId, label, reason, backup_path: dest, checksum, created_at: createdAt };
}

export function getIntegrityStatus(db) {
  const row = db.prepare('PRAGMA integrity_check').get();
  return row?.integrity_check || 'unknown';
}

export function listProfiles(db) {
  return db
    .prepare(`
      SELECT
        p.id, p.name, p.factorio_version, p.description, p.is_active, p.last_import_at, p.created_at,
        (SELECT COUNT(*) FROM mods m WHERE m.profile_id = p.id) AS mod_count,
        (SELECT COUNT(*) FROM mods m WHERE m.profile_id = p.id AND m.enabled = 1) AS active_mod_count,
        (SELECT COUNT(*) FROM items i WHERE i.profile_id = p.id) AS item_count,
        (SELECT COUNT(*) FROM recipes r WHERE r.profile_id = p.id) AS recipe_count,
        (SELECT COUNT(*) FROM technologies t WHERE t.profile_id = p.id) AS tech_count,
        (SELECT COUNT(*) FROM buildings b WHERE b.profile_id = p.id) AS building_count,
        (SELECT COUNT(*) FROM fluids f WHERE f.profile_id = p.id) AS fluid_count,
        (SELECT COUNT(*) FROM relationships rel WHERE rel.profile_id = p.id) AS relationship_count
      FROM profiles p
      ORDER BY p.is_active DESC, p.created_at ASC
    `)
    .all()
    .map((p) => ({ ...p, is_active: Boolean(p.is_active) }));
}
