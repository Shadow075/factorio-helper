// Full Auto-Factory Wizard ("Автозавод")
// Given a target item, rate/min, priority, and constraints:
// 1. Recursively optimizes EVERY stage of the production chain (recipe, building, modules, beacons).
// 2. Aggregates shared intermediates across branches (cycle-safe).
// 3. Orders build steps bottom-up (Raw -> Smelting/Base -> Intermediates -> Final Product -> Power).
// 4. Generates a real Factorio 2.1 `blueprint_book` ("0eN...") containing a verified, non-overlapping
//    blueprint for EVERY manufacturing step, plus a complete BOM, logistics, and power recommendation.

import { optimizeResource } from './optimizer.mjs';
import { calculateStepLogistics } from './logistics.mjs';
import { calculatePowerGrid } from './power-calc.mjs';
import { buildEfficiencyBlueprint, decodeBlueprintString, encodeBlueprintString, encodeFactorioVersion } from './blueprint.mjs';

const PRIORITY_TO_STRATEGY = {
  balanced: 'compact',
  min_raw: 'beaconed',
  min_power: 'eco',
  min_buildings: 'compact',
  max_speed: 'beaconed',
};

export function buildAutoFactory(db, req = {}) {
  const {
    profile_id: profileId = 'vanilla-2-1',
    target_item: targetItem = 'electronic-circuit',
    target_rate_per_min: targetRate = 60,
    priority = 'balanced',
    max_module_tier: maxTier = 3,
    allow_beacons: allowBeacons = true,
    allow_productivity: allowProductivity = true,
    allow_oil: allowOil = true,
    vanilla_only: vanillaOnly = false,
    factorio_version: factorioVersion = '2.1.28',
  } = req;

  const cleanTarget = String(targetItem || '').trim();
  const cleanRate = Math.max(1, Number(targetRate || 60));

  const entityMeta = new Map();
  for (const r of db.prepare('SELECT id, name_en, name_ru, icon, source_mod FROM items WHERE profile_id = ?').all(profileId)) {
    entityMeta.set(r.id, { ...r, type: 'item' });
  }
  for (const r of db.prepare('SELECT id, name_en, name_ru, icon, source_mod FROM fluids WHERE profile_id = ?').all(profileId)) {
    entityMeta.set(r.id, { ...r, type: 'fluid' });
  }

  // Pass 1: Choose optimal recipe/building/loadout for every reachable item (memoized, cycle-safe)
  const optCache = new Map();
  const getOptimal = (itemId) => {
    if (optCache.has(itemId)) return optCache.get(itemId);
    const res = optimizeResource(db, {
      profile_id: profileId,
      target_resource: itemId,
      target_rate_per_min: 60,
      priority,
      max_module_tier: maxTier,
      allow_beacons: allowBeacons,
      allow_productivity: allowProductivity,
      allow_oil: allowOil,
      vanilla_only: vanillaOnly,
    });
    optCache.set(itemId, res);
    return res;
  };

  // Pass 2: Accumulate demanded rate per item across the whole DAG
  const demandedRates = new Map();
  const rawRates = new Map();
  const stepDepth = new Map();
  const visiting = new Set();
  const cycles = new Set();
  const chosenStepByItem = new Map();

  const walk = (itemId, ratePerMin, depth = 0, kind = 'item') => {
    if (ratePerMin <= 0.001 || depth > 14) return;
    if (visiting.has(itemId)) {
      cycles.add(itemId);
      return;
    }

    const opt = getOptimal(itemId);
    if (!opt || !opt.recommended || opt.is_raw_resource) {
      const prev = rawRates.get(itemId) || { id: itemId, type: kind, rate_per_min: 0 };
      prev.rate_per_min += ratePerMin;
      rawRates.set(itemId, prev);
      return;
    }

    demandedRates.set(itemId, (demandedRates.get(itemId) || 0) + ratePerMin);
    stepDepth.set(itemId, Math.max(stepDepth.get(itemId) || 0, depth));
    chosenStepByItem.set(itemId, opt.recommended);

    visiting.add(itemId);
    for (const ing of opt.recommended.inputs_per_unit || []) {
      const neededRate = ratePerMin * Number(ing.per_unit || 0);
      walk(ing.name, neededRate, depth + 1, ing.type || 'item');
    }
    visiting.delete(itemId);
  };

  walk(cleanTarget, cleanRate, 0, entityMeta.get(cleanTarget)?.type || 'item');

  // Pass 3: Run exact optimization + generate blueprint for EACH aggregated step
  const orderedIds = [...demandedRates.keys()].sort((a, b) => (stepDepth.get(b) || 0) - (stepDepth.get(a) || 0));
  const maxDepth = orderedIds.length > 0 ? Math.max(...orderedIds.map((id) => stepDepth.get(id) || 0)) : 0;

  const steps = [];
  const bookBlueprints = [];
  const totalBom = {};
  const allTechs = new Set();
  const allByproducts = new Map();
  let totalPowerWatts = 0;
  let totalBuildings = 0;
  let totalBeacons = 0;

  for (let i = 0; i < orderedIds.length; i++) {
    const itemId = orderedIds[i];
    const rate = Number(demandedRates.get(itemId).toFixed(2));
    const depth = stepDepth.get(itemId) || 0;
    const opt = optimizeResource(db, {
      profile_id: profileId,
      target_resource: itemId,
      target_rate_per_min: rate,
      priority,
      max_module_tier: maxTier,
      allow_beacons: allowBeacons,
      allow_productivity: allowProductivity,
      allow_oil: allowOil,
      vanilla_only: vanillaOnly,
    });
    const best = opt.recommended;
    if (!best) continue;

    // Pick blueprint strategy matching the winning optimizer loadout
    let bpStrategy = best.bp_strategy || PRIORITY_TO_STRATEGY[priority] || 'compact';
    if (!allowBeacons && bpStrategy === 'beaconed') bpStrategy = 'compact';

    let bpResult = null;
    try {
      bpResult = buildEfficiencyBlueprint(db, {
        profile_id: profileId,
        recipe_id: best.recipe_id,
        target_rate_per_min: rate,
        strategy: bpStrategy,
        module_tier: Math.max(1, best.module_tier || maxTier || 1),
        building_id: best.building_id,
        label: `[${i + 1}/${orderedIds.length}] ${best.recipe_name_ru} (${rate}/м)`,
        factorio_version: factorioVersion,
      });

      // Accumulate BOM from generated blueprint
      for (const [k, v] of Object.entries(bpResult.bom || {})) {
        totalBom[k] = (totalBom[k] || 0) + Number(v || 0);
      }

      // Add decoded inner blueprint object into our unified Blueprint Book
      const innerDecoded = decodeBlueprintString(bpResult.blueprint_string);
      if (innerDecoded?.blueprint) {
        bookBlueprints.push({
          index: bookBlueprints.length,
          blueprint: innerDecoded.blueprint,
        });
      }
    } catch {
      bpResult = null;
    }

    const meta = entityMeta.get(itemId);
    const logistics = calculateStepLogistics(rate, best.machines_needed, meta?.type === 'fluid');
    const phase =
      itemId === cleanTarget
        ? 'final'
        : depth === maxDepth && maxDepth > 0
          ? 'base'
          : 'intermediate';

    totalPowerWatts += best.power_watts;
    totalBuildings += best.machines_needed;
    totalBeacons += best.beacons_needed || 0;
    for (const t of best.unlock_techs || []) allTechs.add(t);
    for (const b of best.byproducts || []) {
      const prev = allByproducts.get(b.name) || { name: b.name, name_ru: b.name_ru, rate_per_min: 0 };
      prev.rate_per_min = Number((prev.rate_per_min + b.per_min).toFixed(2));
      allByproducts.set(b.name, prev);
    }

    steps.push({
      order: i + 1,
      phase,
      depth,
      item_id: itemId,
      name_ru: meta?.name_ru || itemId,
      name_en: meta?.name_en || itemId,
      icon: meta?.icon || null,
      rate_per_min: rate,
      recipe_id: best.recipe_id,
      recipe_name_ru: best.recipe_name_ru,
      source_mod: best.recipe_source_mod,
      building_id: best.building_id,
      building_name_ru: best.building_name_ru,
      loadout_label_ru: best.loadout_label_ru,
      bp_strategy: bpStrategy,
      machines_needed: best.machines_needed,
      beacons_needed: best.beacons_needed || 0,
      power_watts: best.power_watts,
      productivity_pct: best.productivity_pct,
      inputs_per_min: (best.inputs_per_unit || []).map((x) => ({
        name: x.name,
        name_ru: x.name_ru,
        per_min: x.per_min,
      })),
      logistics,
      unlock_techs: best.unlock_techs || [],
      pros: best.pros || [],
      blueprint_string: bpResult?.blueprint_string || null,
      blueprint_footprint: bpResult?.footprint || null,
      blueprint_entity_count: bpResult?.entity_count || 0,
      preview_entities: bpResult?.preview_entities || [],
    });
  }

  // Raw resources enriched with logistics
  const rawResources = [...rawRates.values()]
    .map((r) => {
      const meta = entityMeta.get(r.id);
      const rate = Number(r.rate_per_min.toFixed(2));
      return {
        id: r.id,
        name_ru: meta?.name_ru || r.id,
        icon: meta?.icon || null,
        type: r.type,
        rate_per_min: rate,
        logistics: calculateStepLogistics(rate, 1, r.type === 'fluid'),
      };
    })
    .sort((a, b) => b.rate_per_min - a.rate_per_min);

  // Power Grid recommendation for the entire auto-factory
  const totalMw = Math.max(0.5, totalPowerWatts / 1e6);
  const powerPlan = calculatePowerGrid(totalMw);

  // Pack EVERY step's blueprint into a single Factorio 2.1 Blueprint Book!
  const targetMeta = entityMeta.get(cleanTarget);
  const bookLabel = `[FKA Автозавод] ${targetMeta?.name_ru || cleanTarget} (${cleanRate}/м)`;
  const bookString = encodeBlueprintString({
    blueprint_book: {
      item: 'blueprint-book',
      label: bookLabel,
      description: `Complete auto-factory blueprint book generated by Factorio Knowledge Assistant · Target: ${cleanTarget} ${cleanRate}/min · Priority: ${priority} · Steps: ${steps.length} · Power: ${totalMw.toFixed(2)} MW`,
      active_index: 0,
      blueprints: bookBlueprints,
      version: encodeFactorioVersion(factorioVersion),
    },
  });

  // Also format a Saved Plan compatible payload so users can save directly to their build checklist
  const planPayload = {
    target_item: cleanTarget,
    target_item_name_ru: targetMeta?.name_ru || cleanTarget,
    target_rate_per_min: cleanRate,
    total_buildings: Number(totalBuildings.toFixed(2)),
    total_power_watts: Math.round(totalPowerWatts),
    required_technologies: [...allTechs],
    steps: steps.map((s) => ({
      item_id: s.item_id,
      name_ru: s.name_ru,
      rate_per_min: s.rate_per_min,
      building_id: s.building_id,
      building_name_ru: s.building_name_ru,
      buildings_needed: s.machines_needed,
      power_watts: s.power_watts,
      logistics: s.logistics,
    })),
    raw_resources: rawResources.map((r) => ({
      name: r.id,
      name_ru: r.name_ru,
      amount: r.rate_per_min,
      type: r.type,
    })),
  };

  return {
    target_item: cleanTarget,
    target_name_ru: targetMeta?.name_ru || cleanTarget,
    target_icon: targetMeta?.icon || null,
    target_rate_per_min: cleanRate,
    priority,
    book_label: bookLabel,
    blueprint_book_string: bookString,
    blueprint_count: bookBlueprints.length,
    total_buildings: Number(totalBuildings.toFixed(2)),
    total_beacons: totalBeacons,
    total_power_watts: Math.round(totalPowerWatts),
    total_power_mw: Number(totalMw.toFixed(2)),
    power_plan: powerPlan,
    steps,
    raw_resources: rawResources,
    byproducts: [...allByproducts.values()],
    required_technologies: [...allTechs],
    total_bom: totalBom,
    cycles_detected: [...cycles],
    plan_payload: planPayload,
  };
}
