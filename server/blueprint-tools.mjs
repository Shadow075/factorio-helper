// Advanced Blueprint Tools:
// - #2 Blueprint Book Builder (packs multiple 0eN... strings into one Factorio 2.1 blueprint_book)
// - #4 Tier Upgrade Before/After Comparison (speed, power, entity delta)
// - #5 Offline Profile Compatibility Checker (entities & recipes vs active SQLite profile)
// - #6 Factorio `upgrade_planner` String Generator (0eN... for bot upgrades)

import { decodeBlueprintString, encodeBlueprintString, encodeFactorioVersion } from './blueprint.mjs';

const BELT_TIERS = ['transport-belt', 'fast-transport-belt', 'express-transport-belt', 'turbo-transport-belt'];
const UNDERGROUND_TIERS = ['underground-belt', 'fast-underground-belt', 'express-underground-belt', 'turbo-underground-belt'];
const SPLITTER_TIERS = ['splitter', 'fast-splitter', 'express-splitter', 'turbo-splitter'];
const ASSEMBLER_TIERS = ['assembling-machine-1', 'assembling-machine-2', 'assembling-machine-3'];
const FURNACE_TIERS = ['stone-furnace', 'steel-furnace', 'electric-furnace'];
const INSERTER_TIERS = ['inserter', 'fast-inserter', 'bulk-inserter'];

/**
 * #2 Packs multiple blueprint entries into a single Factorio 2.1 `blueprint_book` string.
 */
export function buildBlueprintBook({ title = 'Моя книга чертежей', description = '', items = [], factorio_version = '2.1.28' }) {
  const blueprints = [];
  for (const item of items) {
    const rawStr = typeof item === 'string' ? item : item.blueprint_string;
    if (!rawStr || !String(rawStr).trim().startsWith('0')) continue;
    try {
      const decoded = decodeBlueprintString(rawStr);
      if (decoded.blueprint) {
        if (item.title) decoded.blueprint.label = item.title;
        blueprints.push({ index: blueprints.length, blueprint: decoded.blueprint });
      } else if (decoded.blueprint_book) {
        blueprints.push({ index: blueprints.length, blueprint_book: decoded.blueprint_book });
      }
    } catch {
      // skip invalid entries safely
    }
  }
  if (blueprints.length === 0) {
    throw new Error('Не выбрано ни одного корректного чертежа для книги.');
  }
  const bookObj = {
    blueprint_book: {
      item: 'blueprint-book',
      label: title,
      description: description || `Собрано в Factorio Knowledge Assistant (${blueprints.length} эл.)`,
      active_index: 0,
      blueprints,
      version: encodeFactorioVersion(factorio_version),
    },
  };
  return {
    blueprint_string: encodeBlueprintString(bookObj),
    title,
    count: blueprints.length,
  };
}

/**
 * #5 Checks every entity and recipe inside a blueprint (or book) against the active SQLite profile.
 */
export function checkBlueprintCompatibility(db, bpString, profileId = 'vanilla-2-1') {
  const decoded = decodeBlueprintString(bpString);
  const entityNames = new Map();
  const recipeNames = new Map();

  const walk = (node) => {
    if (node?.blueprint?.entities) {
      for (const e of node.blueprint.entities) {
        if (e?.name) entityNames.set(e.name, (entityNames.get(e.name) || 0) + 1);
        if (e?.recipe) recipeNames.set(e.recipe, (recipeNames.get(e.recipe) || 0) + 1);
      }
    }
    if (node?.blueprint_book?.blueprints) {
      for (const ch of node.blueprint_book.blueprints) walk(ch);
    }
  };
  walk(decoded);

  const knownEntities = new Set();
  for (const r of db.prepare('SELECT id FROM items WHERE profile_id = ?').all(profileId)) knownEntities.add(r.id);
  for (const r of db.prepare('SELECT id FROM buildings WHERE profile_id = ?').all(profileId)) knownEntities.add(r.id);
  // Common rails/signals/pipes/tiles that may not appear in the buildings subset
  const commonExtras = [
    'straight-rail', 'curved-rail', 'curved-rail-a', 'curved-rail-b', 'half-diagonal-rail',
    'rail-signal', 'rail-chain-signal', 'train-stop', 'stone-wall', 'gate',
    'wooden-chest', 'iron-chest', 'steel-chest', 'passive-provider-chest', 'active-provider-chest',
    'storage-chest', 'buffer-chest', 'requester-chest', 'roboport', 'pipe', 'pipe-to-ground',
    'pump', 'storage-tank', 'offshore-pump', 'heat-pipe', 'gun-turret', 'laser-turret',
    'flamethrower-turret', 'artillery-turret', 'arithmetic-combinator', 'decider-combinator',
    'constant-combinator', 'small-lamp', 'programmable-speaker', 'power-switch',
    'splitter', 'fast-splitter', 'express-splitter', 'turbo-splitter',
    'underground-belt', 'fast-underground-belt', 'express-underground-belt', 'turbo-underground-belt',
    'transport-belt', 'fast-transport-belt', 'express-transport-belt', 'turbo-transport-belt',
  ];
  for (const x of commonExtras) knownEntities.add(x);

  const knownRecipes = new Set();
  for (const r of db.prepare('SELECT id FROM recipes WHERE profile_id = ?').all(profileId)) knownRecipes.add(r.id);

  const missingEntities = [];
  for (const [name, count] of entityNames.entries()) {
    if (!knownEntities.has(name)) missingEntities.push({ name, count });
  }
  const missingRecipes = [];
  for (const [name, count] of recipeNames.entries()) {
    if (!knownRecipes.has(name)) missingRecipes.push({ name, count });
  }

  const totalUnique = entityNames.size + recipeNames.size;
  const okUnique = totalUnique - missingEntities.length - missingRecipes.length;
  const compatPct = totalUnique > 0 ? Math.round((okUnique / totalUnique) * 100) : 100;

  return {
    profile_id: profileId,
    compatible: missingEntities.length === 0 && missingRecipes.length === 0,
    compatibility_pct: compatPct,
    checked_entities: entityNames.size,
    checked_recipes: recipeNames.size,
    missing_entities: missingEntities.sort((a, b) => b.count - a.count),
    missing_recipes: missingRecipes.sort((a, b) => b.count - a.count),
  };
}

