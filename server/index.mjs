// Factorio Knowledge Assistant — Local SQLite FTS5 HTTP API & Static Desktop Server
// Runs completely offline on http://127.0.0.1:47821

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDatabase, listProfiles, createSnapshot, getIntegrityStatus, upsertDataset } from './db.mjs';
import { universalSearch, reverseSearch } from './search.mjs';
import { buildProductionGraph } from './graph.mjs';
import { calculateProduction } from './planner.mjs';
import { listModsWithAnalysis, compareProfiles, lookupModPortal, searchModPortal } from './mods.mjs';
import { askAssistant, checkOllamaStatus } from './ai.mjs';
import { buildEfficiencyBlueprint, decodeBlueprintString, extractBlueprintPreview } from './blueprint.mjs';
import { optimizeResource } from './optimizer.mjs';
import { enrichPlanWithLogistics } from './logistics.mjs';
import { solveOilBalance, solveUraniumBalance } from './oil-balancer.mjs';
import { calculatePowerGrid } from './power-calc.mjs';
import { buildTechTree } from './tech-tree.mjs';
import { buildChainBlueprint, upgradeBlueprintTiers } from './chain-blueprint.mjs';
import {
  buildBlueprintBook,
  checkBlueprintCompatibility,
  compareTierUpgrade,
  generateUpgradePlannerString,
} from './blueprint-tools.mjs';
import { buildAutoFactory } from './autofactory.mjs';
import { seedDatabase } from './seed-cli.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'fka.sqlite');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DIST_DIR = path.join(ROOT, 'dist');
const ICONS_DIR = path.join(ROOT, 'public', 'factorio-icons');
const PORT = Number(process.env.FKA_PORT || 47821);

if (!fs.existsSync(DB_PATH)) {
  console.log('Database not found — seeding from extracted Factorio 2.1.28 data...');
  const { db } = seedDatabase(DB_PATH);
  db.close();
}

let db = openDatabase(DB_PATH);

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function getAllSettings() {
  const obj = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) obj[r.key] = r.value;
  return obj;
}

