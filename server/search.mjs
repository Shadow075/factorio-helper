// Universal Offline Search Engine (SQLite FTS5 + Synonyms + Levenshtein Typo Tolerance + Reverse Search)

const SYNONYM_GROUPS = [
  ['железо', 'железная', 'iron', 'iron-plate', 'iron-ore'],
  ['медь', 'медная', 'copper', 'copper-plate', 'copper-ore'],
  ['сталь', 'steel', 'steel-plate'],
  ['зеленая схема', 'зеленка', 'зелёная', 'green circuit', 'electronic-circuit'],
  ['красная схема', 'красная', 'red circuit', 'advanced-circuit'],
  ['синяя схема', 'синяя', 'процессор', 'blue circuit', 'processing-unit'],
  ['пластик', 'plastic', 'plastic-bar'],
  ['серная кислота', 'кислота', 'sulfuric', 'sulfuric-acid'],
  ['нефть', 'oil', 'crude', 'crude-oil', 'petroleum-gas'],
  ['аккумулятор', 'батарея', 'battery', 'accumulator'],
  ['ракета', 'rocket', 'rocket-part', 'rocket-silo', 'rocket-fuel'],
  ['уран', 'uranium', 'uranium-235', 'uranium-238', 'uranium-ore'],
  ['смазка', 'lubricant'],
  ['уголь', 'coal'],
  ['вода', 'water'],
  ['пар', 'steam'],
  ['печь', 'furnace', 'stone-furnace', 'steel-furnace', 'electric-furnace'],
  ['сборочный', 'автомат', 'assembler', 'assembling-machine'],
  ['электричество', 'electric'],
];

function similarity(a, b) {
  const s1 = String(a || '').toLowerCase();
  const s2 = String(b || '').toLowerCase();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s2.includes(s1)) return 0.88;
  const m = s1.length;
  const n = s2.length;
  if (Math.abs(m - n) > Math.max(m, n) * 0.65) return 0;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  const curr = new Array(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr.slice();
  }
  return 1 - prev[n] / Math.max(m, n);
}

function expandTerms(raw) {
  const q = raw.trim().toLowerCase();
  const set = new Set([q]);
  for (const grp of SYNONYM_GROUPS) {
    if (grp.some((term) => q.includes(term) || term.includes(q) && q.length >= 3)) {
      for (const t of grp) set.add(t);
    }
  }
  return [...set].filter((t) => t.length > 0);
}

function getIconLookup(db, profileId) {
  const map = new Map();
  for (const tbl of ['items', 'fluids', 'recipes', 'technologies', 'buildings']) {
    for (const row of db.prepare(`SELECT id, icon FROM ${tbl} WHERE profile_id = ?`).all(profileId)) {
      if (row.icon) map.set(`${tbl}:${row.id}`, row.icon);
    }
  }
  const typeToTbl = { item: 'items', fluid: 'fluids', recipe: 'recipes', technology: 'technologies', building: 'buildings' };
  return (type, id) => map.get(`${typeToTbl[type] || 'items'}:${id}`) || null;
}

