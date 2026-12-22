// Cycle-safe Production Dependency Graph Engine (upstream & downstream DAG builder)

export function buildProductionGraph(db, profileId, rootId, direction = 'upstream', maxDepth = 4, recipeOverrides = {}) {
  const entityMeta = new Map();
  for (const it of db.prepare('SELECT id, name_en, name_ru, source_mod, icon, category FROM items WHERE profile_id = ?').all(profileId)) {
    entityMeta.set(it.id, { entity_type: 'item', ...it });
  }
  for (const fl of db.prepare('SELECT id, name_en, name_ru, source_mod, icon, subgroup AS category FROM fluids WHERE profile_id = ?').all(profileId)) {
    entityMeta.set(fl.id, { entity_type: 'fluid', ...fl });
  }

  const recipes = db
    .prepare('SELECT id, name_en, name_ru, category, source_mod, icon, energy_required, ingredients_json, results_json FROM recipes WHERE profile_id = ?')
    .all(profileId)
    .map((r) => ({
      ...r,
      ingredients: JSON.parse(r.ingredients_json || '[]'),
      results: JSON.parse(r.results_json || '[]'),
    }));

  const recipesByProduct = new Map();
  const recipesByIngredient = new Map();
  for (const r of recipes) {
    for (const prod of r.results) {
      if (!recipesByProduct.has(prod.name)) recipesByProduct.set(prod.name, []);
      recipesByProduct.get(prod.name).push(r);
    }
    for (const ing of r.ingredients) {
      if (!recipesByIngredient.has(ing.name)) recipesByIngredient.set(ing.name, []);
      recipesByIngredient.get(ing.name).push(r);
    }
  }

  const nodes = new Map();
  const edges = [];
  const edgeKeys = new Set();
  const cyclesDetected = [];
  const altRecipes = {};

  const ensureNode = (id, depth, isCycle = false) => {
    if (!nodes.has(id)) {
      const m = entityMeta.get(id);
      const candidates = recipesByProduct.get(id) || [];
      if (candidates.length > 1) {
        altRecipes[id] = candidates.map((c) => ({ id: c.id, name_en: c.name_en, name_ru: c.name_ru, source_mod: c.source_mod }));
      }
      nodes.set(id, {
        id,
        entity_type: m?.entity_type || 'item',
        label_en: m?.name_en || id,
        label_ru: m?.name_ru || id,
        source_mod: m?.source_mod || 'base',
        icon: m?.icon || null,
        depth,
        is_cycle: isCycle,
        meta: {
          category: m?.category || 'item',
          recipe_count: candidates.length,
        },
      });
    } else if (isCycle) {
      nodes.get(id).is_cycle = true;
    }
  };

  if (direction === 'downstream') {
    ensureNode(rootId, 0);
    const queue = [{ id: rootId, depth: 0 }];
    const visited = new Set([rootId]);
    while (queue.length > 0 && nodes.size < 80) {
      const { id, depth } = queue.shift();
      if (depth >= maxDepth) continue;
      const consumers = (recipesByIngredient.get(id) || []).slice(0, 12);
      for (const rec of consumers) {
        for (const prod of rec.results) {
          const isCycle = visited.has(prod.name) && prod.name === rootId;
          ensureNode(prod.name, depth + 1, isCycle);
          const ek = `${id}->${prod.name}:${rec.id}`;
          if (!edgeKeys.has(ek)) {
            edgeKeys.add(ek);
            edges.push({
              id: ek,
              source: id,
              target: prod.name,
              relation: 'produces',
              label: `${prod.expected_amount ?? prod.amount ?? 1}× (${rec.name_ru})`,
              recipe_id: rec.id,
              amount: prod.expected_amount ?? prod.amount ?? 1,
              is_cycle: isCycle,
            });
          }
          if (isCycle) {
            cyclesDetected.push(`${id} → ${prod.name}`);
          } else if (!visited.has(prod.name)) {
            visited.add(prod.name);
            queue.push({ id: prod.name, depth: depth + 1 });
          }
        }
      }
    }
  } else {
    const visiting = new Set();
    const expand = (itemId, depth) => {
      if (nodes.size > 90) return;
      if (visiting.has(itemId)) {
        cyclesDetected.push(itemId);
        ensureNode(itemId, depth, true);
        return;
      }
      ensureNode(itemId, depth, false);
      if (depth >= maxDepth) return;

      const candidates = recipesByProduct.get(itemId) || [];
      if (candidates.length === 0) return;

      const override = recipeOverrides[itemId];
      const chosen =
        (override && candidates.find((c) => c.id === override)) ||
        candidates.find((c) => c.id === itemId) ||
        candidates[0];

      visiting.add(itemId);
      nodes.get(itemId).meta.active_recipe = chosen.id;
      nodes.get(itemId).meta.active_recipe_mod = chosen.source_mod;

      for (const ing of chosen.ingredients) {
        const isCycle = visiting.has(ing.name);
        const ek = `${ing.name}->${itemId}:${chosen.id}`;
        if (!edgeKeys.has(ek)) {
          edgeKeys.add(ek);
          edges.push({
            id: ek,
            source: ing.name,
            target: itemId,
            relation: 'ingredient',
            label: `${ing.amount}×`,
            recipe_id: chosen.id,
            amount: ing.amount,
            is_cycle: isCycle,
          });
        }
        if (isCycle) {
          cyclesDetected.push(`${ing.name} → ${itemId}`);
          ensureNode(ing.name, depth + 1, true);
        } else {
          expand(ing.name, depth + 1);
        }
      }
      visiting.delete(itemId);
    };
    expand(rootId, 0);
  }

  return {
    root_id: rootId,
    direction,
    nodes: [...nodes.values()],
    edges,
    cycles_detected: [...new Set(cyclesDetected)],
    alternative_recipes: altRecipes,
  };
}
