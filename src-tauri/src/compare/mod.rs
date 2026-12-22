use std::collections::HashSet;
use rusqlite::Connection;
use crate::error::FkaResult;
use crate::models::ProfileDiff;

pub fn compare_profiles(conn: &Connection, left_id: &str, right_id: &str) -> FkaResult<ProfileDiff> {
    let fetch_ids = |table: &str, pid: &str| -> FkaResult<HashSet<String>> {
        let sql = format!("SELECT id FROM {} WHERE profile_id = ?1", table);
        let mut s = conn.prepare(&sql)?;
        let rows = s.query_map([pid], |r| r.get::<_, String>(0))?;
        Ok(rows.flatten().collect())
    };

    let l_items = fetch_ids("items", left_id)?;
    let r_items = fetch_ids("items", right_id)?;
    let l_recipes = fetch_ids("recipes", left_id)?;
    let r_recipes = fetch_ids("recipes", right_id)?;
    let l_techs = fetch_ids("technologies", left_id)?;
    let r_techs = fetch_ids("technologies", right_id)?;
    let l_bldgs = fetch_ids("buildings", left_id)?;
    let r_bldgs = fetch_ids("buildings", right_id)?;

    let mut changed_recipes = Vec::new();
    for id in l_recipes.intersection(&r_recipes) {
        let l_sig: Option<(String, String, f64)> = conn
            .query_row(
                "SELECT ingredients_json, results_json, energy_required FROM recipes WHERE profile_id = ?1 AND id = ?2",
                [left_id, id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .ok();
        let r_sig: Option<(String, String, f64)> = conn
            .query_row(
                "SELECT ingredients_json, results_json, energy_required FROM recipes WHERE profile_id = ?1 AND id = ?2",
                [right_id, id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .ok();
        if let (Some(l), Some(r)) = (l_sig, r_sig) {
            if l != r {
                changed_recipes.push(serde_json::json!({
                    "id": id,
                    "left_energy": l.2,
                    "right_energy": r.2,
                    "left_ingredients": serde_json::from_str::<serde_json::Value>(&l.0).unwrap_or_default(),
                    "right_ingredients": serde_json::from_str::<serde_json::Value>(&r.0).unwrap_or_default(),
                }));
            }
        }
    }

    let mut changed_buildings = Vec::new();
    for id in l_bldgs.intersection(&r_bldgs) {
        let l_sp: Option<f64> = conn
            .query_row("SELECT crafting_speed FROM buildings WHERE profile_id = ?1 AND id = ?2", [left_id, id], |r| r.get(0))
            .ok();
        let r_sp: Option<f64> = conn
            .query_row("SELECT crafting_speed FROM buildings WHERE profile_id = ?1 AND id = ?2", [right_id, id], |r| r.get(0))
            .ok();
        if l_sp != r_sp {
            changed_buildings.push(serde_json::json!({
                "id": id,
                "left_speed": l_sp,
                "right_speed": r_sp,
            }));
        }
    }

    let sort_diff = |a: &HashSet<String>, b: &HashSet<String>| -> Vec<String> {
        let mut v: Vec<String> = a.difference(b).cloned().collect();
        v.sort();
        v
    };

    Ok(ProfileDiff {
        left_profile: left_id.to_string(),
        right_profile: right_id.to_string(),
        added_items: sort_diff(&r_items, &l_items),
        removed_items: sort_diff(&l_items, &r_items),
        added_recipes: sort_diff(&r_recipes, &l_recipes),
        removed_recipes: sort_diff(&l_recipes, &r_recipes),
        changed_recipes,
        added_techs: sort_diff(&r_techs, &l_techs),
        removed_techs: sort_diff(&l_techs, &r_techs),
        added_buildings: sort_diff(&r_bldgs, &l_bldgs),
        removed_buildings: sort_diff(&l_bldgs, &r_bldgs),
        changed_buildings,
        mod_changes: Vec::new(),
    })
}
