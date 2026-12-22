// #4 Interactive Technology Tree & Minimal Research Path Engine

export function buildTechTree(db, profileId, opts = {}) {
  const { target_tech: targetTech = '', science_filter: scienceFilter = '', max_nodes: maxNodes = 250 } = opts;

  const rows = db
    .prepare('SELECT id, name_en, name_ru, icon, prerequisites_json, effects_json, unit_json, research_trigger_json, source_mod FROM technologies WHERE profile_id = ?')
    .all(profileId);

  const byId = new Map();
  for (const r of rows) {
    const unit = r.unit_json ? JSON.parse(r.unit_json) : null;
    const prereqs = JSON.parse(r.prerequisites_json || '[]');
    const effects = JSON.parse(r.effects_json || '[]');
    const sciencePacks = unit?.ingredients?.map((i) => i.name) || [];
    byId.set(r.id, {
      id: r.id,
      name_en: r.name_en,
      name_ru: r.name_ru,
      icon: r.icon || null,
      source_mod: r.source_mod,
      prerequisites: prereqs,
      effects,
      unit,
      science_packs: sciencePacks,
      research_trigger: r.research_trigger_json ? JSON.parse(r.research_trigger_json) : null,
      depth: 0,
    });
  }

  // Compute topological depth (longest prerequisite path)
  const depthMemo = new Map();
  const getDepth = (id, seen = new Set()) => {
    if (depthMemo.has(id)) return depthMemo.get(id);
    if (seen.has(id)) return 0;
    const t = byId.get(id);
    if (!t || t.prerequisites.length === 0) {
      depthMemo.set(id, 0);
      return 0;
    }
    seen.add(id);
    let maxD = 0;
    for (const p of t.prerequisites) {
      if (byId.has(p)) maxD = Math.max(maxD, getDepth(p, seen) + 1);
    }
    seen.delete(id);
    depthMemo.set(id, maxD);
    return maxD;
  };
  for (const t of byId.values()) t.depth = getDepth(t.id);

  // If targetTech specified, extract minimal prerequisite subgraph and sum total flasks & research time!
  let selectedIds = null;
  let pathSummary = null;
  if (targetTech && byId.has(targetTech)) {
    selectedIds = new Set();
    const visit = (id) => {
      if (selectedIds.has(id) || !byId.has(id)) return;
      selectedIds.add(id);
      for (const p of byId.get(id).prerequisites) visit(p);
    };
    visit(targetTech);

    const totalPacks = {};
    let totalTimeSec = 0;
    for (const id of selectedIds) {
      const t = byId.get(id);
      const count = Number(t.unit?.count || 0);
      const time = Number(t.unit?.time || 0);
      if (count > 0 && t.unit?.ingredients) {
        totalTimeSec += count * time;
        for (const ing of t.unit.ingredients) {
          totalPacks[ing.name] = (totalPacks[ing.name] || 0) + count * Number(ing.amount || 1);
        }
      }
    }
    pathSummary = {
      target_tech: targetTech,
      target_name_ru: byId.get(targetTech).name_ru,
      techs_required: selectedIds.size,
      total_time_sec: totalTimeSec,
      total_science_packs: totalPacks,
    };
  }

  let nodes = [...byId.values()];
  if (selectedIds) {
    nodes = nodes.filter((n) => selectedIds.has(n.id));
  } else if (scienceFilter) {
    nodes = nodes.filter((n) => n.science_packs.includes(scienceFilter));
  }
  nodes.sort((a, b) => a.depth - b.depth || a.name_ru.localeCompare(b.name_ru));
  nodes = nodes.slice(0, maxNodes);

  const nodeIdSet = new Set(nodes.map((n) => n.id));
  const edges = [];
  for (const n of nodes) {
    for (const p of n.prerequisites) {
      if (nodeIdSet.has(p)) {
        edges.push({ source: p, target: n.id });
      }
    }
  }

  const allSciencePacks = [...new Set([...byId.values()].flatMap((t) => t.science_packs))].sort();

  return {
    nodes,
    edges,
    science_packs: allSciencePacks,
    path_summary: pathSummary,
    total_techs: byId.size,
  };
}
