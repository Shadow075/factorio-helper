// #3 Full Multi-Stage Chain Blueprint Generator & #8 Blueprint Tier Upgrader
// Builds a real, ratioed multi-step production block (e.g. copper-cable -> electronic-circuit)
// with zero tile overlaps and valid Factorio 2.1 "0eN..." blueprint strings.

import { encodeBlueprintString, encodeFactorioVersion, decodeBlueprintString } from './blueprint.mjs';

const DIR = { NORTH: 0, EAST: 4, SOUTH: 8, WEST: 12 };

const BELT_TIERS = ['transport-belt', 'fast-transport-belt', 'express-transport-belt', 'turbo-transport-belt'];
const UNDERGROUND_TIERS = ['underground-belt', 'fast-underground-belt', 'express-underground-belt', 'turbo-underground-belt'];
const SPLITTER_TIERS = ['splitter', 'fast-splitter', 'express-splitter', 'turbo-splitter'];
const ASSEMBLER_TIERS = ['assembling-machine-1', 'assembling-machine-2', 'assembling-machine-3'];
const FURNACE_TIERS = ['stone-furnace', 'steel-furnace', 'electric-furnace'];

export function buildChainBlueprint(db, req = {}) {
  const {
    profile_id: profileId = 'vanilla-2-1',
    target_item: targetItem = 'electronic-circuit',
    target_rate_per_min: targetRate = 60,
    max_stages: maxStages = 2,
    factorio_version: factorioVersion = '2.1.28',
  } = req;

  // Walk upstream 1..maxStages crafting steps (excluding raw ores/fluids)
  const recipesByProd = new Map();
  for (const r of db.prepare('SELECT * FROM recipes WHERE profile_id = ?').all(profileId)) {
    const rec = {
      ...r,
      categories: JSON.parse(r.categories_json || '[]'),
      ingredients: JSON.parse(r.ingredients_json || '[]'),
      results: JSON.parse(r.results_json || '[]'),
    };
    for (const p of rec.results) {
      if (!recipesByProd.has(p.name)) recipesByProd.set(p.name, []);
      recipesByProd.get(p.name).push(rec);
    }
  }

  const bldgs = db.prepare('SELECT * FROM buildings WHERE profile_id = ?').all(profileId).map((b) => ({
    ...b,
    categories: JSON.parse(b.crafting_categories_json || '[]'),
    width: Math.max(1, Number(b.width || 3)),
    height: Math.max(1, Number(b.height || 3)),
    crafting_speed: Number(b.crafting_speed || 1),
  }));

  const stagesMap = new Map();
  const visiting = new Set();
  const collectStage = (itemId, ratePerMin, depth) => {
    if (depth >= maxStages || visiting.has(itemId) || stagesMap.size >= 4) return;
    const cands = recipesByProd.get(itemId) || [];
    if (cands.length === 0) return;
    const chosen = cands.find((c) => c.id === itemId) || cands[0];
    // Skip oil/fluid-only recipes in simple solid belt bus blocks
    if (chosen.category === 'oil-processing') return;

    const prod = chosen.results.find((r) => r.name === itemId) || chosen.results[0];
    const outAmt = Number(prod.expected_amount ?? prod.amount ?? 1);
    const craftsPerMin = ratePerMin / Math.max(0.01, outAmt);

    const compat = bldgs.filter((b) => (chosen.categories.length ? chosen.categories : [chosen.category]).some((c) => b.categories.includes(c)));
    const machine = compat.find((b) => b.id === 'assembling-machine-2') || compat[0] || {
      id: 'assembling-machine-2', name_ru: 'Сборочный автомат 2', building_type: 'assembling-machine', crafting_speed: 0.75, width: 3, height: 3,
    };
    const count = Math.max(1, Math.min(12, Math.ceil(craftsPerMin / ((60 / Math.max(0.01, chosen.energy_required)) * machine.crafting_speed))));

    const existing = stagesMap.get(chosen.id);
    if (existing) {
      existing.rate_per_min += ratePerMin;
      existing.count = Math.min(12, Math.max(existing.count, count));
    } else {
      stagesMap.set(chosen.id, {
        depth,
        recipe: chosen,
        machine,
        rate_per_min: Number(ratePerMin.toFixed(1)),
        count,
      });
    }

    visiting.add(itemId);
    for (const ing of chosen.ingredients) {
      if (ing.type !== 'fluid') {
        collectStage(ing.name, ing.amount * craftsPerMin, depth + 1);
      }
    }
    visiting.delete(itemId);
  };

  collectStage(targetItem, Number(targetRate), 0);
  const stages = [...stagesMap.values()].sort((a, b) => b.depth - a.depth);
  if (stages.length === 0) {
    throw new Error(`Не удалось построить цепочку чертежа для "${targetItem}".`);
  }

  // Place each stage as a clean horizontal row stacked vertically with bus lanes between them
  const occupied = new Set();
  const entities = [];
  const preview = [];
  const bom = {};
  let nextNum = 1;

  const place = (name, tx, ty, w, h, kind, opts = {}) => {
    for (let x = tx; x < tx + w; x++) {
      for (let y = ty; y < ty + h; y++) {
        if (occupied.has(`${x},${y}`)) return false;
      }
    }
    for (let x = tx; x < tx + w; x++) {
      for (let y = ty; y < ty + h; y++) {
        occupied.add(`${x},${y}`);
      }
    }
    const ent = { entity_number: nextNum++, name, position: { x: tx + w / 2, y: ty + h / 2 } };
    if (opts.direction !== undefined) ent.direction = opts.direction;
    if (opts.recipe && opts.isFurnace !== true) ent.recipe = opts.recipe;
    entities.push(ent);
    preview.push({ id: ent.entity_number, name, kind, x: tx, y: ty, w, h, direction: opts.direction ?? 0, hasModules: false, moduleName: null });
    bom[name] = (bom[name] || 0) + 1;
    return true;
  };

  let curY = 0;
  let maxW = 0;
  for (const st of stages) {
    const mw = st.machine.width;
    const mh = st.machine.height;
    const rowW = st.count * mw;
    maxW = Math.max(maxW, rowW);

    // Input belt row (curY), input inserters (curY+1), machines (curY+2..curY+2+mh-1), output inserters (curY+2+mh), output belt (curY+3+mh)
    for (let x = 0; x < rowW; x++) {
      place('fast-transport-belt', x, curY, 1, 1, 'belt-in', { direction: DIR.EAST });
    }
    for (let i = 0; i < st.count; i++) {
      const mx = i * mw;
      const midX = mx + Math.floor(mw / 2);
      place('fast-inserter', midX, curY + 1, 1, 1, 'inserter', { direction: DIR.SOUTH });
      place(st.machine.id, mx, curY + 2, mw, mh, 'machine', {
        recipe: st.recipe.id,
        isFurnace: st.machine.building_type === 'furnace',
      });
      place('fast-inserter', midX, curY + 2 + mh, 1, 1, 'inserter', { direction: DIR.SOUTH });
      if (i % 2 === 0 && mx !== midX) {
        place('medium-electric-pole', mx, curY + 1, 1, 1, 'pole');
      }
    }
    for (let x = 0; x < rowW; x++) {
      place('fast-transport-belt', x, curY + 3 + mh, 1, 1, 'belt-out', { direction: DIR.EAST });
    }
    curY += mh + 5;
  }

  const label = `[FKA Chain] ${targetItem} (${targetRate}/м, ${stages.length} этап.)`;
  const bpStr = encodeBlueprintString({
    blueprint: {
      item: 'blueprint',
      label,
      description: `Multi-stage ratioed blueprint generated by Factorio Knowledge Assistant: ${stages.map((s) => `${s.count}×${s.recipe.id}`).join(' -> ')}`,
      entities,
      version: encodeFactorioVersion(factorioVersion),
    },
  });

  return {
    blueprint_string: bpStr,
    label,
    stages: stages.map((s) => ({
      recipe_id: s.recipe.id,
      recipe_name_ru: s.recipe.name_ru,
      machine_id: s.machine.id,
      machine_name_ru: s.machine.name_ru,
      count: s.count,
      rate_per_min: s.rate_per_min,
    })),
    width: maxW,
    height: Math.max(1, curY - 1),
    entity_count: entities.length,
    bom,
    preview_entities: preview,
  };
}

