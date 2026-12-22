use rusqlite::{params, Connection};
use crate::error::FkaResult;
use crate::models::SearchHit;

/// Computes normalized Levenshtein similarity for typo-tolerant fallback ranking.
fn similarity(a: &str, b: &str) -> f64 {
    let a = a.to_lowercase();
    let b = b.to_lowercase();
    if a == b {
        return 1.0;
    }
    if b.contains(&a) {
        return 0.85;
    }
    let ac: Vec<char> = a.chars().collect();
    let bc: Vec<char> = b.chars().collect();
    let (m, n) = (ac.len(), bc.len());
    if m == 0 || n == 0 {
        return 0.0;
    }
    let mut prev: Vec<usize> = (0..=n).collect();
    let mut curr = vec![0usize; n + 1];
    for i in 1..=m {
        curr[0] = i;
        for j in 1..=n {
            let cost = if ac[i - 1] == bc[j - 1] { 0 } else { 1 };
            curr[j] = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
        }
        prev.copy_from_slice(&curr);
    }
    1.0 - (prev[n] as f64 / m.max(n) as f64)
}

fn expand_synonyms(query: &str) -> Vec<String> {
    let q = query.trim().to_lowercase();
    let pairs: &[(&[&str], &[&str])] = &[
        (&["железо", "iron", "железная"], &["iron-plate", "iron-ore", "iron"]),
        (&["медь", "copper", "медная"], &["copper-plate", "copper-ore", "copper"]),
        (&["зеленая схема", "зеленка", "green circuit"], &["electronic-circuit"]),
        (&["красная схема", "red circuit"], &["advanced-circuit"]),
        (&["синяя схема", "процессор", "blue circuit"], &["processing-unit"]),
        (&["пластик", "plastic"], &["plastic-bar", "plastic"]),
        (&["серная кислота", "кислота", "sulfuric"], &["sulfuric-acid"]),
        (&["нефть", "oil", "crude"], &["crude-oil", "petroleum-gas", "oil"]),
        (&["аккумулятор", "battery"], &["battery", "accumulator"]),
        (&["ракета", "rocket"], &["rocket-part", "rocket-silo", "rocket-fuel"]),
    ];
    let mut terms = vec![q.clone()];
    for (triggers, expansions) in pairs {
        if triggers.iter().any(|t| q.contains(t)) {
            for e in *expansions {
                terms.push((*e).to_string());
            }
        }
    }
    terms
}

pub fn universal_search(
    conn: &Connection,
    profile_id: &str,
    query: &str,
    entity_filter: Option<&str>,
    limit: i64,
) -> FkaResult<Vec<SearchHit>> {
    let terms = expand_synonyms(query);
    let fts_query = terms
        .iter()
        .map(|t| format!("\"{}\"*", t.replace('"', "")))
        .collect::<Vec<_>>()
        .join(" OR ");

    let sql = if entity_filter.is_some() && entity_filter != Some("all") {
        "SELECT entity_type, entity_id, name_en, name_ru, description_ru, category, source_mod, bm25(search_fts) as rank
         FROM search_fts
         WHERE profile_id = ?1 AND entity_type = ?2 AND search_fts MATCH ?3
         ORDER BY rank LIMIT ?4"
    } else {
        "SELECT entity_type, entity_id, name_en, name_ru, description_ru, category, source_mod, bm25(search_fts) as rank
         FROM search_fts
         WHERE profile_id = ?1 AND search_fts MATCH ?2
         ORDER BY rank LIMIT ?3"
    };

    let mut hits = Vec::new();
    let mut stmt = conn.prepare(sql)?;
    if let Some(et) = entity_filter.filter(|f| *f != "all") {
        let rows = stmt.query_map(params![profile_id, et, fts_query, limit], |r| {
            Ok(SearchHit {
                entity_type: r.get(0)?,
                id: r.get(1)?,
                name_en: r.get(2)?,
                name_ru: r.get(3)?,
                description_ru: r.get(4)?,
                category: r.get(5)?,
                source_mod: r.get(6)?,
                icon: None,
                score: -r.get::<_, f64>(7)?,
                match_reason: "FTS5".to_string(),
            })
        })?;
        for row in rows.flatten() {
            hits.push(row);
        }
    } else {
        let rows = stmt.query_map(params![profile_id, fts_query, limit], |r| {
            Ok(SearchHit {
                entity_type: r.get(0)?,
                id: r.get(1)?,
                name_en: r.get(2)?,
                name_ru: r.get(3)?,
                description_ru: r.get(4)?,
                category: r.get(5)?,
                source_mod: r.get(6)?,
                icon: None,
                score: -r.get::<_, f64>(7)?,
                match_reason: "FTS5".to_string(),
            })
        })?;
        for row in rows.flatten() {
            hits.push(row);
        }
    }

    // Typo-tolerant fallback if FTS5 returned few results
    if hits.len() < 5 && query.trim().len() >= 2 {
        let mut fallback = conn.prepare(
            "SELECT 'item', id, name_en, name_ru, description_ru, category, source_mod FROM items WHERE profile_id = ?1
             UNION ALL
             SELECT 'recipe', id, name_en, name_ru, description_ru, category, source_mod FROM recipes WHERE profile_id = ?1
             UNION ALL
             SELECT 'fluid', id, name_en, name_ru, description_ru, subgroup, source_mod FROM fluids WHERE profile_id = ?1",
        )?;
        let q = query.trim();
        let rows = fallback.query_map([profile_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
            ))
        })?;
        for row in rows.flatten() {
            let sim = similarity(q, &row.1)
                .max(similarity(q, &row.2))
                .max(similarity(q, &row.3));
            if sim >= 0.58 && !hits.iter().any(|h| h.entity_type == row.0 && h.id == row.1) {
                hits.push(SearchHit {
                    entity_type: row.0,
                    id: row.1,
                    name_en: row.2,
                    name_ru: row.3,
                    description_ru: row.4,
                    category: row.5,
                    source_mod: row.6,
                    icon: None,
                    score: sim,
                    match_reason: "Fuzzy match".to_string(),
                });
            }
        }
        hits.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
        hits.truncate(limit as usize);
    }

    Ok(hits)
}

