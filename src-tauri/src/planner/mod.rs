use std::collections::{HashMap, HashSet};
use rusqlite::Connection;
use crate::error::FkaResult;
use crate::models::{PlannerRequest, PlannerResult, PlannerStep, RecipeIngredient, RecipeResult};

struct RecipeRow {
    id: String,
    category: String,
    energy_required: f64,
    allow_productivity: bool,
    ingredients: Vec<RecipeIngredient>,
    results: Vec<RecipeResult>,
}

struct BuildingRow {
    id: String,
    crafting_speed: f64,
    energy_usage_watts: f64,
    categories: Vec<String>,
}

pub fn calculate_production(conn: &Connection, req: &PlannerRequest) -> FkaResult<PlannerResult> {
    let mut recipes: Vec<RecipeRow> = Vec::new();
    {
        let mut s = conn.prepare(
            "SELECT id, category, energy_required, allow_productivity, ingredients_json, results_json
             FROM recipes WHERE profile_id = ?1",
        )?;
        for r in s.query_map([&req.profile_id], |row| {
            let ing_s: String = row.get(4)?;
            let res_s: String = row.get(5)?;
            Ok(RecipeRow {
                id: row.get(0)?,
                category: row.get(1)?,
                energy_required: row.get(2)?,
                allow_productivity: row.get::<_, i64>(3)? != 0,
                ingredients: serde_json::from_str(&ing_s).unwrap_or_default(),
                results: serde_json::from_str(&res_s).unwrap_or_default(),
            })
        })?.flatten() {
            recipes.push(r);
        }
    }

    let mut buildings: Vec<BuildingRow> = Vec::new();
    {
        let mut s = conn.prepare(
            "SELECT id, crafting_speed, COALESCE(energy_usage_watts, 0), crafting_categories_json
             FROM buildings WHERE profile_id = ?1 ORDER BY crafting_speed ASC",
        )?;
        for r in s.query_map([&req.profile_id], |row| {
            let cat_s: String = row.get(3)?;
            Ok(BuildingRow {
                id: row.get(0)?,
                crafting_speed: row.get(1)?,
                energy_usage_watts: row.get(2)?,
                categories: serde_json::from_str(&cat_s).unwrap_or_default(),
            })
        })?.flatten() {
            buildings.push(r);
        }
    }

    // Unlocking techs lookup: recipe_id -> Vec<tech_id>
    let mut recipe_techs: HashMap<String, Vec<String>> = HashMap::new();
    {
        let mut s = conn.prepare(
            "SELECT source_id, target_id FROM relationships
             WHERE profile_id = ?1 AND relation = 'unlocks'",
        )?;
        for row in s.query_map([&req.profile_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.flatten() {
            recipe_techs.entry(row.1).or_default().push(row.0);
        }
    }

    let mut alt_recipes: HashMap<String, Vec<String>> = HashMap::new();
    for r in &recipes {
        for res in &r.results {
            alt_recipes.entry(res.name.clone()).or_default().push(r.id.clone());
        }
    }

    let mut steps_map: HashMap<String, PlannerStep> = HashMap::new();
    let mut raw_map: HashMap<String, (String, f64)> = HashMap::new();
    let mut byprod_map: HashMap<String, (String, f64)> = HashMap::new();
    let mut req_techs: HashSet<String> = HashSet::new();
    let mut cycles: Vec<String> = Vec::new();
    let mut visiting: HashSet<String> = HashSet::new();

    #[allow(clippy::too_many_arguments)]
    fn solve_item(
        item_id: &str,
        rate_per_min: f64,
        recipes: &[RecipeRow],
        buildings: &[BuildingRow],
        recipe_techs: &HashMap<String, Vec<String>>,
        req: &PlannerRequest,
        steps_map: &mut HashMap<String, PlannerStep>,
        raw_map: &mut HashMap<String, (String, f64)>,
        byprod_map: &mut HashMap<String, (String, f64)>,
        req_techs: &mut HashSet<String>,
        cycles: &mut Vec<String>,
        visiting: &mut HashSet<String>,
        kind: &str,
    ) {
        if rate_per_min <= 0.0001 {
            return;
        }
        if visiting.contains(item_id) {
            cycles.push(item_id.to_string());
            return;
        }

        let candidates: Vec<&RecipeRow> = recipes
            .iter()
            .filter(|r| r.results.iter().any(|res| res.name == item_id))
            .collect();

        if candidates.is_empty() {
            let e = raw_map.entry(item_id.to_string()).or_insert((kind.to_string(), 0.0));
            e.1 += rate_per_min;
            return;
        }

        let chosen = if let Some(ov) = req.recipe_overrides.get(item_id) {
            candidates.iter().find(|r| r.id == *ov).copied().unwrap_or(candidates[0])
        } else {
            candidates.iter().find(|r| r.id == item_id).copied().unwrap_or(candidates[0])
        };

        let target_res = chosen.results.iter().find(|r| r.name == item_id).unwrap();
        let prod_mult = if chosen.allow_productivity {
            1.0 + req.productivity_bonus.max(0.0)
        } else {
            1.0
        };
        let catalyst = target_res.ignored_by_productivity;
        let effective_out = (target_res.expected_amount - catalyst).max(0.0) * prod_mult + catalyst;
        if effective_out <= 0.00001 {
            return;
        }

        let crafts_per_min = rate_per_min / effective_out;

        // Pick building
        let compatible: Vec<&BuildingRow> = buildings
            .iter()
            .filter(|b| b.categories.iter().any(|c| c == &chosen.category))
            .collect();
        let bldg = if let Some(b_ov) = req.building_overrides.get(&chosen.id) {
            compatible.iter().find(|b| b.id == *b_ov).copied().or_else(|| compatible.first().copied())
        } else {
            compatible.first().copied()
        };

        let base_speed = bldg.map(|b| b.crafting_speed).unwrap_or(1.0);
        let eff_speed = base_speed * (1.0 + req.speed_bonus);
        let crafts_per_bldg_per_min = (60.0 / chosen.energy_required.max(0.01)) * eff_speed.max(0.01);
        let buildings_needed = crafts_per_min / crafts_per_bldg_per_min;
        let power_watts = buildings_needed * bldg.map(|b| b.energy_usage_watts).unwrap_or(0.0);

        let techs = recipe_techs.get(&chosen.id).cloned().unwrap_or_default();
        for t in &techs {
            req_techs.insert(t.clone());
        }

        let mut byproducts = Vec::new();
        for res in &chosen.results {
            if res.name != item_id {
                let bp_rate = crafts_per_min * res.expected_amount;
                byproducts.push(RecipeIngredient {
                    kind: res.kind.clone(),
                    name: res.name.clone(),
                    amount: bp_rate,
                });
                let be = byprod_map.entry(res.name.clone()).or_insert((res.kind.clone(), 0.0));
                be.1 += bp_rate;
            }
        }

        let scaled_ings: Vec<RecipeIngredient> = chosen
            .ingredients
            .iter()
            .map(|i| RecipeIngredient {
                kind: i.kind.clone(),
                name: i.name.clone(),
                amount: i.amount * crafts_per_min,
            })
            .collect();

        let entry = steps_map.entry(item_id.to_string()).or_insert_with(|| PlannerStep {
            item_id: item_id.to_string(),
            recipe_id: Some(chosen.id.clone()),
            building_id: bldg.map(|b| b.id.clone()),
            rate_per_min: 0.0,
            crafts_per_min: 0.0,
            buildings_needed: 0.0,
            power_watts: 0.0,
            effective_speed: eff_speed,
            effective_productivity: prod_mult - 1.0,
            is_raw: false,
            is_cycle: false,
            byproducts: Vec::new(),
            ingredients: Vec::new(),
            required_techs: techs.clone(),
        });
        entry.rate_per_min += rate_per_min;
        entry.crafts_per_min += crafts_per_min;
        entry.buildings_needed += buildings_needed;
        entry.power_watts += power_watts;
        entry.byproducts = byproducts;
        entry.ingredients = scaled_ings.clone();

        visiting.insert(item_id.to_string());
        for ing in &scaled_ings {
            solve_item(
                &ing.name, ing.amount, recipes, buildings, recipe_techs, req,
                steps_map, raw_map, byprod_map, req_techs, cycles, visiting, &ing.kind,
            );
        }
        visiting.remove(item_id);
    }

    solve_item(
        &req.target_item,
        req.target_rate_per_min,
        &recipes,
        &buildings,
        &recipe_techs,
        req,
        &mut steps_map,
        &mut raw_map,
        &mut byprod_map,
        &mut req_techs,
        &mut cycles,
        &mut visiting,
        "item",
    );

    let steps: Vec<PlannerStep> = steps_map.into_values().collect();
    let total_buildings: f64 = steps.iter().map(|s| s.buildings_needed).sum();
    let total_power_watts: f64 = steps.iter().map(|s| s.power_watts).sum();

    Ok(PlannerResult {
        target_item: req.target_item.clone(),
        target_rate_per_min: req.target_rate_per_min,
        steps,
        raw_resources: raw_map
            .into_iter()
            .map(|(name, (kind, amount))| RecipeIngredient { kind, name, amount })
            .collect(),
        byproducts: byprod_map
            .into_iter()
            .map(|(name, (kind, amount))| RecipeIngredient { kind, name, amount })
            .collect(),
        total_buildings,
        total_power_watts,
        required_technologies: req_techs.into_iter().collect(),
        cycles_detected: cycles,
        alternative_recipes: alt_recipes,
    })
}
