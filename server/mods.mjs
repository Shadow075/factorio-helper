// Mod Manager, Dependency Analyzer, Profile Comparison, and Factorio Mod Portal Client

function parseLooseVersion(v) {
  const parts = String(v || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function cmpVersion(a, b) {
  const pa = parseLooseVersion(a);
  const pb = parseLooseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export function analyzeModDependencies(deps, installedMap) {
  const missing = [];
  const conflicts = [];
  const incompatible = [];
  const re = /^([!?~+]|\(\?\))?\s*([A-Za-z0-9 _-]+?)(?:\s*(>=|>|<=|<|=)\s*(\d+(?:\.\d+)*))?$/;

  for (const raw of deps || []) {
    const line = String(raw).trim();
    const m = line.match(re);
    if (!m) continue;
    const prefix = m[1] || '';
    const name = m[2].trim();
    const op = m[3];
    const reqVer = m[4];

    if (prefix === '!') {
      if (installedMap.has(name)) {
        incompatible.push(`${name} (установлен ${installedMap.get(name)})`);
      }
      continue;
    }
    const optional = prefix === '?' || prefix === '(?)';
    const instVer = installedMap.get(name);
    if (!instVer) {
      if (!optional && name !== 'base') missing.push(line);
      continue;
    }
    if (op && reqVer) {
      const c = cmpVersion(instVer, reqVer);
      const ok =
        op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : c === 0;
      if (!ok) {
        conflicts.push(`${line} (установлен ${instVer})`);
      }
    }
  }
  return { missing_dependencies: missing, version_conflicts: conflicts, incompatible_mods: incompatible };
}

export function listModsWithAnalysis(db, profileId) {
  const rows = db.prepare('SELECT * FROM mods WHERE profile_id = ? ORDER BY enabled DESC, name ASC').all(profileId);
  const installedMap = new Map([['base', '2.1.28']]);
  for (const r of rows) {
    if (r.installed) installedMap.set(r.name, r.version);
  }
  return rows.map((r) => {
    const deps = JSON.parse(r.dependencies_json || '[]');
    const analysis = analyzeModDependencies(deps, installedMap);
    return {
      name: r.name,
      version: r.version,
      title: r.title,
      author: r.author,
      description: r.description,
      factorio_version: r.factorio_version,
      homepage: r.homepage,
      dependencies: deps,
      enabled: Boolean(r.enabled),
      installed: Boolean(r.installed),
      imported: Boolean(r.imported),
      archive_path: r.archive_path,
      file_size: r.file_size,
      fingerprint: r.fingerprint,
      is_asset_pack: Boolean(r.is_asset_pack),
      extracted_counts: JSON.parse(r.extracted_counts_json || '{}'),
      ...analysis,
    };
  });
}

export function compareProfiles(db, leftId, rightId) {
  const fetchIds = (table, pid) =>
    new Set(db.prepare(`SELECT id FROM ${table} WHERE profile_id = ?`).all(pid).map((r) => r.id));
  const diff = (a, b) => [...a].filter((x) => !b.has(x)).sort();

  const lItems = fetchIds('items', leftId);
  const rItems = fetchIds('items', rightId);
  const lFluids = fetchIds('fluids', leftId);
  const rFluids = fetchIds('fluids', rightId);
  const lRecipes = fetchIds('recipes', leftId);
  const rRecipes = fetchIds('recipes', rightId);
  const lTechs = fetchIds('technologies', leftId);
  const rTechs = fetchIds('technologies', rightId);
  const lBldgs = fetchIds('buildings', leftId);
  const rBldgs = fetchIds('buildings', rightId);

  const changedRecipes = [];
  for (const id of lRecipes) {
    if (!rRecipes.has(id)) continue;
    const l = db
      .prepare('SELECT ingredients_json, results_json, energy_required, source_mod FROM recipes WHERE profile_id = ? AND id = ?')
      .get(leftId, id);
    const r = db
      .prepare('SELECT ingredients_json, results_json, energy_required, source_mod FROM recipes WHERE profile_id = ? AND id = ?')
      .get(rightId, id);
    if (l.ingredients_json !== r.ingredients_json || l.results_json !== r.results_json || l.energy_required !== r.energy_required) {
      changedRecipes.push({
        id,
        left_source: l.source_mod,
        right_source: r.source_mod,
        left_energy: l.energy_required,
        right_energy: r.energy_required,
        left_ingredients: JSON.parse(l.ingredients_json || '[]'),
        right_ingredients: JSON.parse(r.ingredients_json || '[]'),
        left_results: JSON.parse(l.results_json || '[]'),
        right_results: JSON.parse(r.results_json || '[]'),
      });
    }
  }

  const changedBuildings = [];
  for (const id of lBldgs) {
    if (!rBldgs.has(id)) continue;
    const l = db.prepare('SELECT crafting_speed, energy_usage FROM buildings WHERE profile_id = ? AND id = ?').get(leftId, id);
    const r = db.prepare('SELECT crafting_speed, energy_usage FROM buildings WHERE profile_id = ? AND id = ?').get(rightId, id);
    if (l.crafting_speed !== r.crafting_speed || l.energy_usage !== r.energy_usage) {
      changedBuildings.push({
        id,
        left_speed: l.crafting_speed,
        right_speed: r.crafting_speed,
        left_energy: l.energy_usage,
        right_energy: r.energy_usage,
      });
    }
  }

  const lMods = new Map(db.prepare('SELECT name, version, enabled FROM mods WHERE profile_id = ?').all(leftId).map((m) => [m.name, m]));
  const rMods = new Map(db.prepare('SELECT name, version, enabled FROM mods WHERE profile_id = ?').all(rightId).map((m) => [m.name, m]));
  const modChanges = [];
  for (const [name, rm] of rMods.entries()) {
    const lm = lMods.get(name);
    if (!lm) modChanges.push({ name, change: 'added', left_version: null, right_version: rm.version });
    else if (lm.version !== rm.version) modChanges.push({ name, change: 'updated', left_version: lm.version, right_version: rm.version });
    else if (lm.enabled !== rm.enabled) modChanges.push({ name, change: rm.enabled ? 'enabled' : 'disabled', left_version: lm.version, right_version: rm.version });
  }
  for (const [name, lm] of lMods.entries()) {
    if (!rMods.has(name)) modChanges.push({ name, change: 'removed', left_version: lm.version, right_version: null });
  }

  return {
    left_profile: leftId,
    right_profile: rightId,
    added_items: diff(rItems, lItems),
    removed_items: diff(lItems, rItems),
    added_fluids: diff(rFluids, lFluids),
    removed_fluids: diff(lFluids, rFluids),
    added_recipes: diff(rRecipes, lRecipes),
    removed_recipes: diff(lRecipes, rRecipes),
    changed_recipes: changedRecipes,
    added_techs: diff(rTechs, lTechs),
    removed_techs: diff(lTechs, rTechs),
    added_buildings: diff(rBldgs, lBldgs),
    removed_buildings: diff(lBldgs, rBldgs),
    changed_buildings: changedBuildings,
    mod_changes: modChanges,
  };
}

export async function lookupModPortal(modName, offlineMode) {
  if (offlineMode) {
    throw new Error('Режим OFFLINE активен: запросы к Factorio Mod Portal отключены.');
  }
  const url = `https://mods.factorio.com/api/mods/${encodeURIComponent(modName)}/full`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Mod Portal вернул HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchModPortal(query, offlineMode) {
  if (offlineMode) {
    throw new Error('Режим OFFLINE активен: поиск по Mod Portal недоступен.');
  }
  const url = `https://mods.factorio.com/api/mods?page_size=15&version=2.0&namelist=${encodeURIComponent(query)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Mod Portal вернул HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