/// Reverse search: recipes using an ingredient, buildings by energy source, oil-free craftables, etc.
pub fn reverse_search(
    conn: &Connection,
    profile_id: &str,
    mode: &str,
    value: &str,
) -> FkaResult<Vec<SearchHit>> {
    let mut out = Vec::new();
    match mode {
        "uses_ingredient" => {
            let mut stmt = conn.prepare(
                "SELECT DISTINCT r.id, r.name_en, r.name_ru, r.description_ru, r.category, r.source_mod
                 FROM relationships rel
                 JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.target_id
                 WHERE rel.profile_id = ?1 AND rel.relation = 'used_in' AND rel.source_id = ?2",
            )?;
            let rows = stmt.query_map(params![profile_id, value], |r| {
                Ok(SearchHit {
                    entity_type: "recipe".into(),
                    id: r.get(0)?,
                    name_en: r.get(1)?,
                    name_ru: r.get(2)?,
                    description_ru: r.get(3)?,
                    category: r.get(4)?,
                    source_mod: r.get(5)?,
                    icon: None,
                    score: 1.0,
                    match_reason: format!("Uses {}", value),
                })
            })?;
            out.extend(rows.flatten());
        }
        "produces_item" => {
            let mut stmt = conn.prepare(
                "SELECT DISTINCT r.id, r.name_en, r.name_ru, r.description_ru, r.category, r.source_mod
                 FROM relationships rel
                 JOIN recipes r ON r.profile_id = rel.profile_id AND r.id = rel.source_id
                 WHERE rel.profile_id = ?1 AND rel.relation = 'produces' AND rel.target_id = ?2",
            )?;
            let rows = stmt.query_map(params![profile_id, value], |r| {
                Ok(SearchHit {
                    entity_type: "recipe".into(),
                    id: r.get(0)?,
                    name_en: r.get(1)?,
                    name_ru: r.get(2)?,
                    description_ru: r.get(3)?,
                    category: r.get(4)?,
                    source_mod: r.get(5)?,
                    icon: None,
                    score: 1.0,
                    match_reason: format!("Produces {}", value),
                })
            })?;
            out.extend(rows.flatten());
        }
        "buildings_by_energy" => {
            let mut stmt = conn.prepare(
                "SELECT id, name_en, name_ru, description_ru, building_type, source_mod
                 FROM buildings WHERE profile_id = ?1 AND energy_source_type = ?2",
            )?;
            let rows = stmt.query_map(params![profile_id, value], |r| {
                Ok(SearchHit {
                    entity_type: "building".into(),
                    id: r.get(0)?,
                    name_en: r.get(1)?,
                    name_ru: r.get(2)?,
                    description_ru: r.get(3)?,
                    category: r.get(4)?,
                    source_mod: r.get(5)?,
                    icon: None,
                    score: 1.0,
                    match_reason: format!("Energy: {}", value),
                })
            })?;
            out.extend(rows.flatten());
        }
        "without_oil" => {
            let mut stmt = conn.prepare(
                "SELECT id, name_en, name_ru, description_ru, category, source_mod, ingredients_json
                 FROM recipes WHERE profile_id = ?1",
            )?;
            let rows = stmt.query_map([profile_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ))
            })?;
            for row in rows.flatten() {
                if !row.6.contains("crude-oil")
                    && !row.6.contains("heavy-oil")
                    && !row.6.contains("light-oil")
                    && !row.6.contains("petroleum-gas")
                    && !row.6.contains("plastic-bar")
                    && !row.6.contains("lubricant")
                {
                    out.push(SearchHit {
                        entity_type: "recipe".into(),
                        id: row.0,
                        name_en: row.1,
                        name_ru: row.2,
                        description_ru: row.3,
                        category: row.4,
                        source_mod: row.5,
                        icon: None,
                        score: 1.0,
                        match_reason: "Oil-free".into(),
                    });
                }
            }
        }
        _ => {}
    }
    Ok(out)
}