export function universalSearch(db, profileId, query, entityFilter = 'all', limit = 60) {
  const q = String(query || '').trim();
  const getIcon = getIconLookup(db, profileId);

  if (!q) {
    const out = [];
    const types = entityFilter && entityFilter !== 'all' ? [entityFilter] : ['item', 'recipe', 'fluid', 'technology', 'building'];
    const tblMap = { item: 'items', recipe: 'recipes', fluid: 'fluids', technology: 'technologies', building: 'buildings' };
    for (const t of types) {
      const tbl = tblMap[t];
      if (!tbl) continue;
      const catCol = t === 'fluid' ? 'subgroup' : t === 'building' ? 'building_type' : t === 'technology' ? "'technology'" : 'category';
      const rows = db
        .prepare(`SELECT id, name_en, name_ru, description_ru, ${catCol} AS category, source_mod, icon FROM ${tbl} WHERE profile_id = ? LIMIT ?`)
        .all(profileId, Math.max(8, Math.floor(limit / types.length)));
      for (const r of rows) {
        out.push({
          entity_type: t,
          id: r.id,
          name_en: r.name_en,
          name_ru: r.name_ru,
          description_ru: r.description_ru,
          category: r.category || t,
          source_mod: r.source_mod,
          icon: r.icon || null,
          score: 1,
          match_reason: 'browse',
        });
      }
    }
    return out.slice(0, limit);
  }

  const hits = [];
  const seen = new Set();
  const terms = expandTerms(q);
  const ftsQuery = terms
    .map((t) => `"${t.replace(/["'*^()]/g, ' ').trim()}"*`)
    .filter((t) => t !== '""*')
    .join(' OR ');

  if (ftsQuery) {
    try {
      const filterMod = entityFilter === 'mod';
      if (!filterMod) {
        const sql =
          entityFilter && entityFilter !== 'all'
            ? `SELECT entity_type, entity_id, name_en, name_ru, description_ru, category, source_mod, bm25(search_fts) AS rank
               FROM search_fts WHERE profile_id = ? AND entity_type = ? AND search_fts MATCH ?
               ORDER BY rank LIMIT ?`
            : `SELECT entity_type, entity_id, name_en, name_ru, description_ru, category, source_mod, bm25(search_fts) AS rank
               FROM search_fts WHERE profile_id = ? AND search_fts MATCH ?
               ORDER BY rank LIMIT ?`;
        const rows =
          entityFilter && entityFilter !== 'all'
            ? db.prepare(sql).all(profileId, entityFilter, ftsQuery, limit)
            : db.prepare(sql).all(profileId, ftsQuery, limit);

        for (const r of rows) {
          const key = `${r.entity_type}:${r.entity_id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const isExact = r.entity_id.toLowerCase() === q.toLowerCase() || r.name_ru.toLowerCase() === q.toLowerCase() || r.name_en.toLowerCase() === q.toLowerCase();
          hits.push({
            entity_type: r.entity_type,
            id: r.entity_id,
            name_en: r.name_en,
            name_ru: r.name_ru,
            description_ru: r.description_ru,
            category: r.category,
            source_mod: r.source_mod,
            icon: getIcon(r.entity_type, r.entity_id),
            score: Number(((-r.rank || 0.5) + (isExact ? 10 : 0)).toFixed(3)),
            match_reason: isExact ? 'Точное совпадение' : 'FTS5',
          });
        }
      }
    } catch {
      // Fallback smoothly to fuzzy matching
    }
  }

  // Also search mods when filter is 'all' or 'mod'
  if (entityFilter === 'all' || entityFilter === 'mod') {
    const ql = q.toLowerCase();
    const mods = db.prepare('SELECT name, title, description, author, version FROM mods WHERE profile_id = ?').all(profileId);
    for (const m of mods) {
      if (m.name.toLowerCase().includes(ql) || m.title.toLowerCase().includes(ql) || m.description.toLowerCase().includes(ql) || m.author.toLowerCase().includes(ql)) {
        hits.push({
          entity_type: 'mod',
          id: m.name,
          name_en: m.title,
          name_ru: m.title,
          description_ru: m.description,
          category: `v${m.version} · ${m.author}`,
          source_mod: m.name,
          icon: null,
          score: 5,
          match_reason: 'Мод',
        });
      }
    }
  }

  // Typo-tolerant fuzzy fallback
  if (hits.length < 10 && entityFilter !== 'mod' && q.length >= 2) {
    const tables =
      entityFilter && entityFilter !== 'all'
        ? [[entityFilter, entityFilter === 'technology' ? 'technologies' : `${entityFilter}s`]]
        : [
            ['item', 'items'],
            ['fluid', 'fluids'],
            ['recipe', 'recipes'],
            ['technology', 'technologies'],
            ['building', 'buildings'],
          ];
    for (const [et, tbl] of tables) {
      const catCol = et === 'fluid' ? 'subgroup' : et === 'building' ? 'building_type' : et === 'technology' ? "'technology'" : 'category';
      const rows = db
        .prepare(`SELECT id, name_en, name_ru, description_ru, ${catCol} AS category, source_mod, icon FROM ${tbl} WHERE profile_id = ?`)
        .all(profileId);
      for (const r of rows) {
        const key = `${et}:${r.id}`;
        if (seen.has(key)) continue;
        const sim = Math.max(similarity(q, r.id), similarity(q, r.name_en), similarity(q, r.name_ru));
        if (sim >= 0.56) {
          seen.add(key);
          hits.push({
            entity_type: et,
            id: r.id,
            name_en: r.name_en,
            name_ru: r.name_ru,
            description_ru: r.description_ru,
            category: r.category,
            source_mod: r.source_mod,
            icon: r.icon || null,
            score: Number(sim.toFixed(3)),
            match_reason: 'Похожее название',
          });
        }
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

export function reverseSearch(db, profileId, mode, value) {
  const val = String(value || '').trim();
  const getIcon = getIconLookup(db, profileId);

  if (mode === 'uses_ingredient') {
    return db
      .prepare(`
        SELECT DISTINCT r.id, r.name_en, r.name_ru, r.description_ru, r.category, r.source_mod, r.icon, rel.metadata_json
        FROM relationships rel
        JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
        WHERE rel.profile_id = ? AND rel.relation = 'used_in' AND rel.source_id = ?
      `)
      .all(profileId, val)
      .map((r) => {
        const meta = JSON.parse(r.metadata_json || '{}');
        return {
          entity_type: 'recipe',
          id: r.id,
          name_en: r.name_en,
          name_ru: r.name_ru,
          description_ru: r.description_ru,
          category: r.category,
          source_mod: r.source_mod,
          icon: r.icon || null,
          score: 1,
          match_reason: `Использует ${meta.amount ?? ''}× ${val}`,
        };
      });
  }

  if (mode === 'produces_item') {
    return db
      .prepare(`
        SELECT DISTINCT r.id, r.name_en, r.name_ru, r.description_ru, r.category, r.source_mod, r.icon, rel.metadata_json
        FROM relationships rel
        JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.source_id
        WHERE rel.profile_id = ? AND rel.relation = 'produces' AND rel.target_id = ?
      `)
      .all(profileId, val)
      .map((r) => {
        const meta = JSON.parse(r.metadata_json || '{}');
        return {
          entity_type: 'recipe',
          id: r.id,
          name_en: r.name_en,
          name_ru: r.name_ru,
          description_ru: r.description_ru,
          category: r.category,
          source_mod: r.source_mod,
          icon: r.icon || null,
          score: 1,
          match_reason: `Производит ${meta.expected_amount ?? 1}× ${val}`,
        };
      });
  }

  if (mode === 'buildings_by_energy') {
    return db
      .prepare(`
        SELECT id, name_en, name_ru, description_ru, building_type, source_mod, icon, energy_usage
        FROM buildings WHERE profile_id = ? AND energy_source_type = ?
      `)
      .all(profileId, val || 'electric')
      .map((b) => ({
        entity_type: 'building',
        id: b.id,
        name_en: b.name_en,
        name_ru: b.name_ru,
        description_ru: b.description_ru,
        category: b.building_type,
        source_mod: b.source_mod,
        icon: b.icon || null,
        score: 1,
        match_reason: `Энергия: ${b.energy_usage || val}`,
      }));
  }

  if (mode === 'without_oil') {
    const oilTokens = ['crude-oil', 'heavy-oil', 'light-oil', 'petroleum-gas', 'plastic-bar', 'lubricant', 'sulfuric-acid', 'rocket-fuel', 'solid-fuel'];
    return db
      .prepare('SELECT id, name_en, name_ru, description_ru, category, source_mod, icon, ingredients_json FROM recipes WHERE profile_id = ?')
      .all(profileId)
      .filter((r) => !oilTokens.some((t) => r.ingredients_json.includes(`"${t}"`)))
      .map((r) => ({
        entity_type: 'recipe',
        id: r.id,
        name_en: r.name_en,
        name_ru: r.name_ru,
        description_ru: r.description_ru,
        category: r.category,
        source_mod: r.source_mod,
        icon: r.icon || null,
        score: 1,
        match_reason: 'Без нефтепереработки',
      }));
  }

  if (mode === 'by_mod') {
    const out = [];
    for (const [et, tbl] of [['item', 'items'], ['fluid', 'fluids'], ['recipe', 'recipes'], ['technology', 'technologies'], ['building', 'buildings']]) {
      const rows = db.prepare(`SELECT id, name_en, name_ru, description_ru, source_mod, icon FROM ${tbl} WHERE profile_id = ? AND source_mod = ?`).all(profileId, val);
      for (const r of rows) {
        out.push({
          entity_type: et,
          id: r.id,
          name_en: r.name_en,
          name_ru: r.name_ru,
          description_ru: r.description_ru,
          category: et,
          source_mod: r.source_mod,
          icon: r.icon || getIcon(et, r.id),
          score: 1,
          match_reason: `Мод: ${val}`,
        });
      }
    }
    return out;
  }

  if (mode === 'unlocked_by_tech') {
    return db
      .prepare(`
        SELECT r.id, r.name_en, r.name_ru, r.description_ru, r.category, r.source_mod, r.icon
        FROM relationships rel
        JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
        WHERE rel.profile_id = ? AND rel.relation = 'unlocks' AND rel.source_id = ?
      `)
      .all(profileId, val)
      .map((r) => ({
        entity_type: 'recipe',
        id: r.id,
        name_en: r.name_en,
        name_ru: r.name_ru,
        description_ru: r.description_ru,
        category: r.category,
        source_mod: r.source_mod,
        icon: r.icon || null,
        score: 1,
        match_reason: `Открывает ${val}`,
      }));
  }

  return [];
}
