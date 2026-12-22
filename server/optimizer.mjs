// Multi-Criteria Resource Optimizer ("Настройка ресурсов")
// Evaluates every real recipe × compatible building × module/beacon loadout
// for producing a target item/fluid in the active SQLite profile, scores each option
// against the user's priority preset & constraints, and explains why the winner is best.

const MODULE_SPECS = {
  0: { speed: 0, prod: 0, prodSpeed: 0, prodPower: 0, effPower: 0, speedPower: 0 },
  1: { speed: 0.2, prod: 0.04, prodSpeed: -0.05, prodPower: 0.4, effPower: -0.3, speedPower: 0.5 },
  2: { speed: 0.3, prod: 0.06, prodSpeed: -0.1, prodPower: 0.6, effPower: -0.4, speedPower: 0.6 },
  3: { speed: 0.5, prod: 0.1, prodSpeed: -0.15, prodPower: 0.8, effPower: -0.5, speedPower: 0.7 },
};

const OIL_TOKENS = new Set([
  'crude-oil', 'heavy-oil', 'light-oil', 'petroleum-gas', 'plastic-bar', 'lubricant',
]);

const PRIORITY_WEIGHTS = {
  balanced: { raw: 0.32, power: 0.30, buildings: 0.22, simplicity: 0.16 },
  min_raw: { raw: 0.62, power: 0.12, buildings: 0.12, simplicity: 0.14 },
  min_power: { raw: 0.18, power: 0.62, buildings: 0.10, simplicity: 0.10 },
  min_buildings: { raw: 0.15, power: 0.15, buildings: 0.58, simplicity: 0.12 },
  max_speed: { raw: 0.20, power: 0.08, buildings: 0.62, simplicity: 0.10 },
};

const LOADOUTS = [
  { id: 'base', label_ru: 'Без модулей', label_en: 'No modules', bpStrategy: 'compact' },
  { id: 'efficiency', label_ru: 'Модули эффективности', label_en: 'Efficiency modules', bpStrategy: 'eco' },
  { id: 'productivity', label_ru: 'Модули продуктивности', label_en: 'Productivity modules', bpStrategy: 'beaconed' },
  { id: 'speed', label_ru: 'Модули скорости', label_en: 'Speed modules', bpStrategy: 'compact' },
  { id: 'beaconed', label_ru: 'Продуктивность + маяки скорости', label_en: 'Productivity + Speed Beacons', bpStrategy: 'beaconed' },
];

