// Production Chain Planner Engine
// Computes exact crafting rates, intermediate items, raw resources, machine counts,
// energy draw (W/kW/MW), speed & productivity bonuses, catalyst/byproduct handling,
// cycle prevention, required technologies, and alternative variant comparison.

export function calculateProduction(db, req) {
  const {
    profile_id: profileId,
    target_item: targetItem,
    target_rate_per_min: targetRate = 60,
    recipe_overrides: recipeOverrides = {},
    building_overrides: buildingOverrides = {},
    speed_bonus: speedBonus = 0,
    productivity_bonus: productivityBonus = 0,
  } = req;

  const recipes = db
    .prepare('SELECT id, name_en, name_ru, category, categories_json, energy_required, allow_productivity, source_mod, icon, ingredients_json, results_json FROM recipes WHERE profile_id = ?')
    .all(profileId)
    .map((r) => ({
      ...r,
      allow_productivity: Boolean(r.allow_productivity),
      categories: JSON.parse(r.categories_json || '[]'),
      ingredients: JSON.parse(r.ingredients_json || '[]'),
      results: JSON.parse(r.results_json || '[]'),
    }));

  const buildings = db
    .prepare('SELECT id, name_en, name_ru, building_type, crafting_speed, COALESCE(energy_usage_watts, 0) AS energy_usage_watts, energy_usage, energy_source_type, crafting_categories_json, module_slots, icon FROM buildings WHERE profile_id = ? ORDER BY crafting_speed ASC')
    .all(profileId)
    .map((b) => ({
      ...b,
      categories: JSON.parse(b.crafting_categories_json || '[]'),
    }));

  const entityNames = new Map();
  for (const row of db.prepare('SELECT id, name_en, name_ru, icon FROM items WHERE profile_id = ?').all(profileId)) {
    entityNames.set(row.id, { name_en: row.name_en, name_ru: row.name_ru, icon: row.icon, type: 'item' });
  }
  for (const row of db.prepare('SELECT id, name_en, name_ru, icon FROM fluids WHERE profile_id = ?').all(profileId)) {
    entityNames.set(row.id, { name_en: row.name_en, name_ru: row.name_ru, icon: row.icon, type: 'fluid' });
  }

  const recipeTechs = new Map();
  for (const row of db.prepare("SELECT source_id, target_id FROM relationships WHERE profile_id = ? AND relation = 'unlocks'").all(profileId)) {
    if (!recipeTechs.has(row.target_id)) recipeTechs.set(row.target_id, []);
    recipeTechs.get(row.target_id).push(row.source_id);
  }

  const recipesByProduct = new Map();
  const alternativeRecipes = {};
  for (const r of recipes) {
    for (const prod of r.results) {
      if (!recipesByProduct.has(prod.name)) recipesByProduct.set(prod.name, []);
      recipesByProduct.get(prod.name).push(r);
    }
  }
  for (const [prod, list] of recipesByProduct.entries()) {
    if (list.length > 1) {
      alternativeRecipes[prod] = list.map((r) => ({ id: r.id, name_en: r.name_en, name_ru: r.name_ru, source_mod: r.source_mod }));
    }
  }

  const compatibleBuildings = (recipe) => {
    const cats = recipe.categories?.length ? recipe.categories : [recipe.category];
    return buildings.filter((b) => cats.some((c) => b.categories.includes(c)));
  };

  const stepsMap = new Map();
  const rawMap = new Map();
  const byproductMap = new Map();
  const reqTechs = new Set();
  const cycles = new Set();
  const visiting = new Set();

  const solve = (itemId, ratePerMin, kind = 'item', depth = 0) => {
    if (ratePerMin <= 0.0001 || depth > 25) return;
    if (visiting.has(itemId)) {
      cycles.add(itemId);
      return;
    }

    const candidates = recipesByProduct.get(itemId) || [];
    if (candidates.length === 0) {
      const prev = rawMap.get(itemId) || { type: kind, name: itemId, amount: 0 };
      prev.amount += ratePerMin;
      rawMap.set(itemId, prev);
      return;
    }

    const ov = recipeOverrides[itemId];
    const chosen =
      (ov && candidates.find((r) => r.id === ov)) ||
      candidates.find((r) => r.id === itemId) ||
      candidates[0];

    const targetRes = chosen.results.find((r) => r.name === itemId) || chosen.results[0];
    const expectedOut = Number(targetRes.expected_amount ?? targetRes.amount ?? 1);
    const catalyst = Number(targetRes.ignored_by_productivity ?? 0);
    const prodMult = chosen.allow_productivity ? 1 + Math.max(0, Number(productivityBonus)) : 1;
    const effectiveOut = Math.max(0, expectedOut - catalyst) * prodMult + catalyst;
    if (effectiveOut <= 0.00001) return;

    const craftsPerMin = ratePerMin / effectiveOut;

    const compat = compatibleBuildings(chosen);
    const bOv = buildingOverrides[chosen.id];
    const bldg = (bOv && compat.find((b) => b.id === bOv)) || compat[0] || null;
    const baseSpeed = bldg?.crafting_speed || 1;
    const effSpeed = baseSpeed * Math.max(0.05, 1 + Number(speedBonus));
    const craftsPerBldgPerMin = (60 / Math.max(0.01, chosen.energy_required)) * effSpeed;
    const buildingsNeeded = craftsPerMin / craftsPerBldgPerMin;
    const powerWatts = buildingsNeeded * (bldg?.energy_usage_watts || 0);

    const techs = recipeTechs.get(chosen.id) || [];
    for (const t of techs) reqTechs.add(t);

    const scaledIngs = chosen.ingredients.map((i) => ({
      type: i.type || 'item',
      name: i.name,
      amount: Number((i.amount * craftsPerMin).toFixed(4)),
    }));

    const localByproducts = [];
    for (const res of chosen.results) {
      if (res.name !== itemId) {
        const bpRate = Number(((res.expected_amount ?? res.amount ?? 1) * craftsPerMin).toFixed(4));
        localByproducts.push({ type: res.type || 'item', name: res.name, amount: bpRate });
        const prev = byproductMap.get(res.name) || { type: res.type || 'item', name: res.name, amount: 0 };
        prev.amount += bpRate;
        byproductMap.set(res.name, prev);
      }
    }

    const meta = entityNames.get(itemId);
    const existing = stepsMap.get(itemId) || {
      item_id: itemId,
      name_en: meta?.name_en || itemId,
      name_ru: meta?.name_ru || itemId,
      icon: meta?.icon || chosen.icon || null,
      recipe_id: chosen.id,
      recipe_name_ru: chosen.name_ru,
      source_mod: chosen.source_mod,
      category: chosen.category,
      building_id: bldg?.id || null,
      building_name_ru: bldg?.name_ru || bldg?.id || 'Вручную',
      compatible_buildings: compat.map((b) => ({ id: b.id, name_ru: b.name_ru, crafting_speed: b.crafting_speed, energy_usage_watts: b.energy_usage_watts })),
      energy_required: chosen.energy_required,
      rate_per_min: 0,
      crafts_per_min: 0,
      buildings_needed: 0,
      power_watts: 0,
      effective_speed: Number(effSpeed.toFixed(3)),
      effective_productivity: Number((prodMult - 1).toFixed(3)),
      allow_productivity: chosen.allow_productivity,
      byproducts: [],
      ingredients: [],
      required_techs: techs,
      depth,
    };
    existing.rate_per_min += ratePerMin;
    existing.crafts_per_min += craftsPerMin;
    existing.buildings_needed += buildingsNeeded;
    existing.power_watts += powerWatts;
    existing.byproducts = localByproducts;
    existing.ingredients = scaledIngs;
    stepsMap.set(itemId, existing);

    visiting.add(itemId);
    for (const ing of scaledIngs) {
      solve(ing.name, ing.amount, ing.type, depth + 1);
    }
    visiting.delete(itemId);
  };

  solve(targetItem, Number(targetRate), 'item', 0);

  const steps = [...stepsMap.values()]
    .map((s) => ({
      ...s,
      rate_per_min: Number(s.rate_per_min.toFixed(2)),
      crafts_per_min: Number(s.crafts_per_min.toFixed(2)),
      buildings_needed: Number(s.buildings_needed.toFixed(2)),
      power_watts: Number(s.power_watts.toFixed(0)),
    }))
    .sort((a, b) => a.depth - b.depth);

  const rawResources = [...rawMap.values()]
    .map((r) => ({
      ...r,
      name_ru: entityNames.get(r.name)?.name_ru || r.name,
      icon: entityNames.get(r.name)?.icon || null,
      amount: Number(r.amount.toFixed(2)),
    }))
    .sort((a, b) => b.amount - a.amount);

  const byproducts = [...byproductMap.values()].map((b) => ({
    ...b,
    name_ru: entityNames.get(b.name)?.name_ru || b.name,
    icon: entityNames.get(b.name)?.icon || null,
    amount: Number(b.amount.toFixed(2)),
  }));

  const totalBuildings = Number(steps.reduce((acc, s) => acc + s.buildings_needed, 0).toFixed(2));
  const totalPowerWatts = Number(steps.reduce((acc, s) => acc + s.power_watts, 0).toFixed(0));
  const totalTimeSec = targetRate > 0 ? Number(((60 / targetRate) * (steps[0]?.energy_required || 0.5)).toFixed(2)) : 0;

  return {
    target_item: targetItem,
    target_item_name_ru: entityNames.get(targetItem)?.name_ru || targetItem,
    target_rate_per_min: Number(targetRate),
    steps,
    raw_resources: rawResources,
    byproducts,
    total_buildings: totalBuildings,
    total_power_watts: totalPowerWatts,
    unit_craft_time_sec: totalTimeSec,
    required_technologies: [...reqTechs],
    cycles_detected: [...cycles],
    alternative_recipes: alternativeRecipes,
  };
}
