use rusqlite::{params, Connection, Transaction};
use crate::error::FkaResult;
use crate::models::{KnowledgeDataset, ProfileRecord};

pub fn ensure_default_profile(conn: &Connection, factorio_version: &str) -> FkaResult<String> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM profiles WHERE is_active = 1 LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let id = "vanilla-2-1".to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT OR IGNORE INTO profiles (id, name, factorio_version, description, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)",
        params![
            id,
            format!("Vanilla Factorio {}", factorio_version),
            factorio_version,
            "Clean vanilla Factorio prototype knowledge base",
            now
        ],
    )?;
    Ok(id)
}

pub fn list_profiles(conn: &Connection) -> FkaResult<Vec<ProfileRecord>> {
    let mut stmt = conn.prepare(
        "SELECT
            p.id, p.name, p.factorio_version, p.description, p.is_active, p.last_import_at, p.created_at,
            (SELECT COUNT(*) FROM mods m WHERE m.profile_id = p.id) as mod_count,
            (SELECT COUNT(*) FROM items i WHERE i.profile_id = p.id) as item_count,
            (SELECT COUNT(*) FROM recipes r WHERE r.profile_id = p.id) as recipe_count,
            (SELECT COUNT(*) FROM technologies t WHERE t.profile_id = p.id) as tech_count,
            (SELECT COUNT(*) FROM buildings b WHERE b.profile_id = p.id) as building_count,
            (SELECT COUNT(*) FROM fluids f WHERE f.profile_id = p.id) as fluid_count
         FROM profiles p
         ORDER BY p.is_active DESC, p.created_at ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(ProfileRecord {
            id: r.get(0)?,
            name: r.get(1)?,
            factorio_version: r.get(2)?,
            description: r.get(3)?,
            is_active: r.get::<_, i64>(4)? != 0,
            last_import_at: r.get(5)?,
            created_at: r.get(6)?,
            mod_count: r.get(7)?,
            item_count: r.get(8)?,
            recipe_count: r.get(9)?,
            tech_count: r.get(10)?,
            building_count: r.get(11)?,
            fluid_count: r.get(12)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// Inserts or updates a complete dataset inside a single SQLite transaction,
/// rebuilds relationships and FTS5 index entries for the profile atomically.
pub fn upsert_dataset_tx(tx: &Transaction<'_>, profile_id: &str, ds: &KnowledgeDataset) -> FkaResult<()> {
    for item in &ds.items {
        tx.execute(
            "INSERT OR REPLACE INTO items (
                profile_id, id, item_type, name_en, name_ru, description_en, description_ru,
                icon, category, order_str, source_mod, stack_size, fuel_value, fuel_category,
                place_result, weight, hidden, properties_json
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
            params![
                profile_id, item.id, item.item_type,
                item.localized_names.en, item.localized_names.ru,
                item.localized_descriptions.en, item.localized_descriptions.ru,
                item.icon, item.category, item.order_str, item.source_mod,
                item.stack_size, item.fuel_value, item.fuel_category,
                item.place_result, item.weight, item.hidden as i64,
                serde_json::to_string(&item.properties)?
            ],
        )?;
    }

    for fluid in &ds.fluids {
        tx.execute(
            "INSERT OR REPLACE INTO fluids (
                profile_id, id, name_en, name_ru, description_en, description_ru,
                icon, subgroup, source_mod, default_temperature, max_temperature,
                heat_capacity, fuel_value, base_color, flow_color, auto_barrel, hidden
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
            params![
                profile_id, fluid.id, fluid.localized_names.en, fluid.localized_names.ru,
                fluid.localized_descriptions.en, fluid.localized_descriptions.ru,
                fluid.icon, fluid.subgroup, fluid.source_mod,
                fluid.default_temperature, fluid.max_temperature, fluid.heat_capacity,
                fluid.fuel_value, fluid.base_color, fluid.flow_color,
                fluid.auto_barrel as i64, fluid.hidden as i64
            ],
        )?;
    }

    for recipe in &ds.recipes {
        // Track override history if another mod replaces an existing recipe
        let existing_mod: Option<(String, String)> = tx
            .query_row(
                "SELECT source_mod, override_history_json FROM recipes WHERE profile_id = ?1 AND id = ?2",
                params![profile_id, recipe.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        let mut history: Vec<String> = existing_mod
            .as_ref()
            .and_then(|(_, h)| serde_json::from_str(h).ok())
            .unwrap_or_default();
        if let Some((prev_mod, _)) = existing_mod {
            if prev_mod != recipe.source_mod && !history.contains(&prev_mod) {
                history.push(prev_mod);
            }
        }

        tx.execute(
            "INSERT OR REPLACE INTO recipes (
                profile_id, id, name_en, name_ru, description_en, description_ru,
                icon, category, categories_json, subgroup, energy_required,
                enabled_default, allow_productivity, main_product,
                ingredients_json, results_json, source_mod, override_history_json, hidden
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
            params![
                profile_id, recipe.id, recipe.localized_names.en, recipe.localized_names.ru,
                recipe.localized_descriptions.en, recipe.localized_descriptions.ru,
                recipe.icon, recipe.category, serde_json::to_string(&recipe.categories)?,
                recipe.subgroup, recipe.energy_required, recipe.enabled_default as i64,
                recipe.allow_productivity as i64, recipe.main_product,
                serde_json::to_string(&recipe.ingredients)?,
                serde_json::to_string(&recipe.results)?,
                recipe.source_mod, serde_json::to_string(&history)?, recipe.hidden as i64
            ],
        )?;
    }

    for tech in &ds.technologies {
        tx.execute(
            "INSERT OR REPLACE INTO technologies (
                profile_id, id, name_en, name_ru, description_en, description_ru,
                icon, prerequisites_json, effects_json, unit_json, research_trigger_json,
                source_mod, order_str, hidden
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                profile_id, tech.id, tech.localized_names.en, tech.localized_names.ru,
                tech.localized_descriptions.en, tech.localized_descriptions.ru,
                tech.icon, serde_json::to_string(&tech.prerequisites)?,
                serde_json::to_string(&tech.effects)?,
                tech.unit.as_ref().map(serde_json::to_string).transpose()?,
                tech.research_trigger.as_ref().map(serde_json::to_string).transpose()?,
                tech.source_mod, tech.order_str, tech.hidden as i64
            ],
        )?;
    }

    for b in &ds.buildings {
        tx.execute(
            "INSERT OR REPLACE INTO buildings (
                profile_id, id, building_type, name_en, name_ru, description_en, description_ru,
                icon, crafting_speed, energy_usage, energy_usage_watts, energy_source_type,
                crafting_categories_json, module_slots, allowed_effects_json,
                width, height, belt_speed, source_mod, hidden
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
            params![
                profile_id, b.id, b.building_type, b.localized_names.en, b.localized_names.ru,
                b.localized_descriptions.en, b.localized_descriptions.ru,
                b.icon, b.crafting_speed, b.energy_usage, b.energy_usage_watts,
                b.energy_source_type, serde_json::to_string(&b.crafting_categories)?,
                b.module_slots, serde_json::to_string(&b.allowed_effects)?,
                b.width, b.height, b.belt_speed, b.source_mod, b.hidden as i64
            ],
        )?;
    }

    rebuild_relationships_and_fts(tx, profile_id)?;
    let now = chrono::Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE profiles SET last_import_at = ?1 WHERE id = ?2",
        params![now, profile_id],
    )?;
    Ok(())
}

pub fn rebuild_relationships_and_fts(tx: &Transaction<'_>, profile_id: &str) -> FkaResult<()> {
    tx.execute("DELETE FROM relationships WHERE profile_id = ?1", [profile_id])?;
    tx.execute("DELETE FROM search_fts WHERE profile_id = ?1", [profile_id])?;

    // Recipes -> ingredients, results, buildings
    let mut b_cats: Vec<(String, Vec<String>)> = Vec::new();
    {
        let mut stmt = tx.prepare("SELECT id, crafting_categories_json FROM buildings WHERE profile_id = ?1")?;
        let rows = stmt.query_map([profile_id], |r| {
            let id: String = r.get(0)?;
            let cats_s: String = r.get(1)?;
            let cats: Vec<String> = serde_json::from_str(&cats_s).unwrap_or_default();
            Ok((id, cats))
        })?;
        for row in rows {
            b_cats.push(row?);
        }
    }

    let recipes_rows: Vec<(String, String, String, String, String)> = {
        let mut stmt = tx.prepare(
            "SELECT id, categories_json, ingredients_json, results_json, source_mod FROM recipes WHERE profile_id = ?1",
        )?;
        stmt.query_map([profile_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<Vec<_>, _>>()?
    };

    for (rid, cats_s, ings_s, res_s, smod) in recipes_rows {
        let cats: Vec<String> = serde_json::from_str(&cats_s).unwrap_or_default();
        let ings: Vec<serde_json::Value> = serde_json::from_str(&ings_s).unwrap_or_default();
        let res: Vec<serde_json::Value> = serde_json::from_str(&res_s).unwrap_or_default();

        for ing in ings {
            if let (Some(kind), Some(name), Some(amt)) = (
                ing.get("type").and_then(|v| v.as_str()),
                ing.get("name").and_then(|v| v.as_str()),
                ing.get("amount").and_then(|v| v.as_f64()),
            ) {
                tx.execute(
                    "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
                     VALUES (?1, ?2, ?3, 'used_in', 'recipe', ?4, ?5)",
                    params![profile_id, kind, name, rid, format!("{{\"amount\":{}}}", amt)],
                )?;
            }
        }
        for r in res {
            if let (Some(kind), Some(name)) = (
                r.get("type").and_then(|v| v.as_str()),
                r.get("name").and_then(|v| v.as_str()),
            ) {
                let exp = r.get("expected_amount").and_then(|v| v.as_f64()).unwrap_or(1.0);
                tx.execute(
                    "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
                     VALUES (?1, 'recipe', ?2, 'produces', ?3, ?4, ?5)",
                    params![profile_id, rid, kind, name, format!("{{\"expected_amount\":{}}}", exp)],
                )?;
            }
        }
        for (bid, bc) in &b_cats {
            if cats.iter().any(|c| bc.contains(c)) {
                tx.execute(
                    "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
                     VALUES (?1, 'recipe', ?2, 'crafted_in', 'building', ?3, '{}')",
                    params![profile_id, rid, bid],
                )?;
            }
        }
        tx.execute(
            "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
             VALUES (?1, 'recipe', ?2, 'added_by', 'mod', ?3, '{}')",
            params![profile_id, rid, smod],
        )?;
    }

    // Technologies -> prerequisites & recipe unlocks
    let tech_rows: Vec<(String, String, String)> = {
        let mut stmt = tx.prepare(
            "SELECT id, prerequisites_json, effects_json FROM technologies WHERE profile_id = ?1",
        )?;
        stmt.query_map([profile_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<Vec<_>, _>>()?
    };
    for (tid, pre_s, eff_s) in tech_rows {
        let pres: Vec<String> = serde_json::from_str(&pre_s).unwrap_or_default();
        let effs: Vec<serde_json::Value> = serde_json::from_str(&eff_s).unwrap_or_default();
        for p in pres {
            tx.execute(
                "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
                 VALUES (?1, 'technology', ?2, 'requires', 'technology', ?3, '{}')",
                params![profile_id, tid, p],
            )?;
        }
        for e in effs {
            if let Some(rec) = e.get("recipe").and_then(|v| v.as_str()) {
                tx.execute(
                    "INSERT INTO relationships (profile_id, source_type, source_id, relation, target_type, target_id, metadata_json)
                     VALUES (?1, 'technology', ?2, 'unlocks', 'recipe', ?3, '{}')",
                    params![profile_id, tid, rec],
                )?;
            }
        }
    }

    // Rebuild FTS5 index
    tx.execute(
        "INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
         SELECT profile_id, 'item', id, name_en, name_ru, description_en, description_ru, category, source_mod, item_type || ' ' || COALESCE(place_result, '')
         FROM items WHERE profile_id = ?1",
        [profile_id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
         SELECT profile_id, 'fluid', id, name_en, name_ru, description_en, description_ru, subgroup, source_mod, 'fluid жидкость'
         FROM fluids WHERE profile_id = ?1",
        [profile_id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
         SELECT profile_id, 'recipe', id, name_en, name_ru, description_en, description_ru, category, source_mod, ingredients_json || ' ' || results_json
         FROM recipes WHERE profile_id = ?1",
        [profile_id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
         SELECT profile_id, 'technology', id, name_en, name_ru, description_en, description_ru, 'technology', source_mod, effects_json || ' ' || prerequisites_json
         FROM technologies WHERE profile_id = ?1",
        [profile_id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (profile_id, entity_type, entity_id, name_en, name_ru, description_en, description_ru, category, source_mod, extra_tokens)
         SELECT profile_id, 'building', id, name_en, name_ru, description_en, description_ru, building_type, source_mod, crafting_categories_json || ' ' || energy_source_type
         FROM buildings WHERE profile_id = ?1",
        [profile_id],
    )?;

    Ok(())
}