function getActiveProfileId() {
  const row = db.prepare('SELECT id FROM profiles WHERE is_active = 1 LIMIT 1').get();
  if (row) return row.id;
  const first = db.prepare('SELECT id FROM profiles LIMIT 1').get();
  return first?.id || 'vanilla-2-1';
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 20 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStaticFile(res, baseDir, relPath) {
  const normalized = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(baseDir, normalized);
  if (!full.startsWith(baseDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    return false;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
  return true;
}

function hydrateEntity(profileId, type, id) {
  if (type === 'item') {
    const it = db.prepare('SELECT * FROM items WHERE profile_id = ? AND id = ?').get(profileId, id);
    if (!it) return null;
    const obtainedBy = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.category, r.energy_required, r.source_mod, r.icon, r.ingredients_json, r.results_json
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'produces' AND rel.target_id = ?
    `).all(profileId, id).map((r) => ({ ...r, ingredients: JSON.parse(r.ingredients_json), results: JSON.parse(r.results_json) }));
    const usedIn = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.category, r.energy_required, r.source_mod, r.icon, rel.metadata_json
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
      WHERE rel.profile_id = ? AND rel.relation = 'used_in' AND rel.source_id = ?
    `).all(profileId, id).map((r) => ({ ...r, meta: JSON.parse(r.metadata_json || '{}') }));
    const techs = db.prepare(`
      SELECT DISTINCT t.id, t.name_en, t.name_ru, t.icon, t.source_mod
      FROM relationships rel
      JOIN relationships rel2 ON rel2.profile_id = rel.profile_id AND rel2.relation = 'unlocks' AND rel2.target_id = rel.source_id
      JOIN technologies t ON t.profile_id = rel2.profile_id AND t.id = rel2.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'produces' AND rel.target_id = ?
    `).all(profileId, id);
    const buildings = db.prepare(`
      SELECT DISTINCT b.id, b.name_en, b.name_ru, b.icon, b.crafting_speed, b.source_mod
      FROM relationships rel
      JOIN relationships rel2 ON rel2.profile_id = rel.profile_id AND rel2.relation = 'crafted_in' AND rel2.source_id = rel.source_id
      JOIN buildings b ON b.profile_id = rel2.profile_id AND b.id = rel2.target_id
      WHERE rel.profile_id = ? AND rel.relation = 'produces' AND rel.target_id = ?
    `).all(profileId, id);
    return {
      entity_type: 'item',
      ...it,
      hidden: Boolean(it.hidden),
      properties: JSON.parse(it.properties_json || '{}'),
      obtained_by: obtainedBy,
      used_in: usedIn,
      technologies: techs,
      buildings,
    };
  }

  if (type === 'fluid') {
    const fl = db.prepare('SELECT * FROM fluids WHERE profile_id = ? AND id = ?').get(profileId, id);
    if (!fl) return null;
    const obtainedBy = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.category, r.energy_required, r.source_mod, r.icon, r.ingredients_json, r.results_json
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'produces' AND rel.target_id = ?
    `).all(profileId, id).map((r) => ({ ...r, ingredients: JSON.parse(r.ingredients_json), results: JSON.parse(r.results_json) }));
    const usedIn = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.category, r.energy_required, r.source_mod, r.icon, rel.metadata_json
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
      WHERE rel.profile_id = ? AND rel.relation = 'used_in' AND rel.source_id = ?
    `).all(profileId, id).map((r) => ({ ...r, meta: JSON.parse(r.metadata_json || '{}') }));
    return { entity_type: 'fluid', ...fl, auto_barrel: Boolean(fl.auto_barrel), obtained_by: obtainedBy, used_in: usedIn };
  }

  if (type === 'recipe') {
    const r = db.prepare('SELECT * FROM recipes WHERE profile_id = ? AND id = ?').get(profileId, id);
    if (!r) return null;
    const buildings = db.prepare(`
      SELECT b.id, b.name_en, b.name_ru, b.crafting_speed, b.energy_usage, b.icon
      FROM relationships rel JOIN buildings b ON b.profile_id = rel.profile_id AND b.id = rel.target_id
      WHERE rel.profile_id = ? AND rel.relation = 'crafted_in' AND rel.source_id = ?
    `).all(profileId, id);
    const techs = db.prepare(`
      SELECT t.id, t.name_en, t.name_ru, t.icon
      FROM relationships rel JOIN technologies t ON t.profile_id = rel.profile_id AND t.id = rel.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'unlocks' AND rel.target_id = ?
    `).all(profileId, id);
    return {
      entity_type: 'recipe',
      ...r,
      enabled_default: Boolean(r.enabled_default),
      allow_productivity: Boolean(r.allow_productivity),
      categories: JSON.parse(r.categories_json || '[]'),
      ingredients: JSON.parse(r.ingredients_json || '[]'),
      results: JSON.parse(r.results_json || '[]'),
      override_history: JSON.parse(r.override_history_json || '[]'),
      buildings,
      unlocked_by: techs,
    };
  }

  if (type === 'technology') {
    const t = db.prepare('SELECT * FROM technologies WHERE profile_id = ? AND id = ?').get(profileId, id);
    if (!t) return null;
    const unlocks = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.icon, r.source_mod
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
      WHERE rel.profile_id = ? AND rel.relation = 'unlocks' AND rel.source_id = ?
    `).all(profileId, id);
    const requiredBy = db.prepare(`
      SELECT t2.id, t2.name_en, t2.name_ru, t2.icon
      FROM relationships rel JOIN technologies t2 ON t2.profile_id = rel.profile_id AND t2.id = rel.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'requires' AND rel.target_id = ?
    `).all(profileId, id);
    return {
      entity_type: 'technology',
      ...t,
      prerequisites: JSON.parse(t.prerequisites_json || '[]'),
      effects: JSON.parse(t.effects_json || '[]'),
      unit: t.unit_json ? JSON.parse(t.unit_json) : null,
      research_trigger: t.research_trigger_json ? JSON.parse(t.research_trigger_json) : null,
      unlocks_recipes: unlocks,
      required_by: requiredBy,
    };
  }

  if (type === 'building') {
    const b = db.prepare('SELECT * FROM buildings WHERE profile_id = ? AND id = ?').get(profileId, id);
    if (!b) return null;
    const crafts = db.prepare(`
      SELECT r.id, r.name_en, r.name_ru, r.category, r.icon, r.energy_required
      FROM relationships rel JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.source_id
      WHERE rel.profile_id = ? AND rel.relation = 'crafted_in' AND rel.target_id = ?
      LIMIT 60
    `).all(profileId, id);
    return {
      entity_type: 'building',
      ...b,
      crafting_categories: JSON.parse(b.crafting_categories_json || '[]'),
      allowed_effects: JSON.parse(b.allowed_effects_json || '[]'),
      can_craft: crafts,
    };
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  // Real Factorio icons
  if (pathname.startsWith('/factorio-icons/')) {
    const rel = pathname.slice('/factorio-icons/'.length);
    if (serveStaticFile(res, ICONS_DIR, rel)) return;
    res.writeHead(404);
    return res.end('Icon not found');
  }

  try {
    if (pathname.startsWith('/api/')) {
      const profileId = url.searchParams.get('profile_id') || getActiveProfileId();

      // Dashboard summary
      if (pathname === '/api/dashboard' && req.method === 'GET') {
        const profiles = listProfiles(db);
        const active = profiles.find((p) => p.id === profileId) || profiles[0];
        const recent = db
          .prepare('SELECT entity_type, entity_id, viewed_at FROM recent_views WHERE profile_id = ? ORDER BY viewed_at DESC LIMIT 10')
          .all(active.id)
          .map((rv) => {
            const tblMap = { item: 'items', fluid: 'fluids', recipe: 'recipes', technology: 'technologies', building: 'buildings' };
            const tbl = tblMap[rv.entity_type] || 'items';
            const row = db.prepare(`SELECT name_en, name_ru, icon, source_mod FROM ${tbl} WHERE profile_id = ? AND id = ?`).get(active.id, rv.entity_id);
            return row ? { ...rv, ...row } : null;
          })
          .filter(Boolean);
        const logs = db.prepare('SELECT * FROM import_logs WHERE profile_id = ? ORDER BY id DESC LIMIT 6').all(active.id);
        return sendJson(res, 200, {
          active_profile: active,
          profiles,
          recent_views: recent,
          import_logs: logs,
          settings: getAllSettings(),
          integrity: getIntegrityStatus(db),
        });
      }

      // Profiles CRUD
      if (pathname === '/api/profiles' && req.method === 'GET') {
        return sendJson(res, 200, listProfiles(db));
      }
      if (pathname === '/api/profiles' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = body.id || `profile-${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO profiles (id, name, factorio_version, description, is_active, created_at)
          VALUES (?, ?, ?, ?, 0, ?)
        `).run(id, body.name || 'New Profile', body.factorio_version || '2.1.28', body.description || '', now);
        if (body.clone_from) {
          for (const tbl of ['items', 'fluids', 'recipes', 'technologies', 'buildings', 'mods']) {
            const rows = db.prepare(`SELECT * FROM ${tbl} WHERE profile_id = ?`).all(body.clone_from);
            if (rows.length > 0) {
              const cols = Object.keys(rows[0]);
              const stmt = db.prepare(`INSERT OR REPLACE INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
              for (const row of rows) {
                stmt.run(...cols.map((c) => (c === 'profile_id' ? id : row[c])));
              }
            }
          }
          const seedVanillaPath = path.join(DATA_DIR, 'vanilla-seed.json');
          if (fs.existsSync(seedVanillaPath)) {
            upsertDataset(db, id, { items: [], fluids: [], recipes: [], technologies: [], buildings: [] }, `clone:${body.clone_from}`);
          }
        }
        return sendJson(res, 201, { id, ok: true });
      }
      if (pathname === '/api/profiles/switch' && req.method === 'POST') {
        const body = await readJsonBody(req);
        db.exec('UPDATE profiles SET is_active = 0');
        db.prepare('UPDATE profiles SET is_active = 1 WHERE id = ?').run(body.profile_id);
        return sendJson(res, 200, { ok: true, active_profile_id: body.profile_id });
      }
      if (pathname.startsWith('/api/profiles/') && req.method === 'DELETE') {
        const delId = pathname.slice('/api/profiles/'.length);
        const count = db.prepare('SELECT COUNT(*) AS c FROM profiles').get().c;
        if (count <= 1) return sendJson(res, 400, { error: 'Нельзя удалить единственный профиль.' });
        db.prepare('DELETE FROM profiles WHERE id = ?').run(delId);
        if (!db.prepare('SELECT id FROM profiles WHERE is_active = 1').get()) {
          db.exec('UPDATE profiles SET is_active = 1 WHERE id = (SELECT id FROM profiles LIMIT 1)');
        }
        return sendJson(res, 200, { ok: true });
      }

      // Universal FTS5 Search & Reverse Search
      if (pathname === '/api/search' && req.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const type = url.searchParams.get('type') || 'all';
        const limit = Math.min(200, Number(url.searchParams.get('limit') || 60));
        return sendJson(res, 200, universalSearch(db, profileId, q, type, limit));
      }
      if (pathname === '/api/reverse-search' && req.method === 'GET') {
        const mode = url.searchParams.get('mode') || 'uses_ingredient';
        const value = url.searchParams.get('value') || '';
        return sendJson(res, 200, reverseSearch(db, profileId, mode, value));
      }

      // Entity catalogs
      if (pathname === '/api/catalog' && req.method === 'GET') {
        const type = url.searchParams.get('type') || 'item';
        const modFilter = url.searchParams.get('mod') || '';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const tblMap = { item: 'items', fluid: 'fluids', recipe: 'recipes', technology: 'technologies', building: 'buildings' };
        const tbl = tblMap[type] || 'items';
        let rows = db.prepare(`SELECT * FROM ${tbl} WHERE profile_id = ? ORDER BY name_ru ASC`).all(profileId);
        if (modFilter) rows = rows.filter((r) => r.source_mod === modFilter);
        if (q) {
          rows = rows.filter(
            (r) =>
              r.id.toLowerCase().includes(q) ||
              r.name_en.toLowerCase().includes(q) ||
              r.name_ru.toLowerCase().includes(q) ||
              (r.description_ru || '').toLowerCase().includes(q)
          );
        }
        const hydrated = rows.map((r) => {
          if (type === 'recipe') {
            return {
              ...r,
              enabled_default: Boolean(r.enabled_default),
              allow_productivity: Boolean(r.allow_productivity),
              categories: JSON.parse(r.categories_json || '[]'),
              ingredients: JSON.parse(r.ingredients_json || '[]'),
              results: JSON.parse(r.results_json || '[]'),
            };
          }
          if (type === 'technology') {
            return {
              ...r,
              prerequisites: JSON.parse(r.prerequisites_json || '[]'),
              effects: JSON.parse(r.effects_json || '[]'),
              unit: r.unit_json ? JSON.parse(r.unit_json) : null,
              research_trigger: r.research_trigger_json ? JSON.parse(r.research_trigger_json) : null,
            };
          }
          if (type === 'building') {
            return {
              ...r,
              crafting_categories: JSON.parse(r.crafting_categories_json || '[]'),
              allowed_effects: JSON.parse(r.allowed_effects_json || '[]'),
            };
          }
          return r;
        });
        const mods = [...new Set(db.prepare(`SELECT DISTINCT source_mod FROM ${tbl} WHERE profile_id = ?`).all(profileId).map((x) => x.source_mod))].sort();
        return sendJson(res, 200, { items: hydrated, mods, total: hydrated.length });
      }

      // Single Entity Details + record recent view
      if (pathname.startsWith('/api/entity/') && req.method === 'GET') {
        const [, , , type, ...rest] = pathname.split('/');
        const id = decodeURIComponent(rest.join('/'));
        const entity = hydrateEntity(profileId, type, id);
        if (!entity) return sendJson(res, 404, { error: 'Not found' });
        db.prepare('INSERT OR REPLACE INTO recent_views (profile_id, entity_type, entity_id, viewed_at) VALUES (?, ?, ?, ?)').run(
          profileId, type, id, new Date().toISOString()
        );
        return sendJson(res, 200, entity);
      }

      // Recipe Explorer Graph
      if (pathname === '/api/graph' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const graph = buildProductionGraph(
          db,
          body.profile_id || profileId,
          body.root_id || 'electronic-circuit',
          body.direction || 'upstream',
          Math.min(7, Math.max(1, Number(body.max_depth || 4))),
          body.recipe_overrides || {}
        );
        return sendJson(res, 200, graph);
      }

      // Production Planner (enriched with #1 belt/inserter/pump logistics)
      if (pathname === '/api/planner' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = calculateProduction(db, { ...body, profile_id: body.profile_id || profileId });
        return sendJson(res, 200, enrichPlanWithLogistics(result));
      }

      // #3 Full Multi-Stage Chain Blueprint Generator
      if (pathname === '/api/blueprint/chain' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, buildChainBlueprint(db, { ...body, profile_id: body.profile_id || profileId }));
      }

      // #8 Custom Blueprint Tier Upgrader (with #4 Before/After comparison)
      if (pathname === '/api/blueprint/upgrade' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const upgraded = upgradeBlueprintTiers(body.blueprint_string || '', body);
        let comparison = null;
        try {
          comparison = compareTierUpgrade(db, body.blueprint_string || '', upgraded.blueprint_string, body.profile_id || profileId);
        } catch {
          comparison = null;
        }
        return sendJson(res, 200, { ...upgraded, comparison });
      }

      // #2 Blueprint Book Builder
      if (pathname === '/api/blueprint/build-book' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, buildBlueprintBook(body));
      }

      // #5 Offline Profile Compatibility Checker
      if (pathname === '/api/blueprint/compatibility' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(
          res,
          200,
          checkBlueprintCompatibility(db, body.blueprint_string || '', body.profile_id || profileId)
        );
      }

      // #6 Factorio Upgrade Planner Generator
      if (pathname === '/api/blueprint/upgrade-planner' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, generateUpgradePlannerString(body));
      }

      // #8 Save custom blueprint into offline SQLite library
      if (pathname === '/api/blueprints/library' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const bpStr = String(body.blueprint_string || '').trim();
        const preview = extractBlueprintPreview(db, bpStr, { profile_id: profileId, book_index: 0 });
        const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO blueprint_library (
            id, title, category, description, source_url, author, factorio_version,
            parent_book, is_book, inner_count, entity_count, top_entities_json, tags_json, blueprint_string, imported_at
          ) VALUES (?, ?, ?, ?, 'local-custom', ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          body.title || preview.label || 'Custom Blueprint',
          body.category || 'custom',
          body.description || preview.description || '',
          body.author || 'User',
          preview.factorio_version,
          preview.is_book ? 1 : 0,
          preview.book_entries?.length || 0,
          preview.entity_count,
          JSON.stringify(preview.top_entities || []),
          JSON.stringify(body.tags || ['custom']),
          bpStr,
          now
        );
        return sendJson(res, 201, { id, ok: true, preview });
      }
      if (pathname.startsWith('/api/blueprints/library/') && !pathname.endsWith('/preview') && req.method === 'DELETE') {
        const bpId = decodeURIComponent(pathname.slice('/api/blueprints/library/'.length));
        db.prepare('DELETE FROM blueprint_library WHERE id = ?').run(bpId);
        return sendJson(res, 200, { ok: true });
      }

      // #4 Interactive Technology Tree & Minimal Research Path
      if (pathname === '/api/tech-tree' && req.method === 'GET') {
        const target = url.searchParams.get('target') || '';
        const science = url.searchParams.get('science') || '';
        return sendJson(res, 200, buildTechTree(db, profileId, { target_tech: target, science_filter: science }));
      }

      // #6 Oil & Uranium Balancer
      if (pathname === '/api/oil-balance' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, solveOilBalance(body));
      }
      if (pathname === '/api/uranium-balance' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, solveUraniumBalance(body));
      }

      // #7 Power Grid Calculator
      if (pathname === '/api/power-calc' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, calculatePowerGrid(body.target_mw || 100));
      }

      // #5 Saved Factory Plans + Build Checklist CRUD
      if (pathname === '/api/plans' && req.method === 'GET') {
        const rows = db
          .prepare('SELECT * FROM saved_plans WHERE profile_id = ? ORDER BY updated_at DESC')
          .all(profileId)
          .map((r) => ({
            ...r,
            plan: JSON.parse(r.plan_json || '{}'),
            checklist: JSON.parse(r.checklist_json || '{}'),
          }));
        return sendJson(res, 200, rows);
      }
      if (pathname === '/api/plans' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = `plan-${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO saved_plans (id, profile_id, title, target_item, target_rate_per_min, plan_json, checklist_json, notes, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)
        `).run(
          id,
          body.profile_id || profileId,
          body.title || `${body.target_item} (${body.target_rate_per_min}/мин)`,
          body.target_item || '',
          Number(body.target_rate_per_min || 60),
          JSON.stringify(body.plan || {}),
          body.notes || '',
          now,
          now
        );
        return sendJson(res, 201, { id, ok: true });
      }
      if (pathname.startsWith('/api/plans/') && req.method === 'PUT') {
        const planId = decodeURIComponent(pathname.slice('/api/plans/'.length));
        const body = await readJsonBody(req);
        const now = new Date().toISOString();
        if (body.checklist !== undefined) {
          db.prepare('UPDATE saved_plans SET checklist_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(body.checklist), now, planId);
        }
        if (body.notes !== undefined) {
          db.prepare('UPDATE saved_plans SET notes = ?, updated_at = ? WHERE id = ?').run(String(body.notes), now, planId);
        }
        if (body.title !== undefined) {
          db.prepare('UPDATE saved_plans SET title = ?, updated_at = ? WHERE id = ?').run(String(body.title), now, planId);
        }
        return sendJson(res, 200, { ok: true });
      }
      if (pathname.startsWith('/api/plans/') && req.method === 'DELETE') {
        const planId = decodeURIComponent(pathname.slice('/api/plans/'.length));
        db.prepare('DELETE FROM saved_plans WHERE id = ?').run(planId);
        return sendJson(res, 200, { ok: true });
      }

      // #10 fka-exporter One-Click Install & Auto-Import
      if (pathname === '/api/exporter/status' && req.method === 'GET') {
        const modsDir = getSetting('factorio_mods_path', '') || (process.env.APPDATA ? path.join(process.env.APPDATA, 'Factorio', 'mods') : '');
        const srcModDir = path.join(ROOT, 'factorio-mod', 'fka-exporter_1.0.0');
        const installedDir = modsDir ? path.join(modsDir, 'fka-exporter_1.0.0') : '';
        const scriptOutFile = modsDir ? path.join(path.dirname(modsDir), 'script-output', 'fka-export.json') : '';
        return sendJson(res, 200, {
          source_exists: fs.existsSync(srcModDir),
          mods_dir: modsDir,
          installed: Boolean(installedDir && fs.existsSync(installedDir)),
          export_file: scriptOutFile,
          export_exists: Boolean(scriptOutFile && fs.existsSync(scriptOutFile)),
          export_mtime: scriptOutFile && fs.existsSync(scriptOutFile) ? fs.statSync(scriptOutFile).mtime.toISOString() : null,
        });
      }
      if (pathname === '/api/exporter/install' && req.method === 'POST') {
        const modsDir = getSetting('factorio_mods_path', '') || (process.env.APPDATA ? path.join(process.env.APPDATA, 'Factorio', 'mods') : '');
        if (!modsDir || !fs.existsSync(modsDir)) {
          return sendJson(res, 400, { error: 'Папка mods Factorio не найдена.' });
        }
        const srcModDir = path.join(ROOT, 'factorio-mod', 'fka-exporter_1.0.0');
        const destModDir = path.join(modsDir, 'fka-exporter_1.0.0');
        fs.cpSync(srcModDir, destModDir, { recursive: true, force: true });
        return sendJson(res, 200, { ok: true, installed_path: destModDir });
      }
      if (pathname === '/api/exporter/import-output' && req.method === 'POST') {
        const modsDir = getSetting('factorio_mods_path', '') || (process.env.APPDATA ? path.join(process.env.APPDATA, 'Factorio', 'mods') : '');
        const exportPath = modsDir ? path.join(path.dirname(modsDir), 'script-output', 'fka-export.json') : '';
        if (!exportPath || !fs.existsSync(exportPath)) {
          return sendJson(res, 404, { error: 'Файл script-output/fka-export.json не найден. Выполните /fka-export в игре.' });
        }
        createSnapshot(db, DB_PATH, BACKUP_DIR, profileId, 'Before /fka-export import', 'auto-pre-import');
        const parsed = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
        upsertDataset(db, profileId, parsed, 'fka-exporter:script-output');
        return sendJson(res, 200, { ok: true, path: exportPath });
      }

      // Full Auto-Factory Wizard (optimized chain + unified Blueprint Book)
      if (pathname === '/api/autofactory/build' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, buildAutoFactory(db, { ...body, profile_id: body.profile_id || profileId }));
      }

      // Multi-Criteria Resource Optimizer ("Настройка ресурсов")
      if (pathname === '/api/optimize-resource' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = optimizeResource(db, { ...body, profile_id: body.profile_id || profileId });
        return sendJson(res, 200, result);
      }

      // Efficiency Blueprint Generator & Decoder
      if (pathname === '/api/blueprint/generate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const bp = buildEfficiencyBlueprint(db, { ...body, profile_id: body.profile_id || profileId });
        return sendJson(res, 200, bp);
      }
      if (pathname === '/api/blueprint/decode' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const decoded = decodeBlueprintString(body.blueprint_string || '');
        return sendJson(res, 200, decoded);
      }
      if (pathname === '/api/blueprint/preview' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const preview = extractBlueprintPreview(db, body.blueprint_string || '', {
          profile_id: body.profile_id || profileId,
          book_index: Number(body.book_index || 0),
        });
        return sendJson(res, 200, preview);
      }
      if (pathname.startsWith('/api/blueprints/library/') && pathname.endsWith('/preview') && req.method === 'GET') {
        const bpId = decodeURIComponent(pathname.slice('/api/blueprints/library/'.length, -'/preview'.length));
        const row = db.prepare('SELECT blueprint_string, title FROM blueprint_library WHERE id = ?').get(bpId);
        if (!row) return sendJson(res, 404, { error: 'Blueprint not found' });
        const bookIdx = Number(url.searchParams.get('book_index') || 0);
        const preview = extractBlueprintPreview(db, row.blueprint_string, { profile_id: profileId, book_index: bookIdx });
        return sendJson(res, 200, { ...preview, library_title: row.title, library_id: bpId });
      }
      if (pathname === '/api/blueprints/library' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const cat = (url.searchParams.get('category') || '').trim();
        const onlyBooks = url.searchParams.get('only_books') === 'true';
        const parentBook = (url.searchParams.get('parent_book') || '').trim();
        let sql = `
          SELECT id, title, category, description, source_url, author, factorio_version,
                 parent_book, is_book, inner_count, entity_count, top_entities_json, tags_json, imported_at,
                 LENGTH(blueprint_string) AS string_length
          FROM blueprint_library WHERE 1=1
        `;
        const params = [];
        if (cat && cat !== 'all') { sql += ' AND category = ?'; params.push(cat); }
        if (onlyBooks) { sql += ' AND parent_book IS NULL'; }
        if (parentBook) { sql += ' AND parent_book = ?'; params.push(parentBook); }
        sql += ' ORDER BY is_book DESC, entity_count DESC LIMIT 400';
        let rows = db.prepare(sql).all(...params).map((r) => ({
          ...r,
          is_book: Boolean(r.is_book),
          top_entities: JSON.parse(r.top_entities_json || '[]'),
          tags: JSON.parse(r.tags_json || '[]'),
        }));
        if (q) {
          rows = rows.filter(
            (r) =>
              r.title.toLowerCase().includes(q) ||
              r.description.toLowerCase().includes(q) ||
              r.author.toLowerCase().includes(q) ||
              r.tags.some((t) => String(t).toLowerCase().includes(q))
          );
        }
        const categories = db
          .prepare('SELECT category, COUNT(*) AS count FROM blueprint_library GROUP BY category ORDER BY count DESC')
          .all();
        const total = db.prepare('SELECT COUNT(*) AS c FROM blueprint_library').get().c;
        return sendJson(res, 200, { items: rows, categories, total });
      }
      if (pathname.startsWith('/api/blueprints/library/') && req.method === 'GET') {
        const bpId = decodeURIComponent(pathname.slice('/api/blueprints/library/'.length));
        const row = db.prepare('SELECT * FROM blueprint_library WHERE id = ?').get(bpId);
        if (!row) return sendJson(res, 404, { error: 'Blueprint not found' });
        return sendJson(res, 200, {
          ...row,
          is_book: Boolean(row.is_book),
          top_entities: JSON.parse(row.top_entities_json || '[]'),
          tags: JSON.parse(row.tags_json || '[]'),
        });
      }

      // Mod Manager
      if (pathname === '/api/mods' && req.method === 'GET') {
        return sendJson(res, 200, listModsWithAnalysis(db, profileId));
      }
      if (pathname === '/api/mods/portal/search' && req.method === 'GET') {
        const offline = getSetting('offline_mode', 'true') === 'true';
        const q = url.searchParams.get('q') || '';
        const data = await searchModPortal(q, offline);
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/mods/portal/info' && req.method === 'GET') {
        const offline = getSetting('offline_mode', 'true') === 'true';
        const name = url.searchParams.get('name') || '';
        const data = await lookupModPortal(name, offline);
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/mods/import-json' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.dataset || typeof body.dataset !== 'object') {
          return sendJson(res, 400, { error: 'Expected { dataset: { items, fluids, recipes, technologies, buildings } }' });
        }
        createSnapshot(db, DB_PATH, BACKUP_DIR, body.profile_id || profileId, `Before import ${body.label || 'JSON'}`, 'auto-pre-import');
        upsertDataset(db, body.profile_id || profileId, body.dataset, body.label || 'json-import');
        return sendJson(res, 200, { ok: true });
      }
      if (pathname === '/api/mods/reseed' && req.method === 'POST') {
        createSnapshot(db, DB_PATH, BACKUP_DIR, profileId, 'Before re-sync', 'auto-pre-sync');
        db.close();
        const seeded = seedDatabase(DB_PATH, { skipSnapshot: true });
        db = seeded.db;
        return sendJson(res, 200, { ok: true, integrity: seeded.integrity });
      }

      // Profile Comparison
      if (pathname === '/api/compare' && req.method === 'GET') {
        const left = url.searchParams.get('left') || 'vanilla-2-1';
        const right = url.searchParams.get('right') || 'installed-modpack';
        return sendJson(res, 200, compareProfiles(db, left, right));
      }

      // Update Manager / Snapshots / Integrity
      if (pathname === '/api/snapshots' && req.method === 'GET') {
        return sendJson(res, 200, db.prepare('SELECT * FROM snapshots ORDER BY created_at DESC').all());
      }
      if (pathname === '/api/snapshots' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const snap = createSnapshot(db, DB_PATH, BACKUP_DIR, body.profile_id || profileId, body.label || 'Manual backup', body.reason || 'manual');
        return sendJson(res, 201, snap);
      }
      if (pathname === '/api/snapshots/rollback' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const snap = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(body.snapshot_id);
        if (!snap || !fs.existsSync(snap.backup_path)) return sendJson(res, 404, { error: 'Snapshot file missing' });
        db.close();
        fs.copyFileSync(snap.backup_path, DB_PATH);
        db = openDatabase(DB_PATH);
        return sendJson(res, 200, { ok: true, restored: snap.label, integrity: getIntegrityStatus(db) });
      }
      if (pathname === '/api/integrity' && req.method === 'GET') {
        return sendJson(res, 200, { status: getIntegrityStatus(db), db_path: DB_PATH, size_bytes: fs.statSync(DB_PATH).size });
      }

      // AI Assistant (Ollama + strictly grounded SQLite RAG)
      if (pathname === '/api/ai/status' && req.method === 'GET') {
        const ollamaUrl = getSetting('ollama_url', 'http://127.0.0.1:11434');
        const offline = getSetting('offline_mode', 'true') === 'true';
        if (offline) return sendJson(res, 200, { available: false, models: [], url: ollamaUrl, offline_mode: true });
        const st = await checkOllamaStatus(ollamaUrl);
        return sendJson(res, 200, { ...st, offline_mode: false });
      }
      if (pathname === '/api/ai/ask' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await askAssistant(db, body.profile_id || profileId, body.question || '', {
          ollama_url: body.ollama_url || getSetting('ollama_url', 'http://127.0.0.1:11434'),
          model: body.model || getSetting('ollama_model', 'llama3.2'),
          offline_mode: getSetting('offline_mode', 'true') === 'true',
        });
        return sendJson(res, 200, result);
      }

      // Settings
      if (pathname === '/api/settings' && req.method === 'GET') {
        return sendJson(res, 200, getAllSettings());
      }
      if (pathname === '/api/settings' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
        for (const [k, v] of Object.entries(body)) {
          stmt.run(String(k), String(v));
        }
        return sendJson(res, 200, getAllSettings());
      }

      return sendJson(res, 404, { error: `Unknown endpoint: ${pathname}` });
    }

    // Serve compiled React frontend (SPA fallback)
    if (fs.existsSync(DIST_DIR)) {
      if (pathname !== '/' && serveStaticFile(res, DIST_DIR, pathname.slice(1))) return;
      if (serveStaticFile(res, DIST_DIR, 'index.html')) return;
    }

    sendJson(res, 200, {
      app: 'Factorio Knowledge Assistant API',
      status: 'running',
      note: 'Run "npm run build" to serve the UI directly from this server.',
    });
  } catch (err) {
    console.error('[API ERROR]', err);
    sendJson(res, 500, { error: err?.message || String(err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Factorio Knowledge Assistant server listening on http://127.0.0.1:${PORT}`);
});