/**
 * #4 Estimates Before/After throughput & power impact when upgrading tiers inside a blueprint.
 */
export function compareTierUpgrade(db, bpString, upgradedString, profileId = 'vanilla-2-1') {
  const bldgs = new Map();
  for (const b of db.prepare('SELECT id, crafting_speed, energy_usage_watts, belt_speed FROM buildings WHERE profile_id = ?').all(profileId)) {
    bldgs.set(b.id, {
      speed: Number(b.crafting_speed || 1),
      watts: Number(b.energy_usage_watts || 0),
      belt_speed: Number(b.belt_speed || 0),
    });
  }

  const BELT_WPS = {
    'transport-belt': 15,
    'fast-transport-belt': 30,
    'express-transport-belt': 45,
    'turbo-transport-belt': 60,
  };

  const measure = (str) => {
    const decoded = decodeBlueprintString(str);
    let totalWatts = 0;
    let machineCount = 0;
    let sumSpeed = 0;
    let maxBeltSpeed = 0;
    const counts = {};
    const walk = (node) => {
      if (node?.blueprint?.entities) {
        for (const e of node.blueprint.entities) {
          const n = e?.name || '';
          counts[n] = (counts[n] || 0) + 1;
          const info = bldgs.get(n);
          if (info) {
            totalWatts += info.watts;
            if (info.speed > 0 && /assembling-machine|furnace|chemical-plant|oil-refinery|centrifuge/.test(n)) {
              machineCount++;
              sumSpeed += info.speed;
            }
          }
          if (BELT_WPS[n]) maxBeltSpeed = Math.max(maxBeltSpeed, BELT_WPS[n]);
        }
      }
      if (node?.blueprint_book?.blueprints) {
        for (const ch of node.blueprint_book.blueprints) walk(ch);
      }
    };
    walk(decoded);
    return {
      total_watts: Math.round(totalWatts),
      avg_machine_speed: machineCount > 0 ? Number((sumSpeed / machineCount).toFixed(2)) : 0,
      max_belt_rate_per_sec: maxBeltSpeed,
      machine_count: machineCount,
      counts,
    };
  };

  const before = measure(bpString);
  const after = measure(upgradedString);
  const powerDeltaPct = before.total_watts > 0 ? Number((((after.total_watts - before.total_watts) / before.total_watts) * 100).toFixed(1)) : 0;
  const speedDeltaPct = before.avg_machine_speed > 0 ? Number((((after.avg_machine_speed - before.avg_machine_speed) / before.avg_machine_speed) * 100).toFixed(1)) : 0;

  return {
    before,
    after,
    power_delta_pct: powerDeltaPct,
    speed_delta_pct: speedDeltaPct,
  };
}

/**
 * #6 Generates an authentic Factorio 2.1 `upgrade_planner` string ("0eN...")
 * so construction bots upgrade an already-built factory in one drag.
 */
export function generateUpgradePlannerString(opts = {}) {
  const { belt_tier, assembler_tier, furnace_tier, inserter_tier, label, factorio_version = '2.1.28' } = opts;
  const mappers = [];
  let idx = 0;

  const pushMap = (from, to) => {
    if (!from || !to || from === to) return;
    mappers.push({
      index: idx++,
      from: { type: 'entity', name: from },
      to: { type: 'entity', name: to },
    });
  };

  if (belt_tier && BELT_TIERS.includes(belt_tier)) {
    const ti = BELT_TIERS.indexOf(belt_tier);
    for (let i = 0; i < BELT_TIERS.length; i++) {
      if (i !== ti) {
        pushMap(BELT_TIERS[i], belt_tier);
        pushMap(UNDERGROUND_TIERS[i], UNDERGROUND_TIERS[ti]);
        pushMap(SPLITTER_TIERS[i], SPLITTER_TIERS[ti]);
      }
    }
  }
  if (assembler_tier && ASSEMBLER_TIERS.includes(assembler_tier)) {
    for (const src of ASSEMBLER_TIERS) pushMap(src, assembler_tier);
  }
  if (furnace_tier && FURNACE_TIERS.includes(furnace_tier)) {
    for (const src of FURNACE_TIERS) pushMap(src, furnace_tier);
  }
  if (inserter_tier && INSERTER_TIERS.includes(inserter_tier)) {
    for (const src of INSERTER_TIERS) pushMap(src, inserter_tier);
  }

  if (mappers.length === 0) {
    throw new Error('Выберите хотя бы один тип замены (ленты, автоматы, печи или манипуляторы).');
  }

  const plannerObj = {
    upgrade_planner: {
      item: 'upgrade-planner',
      label: label || '[FKA] Планировщик улучшений',
      settings: {
        mappers: mappers.slice(0, 24),
      },
      version: encodeFactorioVersion(factorio_version),
    },
  };

  return {
    blueprint_string: encodeBlueprintString(plannerObj),
    mapper_count: Math.min(24, mappers.length),
    mappers: mappers.slice(0, 24),
  };
}
