use std::collections::{HashMap, HashSet};
use rusqlite::{params, Connection};
use crate::error::FkaResult;
use crate::models::{GraphEdge, GraphNode, ProductionGraph, RecipeIngredient, RecipeResult};

/// Builds a cycle-safe production graph (upstream ingredients or downstream consumers)
/// starting from `root_id` with configurable depth and alternative recipe selection.
pub fn build_production_graph(
    conn: &Connection,
    profile_id: &str,
    root_id: &str,
    direction: &str,
    max_depth: i32,
    recipe_overrides: &HashMap<String, String>,
) -> FkaResult<ProductionGraph> {
    let mut nodes: HashMap<String, GraphNode> = HashMap::new();
    let mut edges: Vec<GraphEdge> = Vec::new();
    let mut cycles: Vec<String> = Vec::new();
    let mut visiting: HashSet<String> = HashSet::new();

    // Preload lookup maps for items/fluids
    let mut entity_meta: HashMap<String, (String, String, String, String, Option<String>)> = HashMap::new();
    {
        let mut s = conn.prepare("SELECT id, name_en, name_ru, source_mod, icon FROM items WHERE profile_id = ?1")?;
        for r in s.query_map([profile_id], |row| {
            Ok((row.get::<_, String>(0)?, "item".into(), row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?))
        })?.flatten() {
            entity_meta.insert(r.0, (r.1, r.2, r.3, r.4, r.5));
        }
    }
    {
        let mut s = conn.prepare("SELECT id, name_en, name_ru, source_mod, icon FROM fluids WHERE profile_id = ?1")?;
        for r in s.query_map([profile_id], |row| {
            Ok((row.get::<_, String>(0)?, "fluid".into(), row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?))
        })?.flatten() {
            entity_meta.insert(r.0, (r.1, r.2, r.3, r.4, r.5));
        }
    }

    // Load all recipes
    let mut recipes: Vec<(String, String, String, String, Option<String>, Vec<RecipeIngredient>, Vec<RecipeResult>)> = Vec::new();
    {
        let mut s = conn.prepare(
            "SELECT id, name_en, name_ru, source_mod, icon, ingredients_json, results_json
             FROM recipes WHERE profile_id = ?1",
        )?;
        for r in s.query_map([profile_id], |row| {
            let ings_s: String = row.get(5)?;
            let res_s: String = row.get(6)?;
            Ok((
                row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?,
                serde_json::from_str(&ings_s).unwrap_or_default(),
                serde_json::from_str(&res_s).unwrap_or_default(),
            ))
        })?.flatten() {
            recipes.push(r);
        }
    }

    let make_node = |id: &str, depth: i32, is_cycle: bool, meta_map: &HashMap<String, (String, String, String, String, Option<String>)>| -> GraphNode {
        if let Some((et, en, ru, sm, icon)) = meta_map.get(id) {
            GraphNode {
                id: id.to_string(),
                entity_type: et.clone(),
                label_en: en.clone(),
                label_ru: ru.clone(),
                source_mod: sm.clone(),
                icon: icon.clone(),
                depth,
                is_cycle,
                meta: serde_json::json!({}),
            }
        } else {
            GraphNode {
                id: id.to_string(),
                entity_type: "item".into(),
                label_en: id.to_string(),
                label_ru: id.to_string(),
                source_mod: "base".into(),
                icon: None,
                depth,
                is_cycle,
                meta: serde_json::json!({}),
            }
        }
    };

    fn expand_upstream(
        item_id: &str,
        depth: i32,
        max_depth: i32,
        recipes: &[(String, String, String, String, Option<String>, Vec<RecipeIngredient>, Vec<RecipeResult>)],
        overrides: &HashMap<String, String>,
        entity_meta: &HashMap<String, (String, String, String, String, Option<String>)>,
        make_node: &dyn Fn(&str, i32, bool, &HashMap<String, (String, String, String, String, Option<String>)>) -> GraphNode,
        nodes: &mut HashMap<String, GraphNode>,
        edges: &mut Vec<GraphEdge>,
        cycles: &mut Vec<String>,
        visiting: &mut HashSet<String>,
    ) {
        if visiting.contains(item_id) {
            cycles.push(item_id.to_string());
            nodes.entry(item_id.to_string()).and_modify(|n| n.is_cycle = true);
            return;
        }
        nodes.entry(item_id.to_string()).or_insert_with(|| make_node(item_id, depth, false, entity_meta));
        if depth >= max_depth {
            return;
        }

        // Select preferred recipe producing item_id
        let candidates: Vec<_> = recipes
            .iter()
            .filter(|r| r.6.iter().any(|res| res.name == item_id))
            .collect();
        let chosen = if let Some(ov) = overrides.get(item_id) {
            candidates.iter().find(|r| r.0 == *ov).copied().or_else(|| candidates.first().copied())
        } else {
            candidates.iter().find(|r| r.0 == item_id).copied().or_else(|| candidates.first().copied())
        };

        if let Some(rec) = chosen {
            visiting.insert(item_id.to_string());
            for ing in &rec.5 {
                let is_cyc = visiting.contains(&ing.name);
                edges.push(GraphEdge {
                    id: format!("{}->{}:{}", ing.name, item_id, rec.0),
                    source: ing.name.clone(),
                    target: item_id.to_string(),
                    relation: "ingredient".into(),
                    label: format!("{}×", ing.amount),
                    amount: Some(ing.amount),
                    is_cycle: is_cyc,
                });
                if is_cyc {
                    cycles.push(format!("{} -> {}", ing.name, item_id));
                } else {
                    expand_upstream(&ing.name, depth + 1, max_depth, recipes, overrides, entity_meta, make_node, nodes, edges, cycles, visiting);
                }
            }
            visiting.remove(item_id);
        }
    }

    if direction == "downstream" {
        nodes.insert(root_id.to_string(), make_node(root_id, 0, false, &entity_meta));
        let mut queue = vec![(root_id.to_string(), 0)];
        let mut seen = HashSet::new();
        seen.insert(root_id.to_string());
        while let Some((cur, depth)) = queue.pop() {
            if depth >= max_depth {
                continue;
            }
            for rec in &recipes {
                if rec.5.iter().any(|i| i.name == cur) {
                    for res in &rec.6 {
                        nodes.entry(res.name.clone()).or_insert_with(|| make_node(&res.name, depth + 1, false, &entity_meta));
                        edges.push(GraphEdge {
                            id: format!("{}->{}:{}", cur, res.name, rec.0),
                            source: cur.clone(),
                            target: res.name.clone(),
                            relation: "produces".into(),
                            label: rec.2.clone(),
                            amount: Some(res.expected_amount),
                            is_cycle: seen.contains(&res.name),
                        });
                        if seen.insert(res.name.clone()) {
                            queue.push((res.name.clone(), depth + 1));
                        }
                    }
                }
            }
        }
    } else {
        expand_upstream(
            root_id,
            0,
            max_depth,
            &recipes,
            recipe_overrides,
            &entity_meta,
            &make_node,
            &mut nodes,
            &mut edges,
            &mut cycles,
            &mut visiting,
        );
    }

    Ok(ProductionGraph {
        root_id: root_id.to_string(),
        nodes: nodes.into_values().collect(),
        edges,
        cycles_detected: cycles,
    })
}