/**
 * #8 Upgrades or downgrades belts, underground belts, splitters, assemblers, furnaces, and inserters
 * inside ANY Factorio 0eN... blueprint string!
 */
export function upgradeBlueprintTiers(bpString, opts = {}) {
  const { belt_tier: beltTier, assembler_tier: asmTier, furnace_tier: furTier, inserter_tier: insTier } = opts;
  const decoded = decodeBlueprintString(bpString);
  let replacedCount = 0;

  const mapName = (name) => {
    if (beltTier && BELT_TIERS.includes(name) && BELT_TIERS.includes(beltTier)) {
      const idx = BELT_TIERS.indexOf(beltTier);
      if (name !== beltTier) { replacedCount++; return beltTier; }
      return name;
    }
    if (beltTier && UNDERGROUND_TIERS.includes(name)) {
      const idx = BELT_TIERS.indexOf(beltTier);
      const next = UNDERGROUND_TIERS[Math.max(0, idx)];
      if (name !== next) { replacedCount++; return next; }
    }
    if (beltTier && SPLITTER_TIERS.includes(name)) {
      const idx = BELT_TIERS.indexOf(beltTier);
      const next = SPLITTER_TIERS[Math.max(0, idx)];
      if (name !== next) { replacedCount++; return next; }
    }
    if (asmTier && ASSEMBLER_TIERS.includes(name) && ASSEMBLER_TIERS.includes(asmTier)) {
      if (name !== asmTier) { replacedCount++; return asmTier; }
    }
    if (furTier && FURNACE_TIERS.includes(name) && FURNACE_TIERS.includes(furTier)) {
      if (name !== furTier) { replacedCount++; return furTier; }
    }
    if (insTier && ['inserter', 'fast-inserter', 'bulk-inserter'].includes(name)) {
      if (name !== insTier) { replacedCount++; return insTier; }
    }
    return name;
  };

  const walk = (node) => {
    if (node?.blueprint?.entities) {
      for (const e of node.blueprint.entities) {
        if (e?.name) e.name = mapName(e.name);
      }
    }
    if (node?.blueprint_book?.blueprints) {
      for (const ch of node.blueprint_book.blueprints) walk(ch);
    }
  };
  walk(decoded);

  return {
    blueprint_string: encodeBlueprintString(decoded),
    replaced_count: replacedCount,
    label: decoded.blueprint?.label || decoded.blueprint_book?.label || 'Upgraded Blueprint',
  };
}
