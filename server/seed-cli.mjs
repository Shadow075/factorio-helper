// Seeds data/fka.sqlite with REAL extracted Factorio 2.1.28 vanilla & installed mod profiles.

import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, upsertDataset, createSnapshot, getIntegrityStatus } from './db.mjs';
import { importBlueprintsIntoDb } from '../scripts/fetch-blueprints.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'fka.sqlite');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

export function seedDatabase(dbPath = DB_PATH, options = {}) {
  const vanillaPath = path.join(DATA_DIR, 'vanilla-seed.json');
  const modsPath = path.join(DATA_DIR, 'installed-mods-seed.json');

  if (!fs.existsSync(vanillaPath)) {
    throw new Error(`Missing ${vanillaPath}. Run "npm run extract" first.`);
  }

  const vanilla = JSON.parse(fs.readFileSync(vanillaPath, 'utf8'));
  const modsData = fs.existsSync(modsPath) ? JSON.parse(fs.readFileSync(modsPath, 'utf8')) : { mods: [] };

  const db = openDatabase(dbPath);
  const now = new Date().toISOString();

  // Profile 1: Clean Vanilla Factorio 2.1.28
  db.prepare(`
    INSERT OR REPLACE INTO profiles (id, name, factorio_version, description, is_active, last_import_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    'vanilla-2-1',
    `Vanilla Factorio ${vanilla.factorio_version}`,
    vanilla.factorio_version,
    'Чистая база знаний ванильной Factorio без модификаций',
    1,
    now,
    now
  );
  upsertDataset(db, 'vanilla-2-1', vanilla, `vanilla:${vanilla.source_path}`);

  // Register base mod record in vanilla profile
  db.prepare(`
    INSERT OR REPLACE INTO mods (
      profile_id, name, version, title, author, description, factorio_version, homepage,
      dependencies_json, enabled, installed, imported, archive_path, file_size, fingerprint, is_asset_pack, extracted_counts_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'vanilla-2-1',
    'base',
    vanilla.factorio_version,
    'Base Mod (Vanilla)',
    'Wube Software',
    'Official Factorio base game prototypes',
    vanilla.factorio_version,
    'https://www.factorio.com',
    '[]',
    1, 1, 1,
    vanilla.source_path,
    0,
    vanilla.fingerprint,
    0,
    JSON.stringify({
      items: vanilla.items.length,
      fluids: vanilla.fluids.length,
      recipes: vanilla.recipes.length,
      technologies: vanilla.technologies.length,
      buildings: vanilla.buildings.length,
    })
  );

  // Profile 2: Installed Modpack (Vanilla + Krastorio 2 + FluidMustFlow + all local mods)
  if (modsData.mods && modsData.mods.length > 0) {
    db.prepare(`
      INSERT OR REPLACE INTO profiles (id, name, factorio_version, description, is_active, last_import_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      'installed-modpack',
      'Installed Modpack (Krastorio 2)',
      vanilla.factorio_version,
      'Активная локальная сборка модов: Factorio + Krastorio 2 + FluidMustFlow + установленные архивы',
      0,
      now,
      now
    );

    upsertDataset(db, 'installed-modpack', vanilla, `vanilla:${vanilla.source_path}`);

    const insMod = db.prepare(`
      INSERT OR REPLACE INTO mods (
        profile_id, name, version, title, author, description, factorio_version, homepage,
        dependencies_json, enabled, installed, imported, archive_path, file_size, fingerprint, is_asset_pack, extracted_counts_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insMod.run(
      'installed-modpack', 'base', vanilla.factorio_version, 'Base Mod (Vanilla)', 'Wube Software',
      'Official Factorio base game prototypes', vanilla.factorio_version, 'https://www.factorio.com',
      '[]', 1, 1, 1, vanilla.source_path, 0, vanilla.fingerprint, 0,
      JSON.stringify({
        items: vanilla.items.length, fluids: vanilla.fluids.length, recipes: vanilla.recipes.length,
        technologies: vanilla.technologies.length, buildings: vanilla.buildings.length,
      })
    );

    for (const m of modsData.mods) {
      const hasEntities = m.entities && (
        m.entities.items.length + m.entities.fluids.length + m.entities.recipes.length +
        m.entities.technologies.length + m.entities.buildings.length > 0
      );
      if (hasEntities && m.enabled) {
        upsertDataset(db, 'installed-modpack', m.entities, `mod:${m.archive_file}`);
      }
      insMod.run(
        'installed-modpack', m.name, m.version, m.title || m.name, m.author || 'Unknown',
        m.description || '', m.factorio_version || '2.1', m.homepage || '',
        JSON.stringify(m.dependencies || []), m.enabled ? 1 : 0, 1, hasEntities && m.enabled ? 1 : 0,
        m.archive_path || null, m.file_size || 0, m.fingerprint || '', m.is_asset_pack ? 1 : 0,
        JSON.stringify(m.extracted_counts || {})
      );
    }

    // Also store scanned mods list inside vanilla profile as uninstalled/disabled catalog? No — keep profiles strictly isolated!
  }

  // Default app settings
  const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insSetting.run('offline_mode', 'true');
  insSetting.run('language', 'ru');
  insSetting.run('ollama_url', 'http://127.0.0.1:11434');
  insSetting.run('ollama_model', 'llama3.2');
  insSetting.run('factorio_data_path', vanilla.source_path || '');
  insSetting.run('factorio_mods_path', modsData.mods_dir || '');

  // Import offline blueprint library seed if present
  const bpSeedPath = path.join(DATA_DIR, 'blueprint-library-seed.json');
  if (fs.existsSync(bpSeedPath)) {
    const bpSeed = JSON.parse(fs.readFileSync(bpSeedPath, 'utf8'));
    if (Array.isArray(bpSeed.entries) && bpSeed.entries.length > 0) {
      importBlueprintsIntoDb(db, bpSeed.entries);
    }
  }

  // Create initial verified snapshot for rollback support
  if (dbPath !== ':memory:' && !options.skipSnapshot) {
    const snapCount = db.prepare('SELECT COUNT(*) AS c FROM snapshots').get().c;
    if (snapCount === 0) {
      createSnapshot(db, dbPath, BACKUP_DIR, 'vanilla-2-1', 'Initial Factorio 2.1.28 Seed', 'seed');
    }
  }

  const integrity = getIntegrityStatus(db);
  return { db, integrity };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed-cli.mjs')) {
  const { db, integrity } = seedDatabase(DB_PATH);
  const profiles = db.prepare('SELECT id, name FROM profiles').all();
  console.log(`SQLite DB seeded at ${DB_PATH} (integrity: ${integrity})`);
  for (const p of profiles) {
    const items = db.prepare('SELECT COUNT(*) AS c FROM items WHERE profile_id = ?').get(p.id).c;
    const recipes = db.prepare('SELECT COUNT(*) AS c FROM recipes WHERE profile_id = ?').get(p.id).c;
    const techs = db.prepare('SELECT COUNT(*) AS c FROM technologies WHERE profile_id = ?').get(p.id).c;
    const bldgs = db.prepare('SELECT COUNT(*) AS c FROM buildings WHERE profile_id = ?').get(p.id).c;
    const fluids = db.prepare('SELECT COUNT(*) AS c FROM fluids WHERE profile_id = ?').get(p.id).c;
    const rels = db.prepare('SELECT COUNT(*) AS c FROM relationships WHERE profile_id = ?').get(p.id).c;
    console.log(`  [${p.id}] ${p.name}: ${items} items, ${fluids} fluids, ${recipes} recipes, ${techs} techs, ${bldgs} buildings, ${rels} rels`);
  }
  db.close();
}