export function optimizeResource(db, req) {
  const {
    profile_id: profileId = 'vanilla-2-1',
    target_resource: targetResource,
    target_rate_per_min: targetRate = 60,
    priority = 'balanced', // balanced | min_raw | min_power | min_buildings | max_speed
    max_module_tier: maxTier = 3,
    allow_beacons: allowBeacons = true,
    allow_productivity: allowProductivity = true,
    allow_oil: allowOil = true,
    vanilla_only: vanillaOnly = false,
  } = req;

  const targetId = String(targetResource || '').trim();
  if (!targetId) throw new Error('Укажите идентификатор ресурса.');

  const itemMeta =
    db.prepare("SELECT id, name_en, name_ru, icon, source_mod, 'item' AS entity_type FROM items WHERE profile_id = ? AND id = ?").get(profileId, targetId) ||
    db.prepare("SELECT id, name_en, name_ru, icon, source_mod, 'fluid' AS entity_type FROM fluids WHERE profile_id = ? AND id = ?").get(profileId, targetId);

  // Load all candidate recipes producing targetId
  const rels = db
    .prepare("SELECT DISTINCT source_id FROM relationships WHERE profile_id = ? AND relation = 'produces' AND target_id = ?")
    .all(profileId, targetId);

  let recipes = rels
    .map((r) => db.prepare('SELECT * FROM recipes WHERE profile_id = ? AND id = ?').get(profileId, r.source_id))
    .filter(Boolean)
    .map((r) => ({
      ...r,
      allow_productivity: Boolean(r.allow_productivity),
      categories: JSON.parse(r.categories_json || '[]'),
      ingredients: JSON.parse(r.ingredients_json || '[]'),
      results: JSON.parse(r.results_json || '[]'),
    }));

  if (vanillaOnly) {
    recipes = recipes.filter((r) => r.source_mod === 'base');
  }
  if (!allowOil) {
    recipes = recipes.filter((r) => !r.ingredients.some((i) => OIL_TOKENS.has(i.name)));
  }

  // Raw-resource fallback (e.g., iron-ore, crude-oil, water)
  if (recipes.length === 0) {
    return {
      target_resource: targetId,
      target_name_ru: itemMeta?.name_ru || targetId,
      target_name_en: itemMeta?.name_en || targetId,
      target_icon: itemMeta?.icon || null,
      target_rate_per_min: Number(targetRate),
      priority,
      is_raw_resource: true,
      recommended: null,
      candidates: [],
      summary_ru: allowOil
        ? `Ресурс "${itemMeta?.name_ru || targetId}" не имеет рецептов крафта в активном профиле — добывается напрямую (буры / насосы / скважины).`
        : `При отключённой нефтепереработке доступных рецептов для "${itemMeta?.name_ru || targetId}" не найдено.`,
      alternative_resources: db
        .prepare("SELECT DISTINCT target_id FROM relationships WHERE profile_id = ? AND relation = 'produces' LIMIT 15")
        .all(profileId)
        .map((x) => x.target_id),
    };
  }

  const buildings = db
    .prepare('SELECT * FROM buildings WHERE profile_id = ?')
    .all(profileId)
    .map((b) => ({
      ...b,
      categories: JSON.parse(b.crafting_categories_json || '[]'),
      module_slots: Number(b.module_slots || 0),
      crafting_speed: Number(b.crafting_speed || 1),
      energy_usage_watts: Number(b.energy_usage_watts || 100000),
    }));

  // Unlocking techs lookup
  const recipeTechs = new Map();
  for (const row of db.prepare("SELECT source_id, target_id FROM relationships WHERE profile_id = ? AND relation = 'unlocks'").all(profileId)) {
    if (!recipeTechs.has(row.target_id)) recipeTechs.set(row.target_id, []);
    recipeTechs.get(row.target_id).push(row.source_id);
  }

  // Name lookup for ingredients/byproducts
  const names = new Map();
  for (const r of db.prepare('SELECT id, name_ru FROM items WHERE profile_id = ?').all(profileId)) names.set(r.id, r.name_ru);
  for (const r of db.prepare('SELECT id, name_ru FROM fluids WHERE profile_id = ?').all(profileId)) names.set(r.id, r.name_ru);

  const tier = Math.max(0, Math.min(3, Number(maxTier)));
  const ms = MODULE_SPECS[tier];
  const candidates = [];

  for (const rec of recipes) {
    const prodRes = rec.results.find((r) => r.name === targetId);
    if (!prodRes) continue;
    const expectedOut = Number(prodRes.expected_amount ?? prodRes.amount ?? 1);
    const catalyst = Number(prodRes.ignored_by_productivity ?? 0);
    if (expectedOut <= 0) continue;

    const cats = rec.categories.length ? rec.categories : [rec.category];
    const compat = buildings.filter((b) => cats.some((c) => b.categories.includes(c)));
    if (compat.length === 0) continue;

    // Evaluate top compatible buildings (fastest, lowest power, most slots)
    const uniqueBldgs = new Map();
    for (const b of compat) uniqueBldgs.set(b.id, b);
    const techList = recipeTechs.get(rec.id) || [];

    for (const bldg of uniqueBldgs.values()) {
      for (const lo of LOADOUTS) {
        if (lo.id !== 'base' && (tier === 0 || bldg.module_slots === 0)) continue;
        if (lo.id === 'productivity' && (!allowProductivity || !rec.allow_productivity)) continue;
        if (lo.id === 'beaconed' && (!allowBeacons || !allowProductivity || !rec.allow_productivity)) continue;

        let speedMod = 0;
        let prodMod = 0;
        let powerMod = 0;
        let beaconCountPerMachine = 0;
        let moduleDescRu = 'Без модулей';
        let moduleItem = null;

        if (lo.id === 'efficiency') {
          powerMod += ms.effPower * bldg.module_slots;
          moduleItem = tier === 1 ? 'efficiency-module' : `efficiency-module-${tier}`;
          moduleDescRu = `${bldg.module_slots}× эффективность T${tier}`;
        } else if (lo.id === 'productivity') {
          prodMod += ms.prod * bldg.module_slots;
          speedMod += ms.prodSpeed * bldg.module_slots;
          powerMod += ms.prodPower * bldg.module_slots;
          moduleItem = tier === 1 ? 'productivity-module' : `productivity-module-${tier}`;
          moduleDescRu = `${bldg.module_slots}× продуктивность T${tier}`;
        } else if (lo.id === 'speed') {
          speedMod += ms.speed * bldg.module_slots;
          powerMod += ms.speedPower * bldg.module_slots;
          moduleItem = tier === 1 ? 'speed-module' : `speed-module-${tier}`;
          moduleDescRu = `${bldg.module_slots}× скорость T${tier}`;
        } else if (lo.id === 'beaconed') {
          prodMod += ms.prod * bldg.module_slots;
          speedMod += ms.prodSpeed * bldg.module_slots;
          powerMod += ms.prodPower * bldg.module_slots;
          beaconCountPerMachine = 2;
          const bStrength = 1.5 / Math.sqrt(beaconCountPerMachine); // Factorio 2.0/2.1 diminishing returns
          speedMod += beaconCountPerMachine * bStrength * (2 * ms.speed);
          powerMod += beaconCountPerMachine * bStrength * (2 * ms.speedPower);
          moduleItem = tier === 1 ? 'productivity-module' : `productivity-module-${tier}`;
          moduleDescRu = `${bldg.module_slots}× прод. T${tier} + маяки ск. T${tier}`;
        }

        const effSpeed = Math.max(0.2, bldg.crafting_speed * (1 + speedMod));
        const effPowerMult = Math.max(0.2, 1 + powerMod); // Factorio -80% hard cap
        const effectiveOut = Math.max(0, expectedOut - catalyst) * (1 + prodMod) + catalyst;

        const craftsPerMinPerM = (60 / Math.max(0.01, rec.energy_required)) * effSpeed;
        const outPerMinPerM = craftsPerMinPerM * effectiveOut;
        const machinesNeeded = Number(targetRate) / Math.max(0.0001, outPerMinPerM);
        const beaconUnits = lo.id === 'beaconed' ? Math.max(1, Math.ceil(machinesNeeded * 0.5) + 1) : 0;
        const totalPowerWatts = machinesNeeded * bldg.energy_usage_watts * effPowerMult + beaconUnits * 480000;
        const energyPerUnitKj = ((totalPowerWatts / 1000) * 60) / Math.max(0.0001, Number(targetRate));

        const totalCraftsPerMin = Number(targetRate) / Math.max(0.0001, effectiveOut);
        const rawInputsTotal = rec.ingredients.reduce((acc, i) => acc + i.amount * totalCraftsPerMin, 0);
        const inputsPerUnit = rec.ingredients.map((i) => ({
          type: i.type,
          name: i.name,
          name_ru: names.get(i.name) || i.name,
          per_unit: Number(((i.amount * totalCraftsPerMin) / Number(targetRate)).toFixed(3)),
          per_min: Number((i.amount * totalCraftsPerMin).toFixed(2)),
        }));
        const byproducts = rec.results
          .filter((r) => r.name !== targetId)
          .map((r) => ({
            type: r.type,
            name: r.name,
            name_ru: names.get(r.name) || r.name,
            per_min: Number(((r.expected_amount ?? r.amount ?? 1) * totalCraftsPerMin).toFixed(2)),
          }));

        candidates.push({
          key: `${rec.id}:${bldg.id}:${lo.id}`,
          recipe_id: rec.id,
          recipe_name_ru: rec.name_ru || rec.id,
          recipe_source_mod: rec.source_mod,
          building_id: bldg.id,
          building_name_ru: bldg.name_ru || bldg.id,
          building_icon: bldg.icon || null,
          loadout_id: lo.id,
          loadout_label_ru: moduleDescRu,
          bp_strategy: lo.bpStrategy,
          module_tier: lo.id === 'base' ? 0 : tier,
          module_item: moduleItem,
          machines_needed: Number(machinesNeeded.toFixed(2)),
          beacons_needed: beaconUnits,
          power_watts: Math.round(totalPowerWatts),
          energy_per_unit_kj: Number(energyPerUnitKj.toFixed(1)),
          raw_inputs_per_min: Number(rawInputsTotal.toFixed(2)),
          inputs_per_unit: inputsPerUnit,
          byproducts,
          effective_speed: Number(effSpeed.toFixed(2)),
          productivity_pct: Math.round(prodMod * 100),
          power_mod_pct: Math.round((effPowerMult - 1) * 100),
          requires_oil: rec.ingredients.some((i) => OIL_TOKENS.has(i.name)),
          unlock_techs: techList,
          complexity_score: Math.min(1, techList.length === 0 ? 1 : techList.length === 1 ? 0.78 : 0.6) * (lo.id === 'beaconed' ? 0.65 : 1),
          score: 0,
          pros: [],
        });
      }
    }
  }

  if (candidates.length === 0) {
    return {
      target_resource: targetId,
      target_name_ru: itemMeta?.name_ru || targetId,
      target_name_en: itemMeta?.name_en || targetId,
      target_icon: itemMeta?.icon || null,
      target_rate_per_min: Number(targetRate),
      priority,
      is_raw_resource: false,
      recommended: null,
      candidates: [],
      summary_ru: 'Подходящие комбинации зданий и модулей не найдены при текущих ограничениях.',
      alternative_resources: [],
    };
  }

  // Normalize metrics across candidates to score fairly (0..100)
  const minRaw = Math.max(0.01, Math.min(...candidates.map((c) => c.raw_inputs_per_min || 0.01)));
  const minPow = Math.max(1, Math.min(...candidates.map((c) => c.power_watts || 1)));
  const minBld = Math.max(0.01, Math.min(...candidates.map((c) => c.machines_needed || 0.01)));
  const w = PRIORITY_WEIGHTS[priority] || PRIORITY_WEIGHTS.balanced;

  for (const c of candidates) {
    const rawScore = minRaw / Math.max(0.01, c.raw_inputs_per_min);
    const powScore = minPow / Math.max(1, c.power_watts);
    const bldScore = minBld / Math.max(0.01, c.machines_needed);
    const total = w.raw * rawScore + w.power * powScore + w.buildings * bldScore + w.simplicity * c.complexity_score;
    c.score = Number((total * 100).toFixed(1));

    const pros = [];
    if (c.raw_inputs_per_min <= minRaw * 1.02) pros.push('Минимум сырья');
    if (c.power_watts <= minPow * 1.05) pros.push('Минимум энергии');
    if (c.machines_needed <= minBld * 1.1) pros.push('Минимум зданий');
    if (c.productivity_pct > 0) pros.push(`+${c.productivity_pct}% продуктивность`);
    if (c.power_mod_pct < 0) pros.push(`${c.power_mod_pct}% потребление`);
    if (c.unlock_techs.length === 0) pros.push('Без технологий');
    if (c.byproducts.length > 0) pros.push(`Побочный продукт: ${c.byproducts.map((b) => b.name_ru).join(', ')}`);
    c.pros = pros;
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const baseOption = candidates.find((c) => c.loadout_id === 'base') || candidates[candidates.length - 1];

  const reasons = [];
  if (best.power_watts < baseOption.power_watts) {
    const pct = Math.round(((baseOption.power_watts - best.power_watts) / baseOption.power_watts) * 100);
    reasons.push(`экономия энергии ${pct}% относительно базовой сборки`);
  }
  if (best.raw_inputs_per_min < baseOption.raw_inputs_per_min) {
    const pct = Math.round(((baseOption.raw_inputs_per_min - best.raw_inputs_per_min) / baseOption.raw_inputs_per_min) * 100);
    reasons.push(`экономия входящих ресурсов ${pct}%`);
  }
  if (best.machines_needed < baseOption.machines_needed) {
    reasons.push(`в ${(baseOption.machines_needed / Math.max(0.01, best.machines_needed)).toFixed(1)}× меньше зданий`);
  }

  const summaryRu =
    `Оптимальный способ для «${itemMeta?.name_ru || targetId}» (${targetRate}/мин): ` +
    `рецепт «${best.recipe_name_ru}» в «${best.building_name_ru}» (${best.loadout_label_ru})` +
    (reasons.length ? ` — ${reasons.join(', ')}.` : '.');

  return {
    target_resource: targetId,
    target_name_ru: itemMeta?.name_ru || targetId,
    target_name_en: itemMeta?.name_en || targetId,
    target_icon: itemMeta?.icon || null,
    target_rate_per_min: Number(targetRate),
    priority,
    is_raw_resource: false,
    recommended: best,
    candidates: candidates.slice(0, 24),
    total_evaluated: candidates.length,
    recipe_count: recipes.length,
    summary_ru: summaryRu,
    baseline: baseOption,
  };
}
