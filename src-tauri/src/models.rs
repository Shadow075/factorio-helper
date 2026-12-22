use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LocalizedText {
    pub en: String,
    pub ru: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ItemRecord {
    pub id: String,
    pub item_type: String,
    pub name: String,
    pub localized_names: LocalizedText,
    pub description: String,
    pub localized_descriptions: LocalizedText,
    pub icon: Option<String>,
    pub category: String,
    pub order_str: String,
    pub source_mod: String,
    pub stack_size: i64,
    pub fuel_value: Option<String>,
    pub fuel_category: Option<String>,
    pub place_result: Option<String>,
    pub weight: Option<f64>,
    pub hidden: bool,
    pub properties: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeIngredient {
    #[serde(rename = "type")]
    pub kind: String,
    pub name: String,
    pub amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeResult {
    #[serde(rename = "type")]
    pub kind: String,
    pub name: String,
    pub amount: Option<f64>,
    pub amount_min: Option<f64>,
    pub amount_max: Option<f64>,
    pub probability: f64,
    pub expected_amount: f64,
    pub ignored_by_productivity: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeRecord {
    pub id: String,
    pub name: String,
    pub localized_names: LocalizedText,
    pub description: String,
    pub localized_descriptions: LocalizedText,
    pub icon: Option<String>,
    pub category: String,
    pub categories: Vec<String>,
    pub subgroup: Option<String>,
    pub energy_required: f64,
    pub enabled_default: bool,
    pub allow_productivity: bool,
    pub main_product: Option<String>,
    pub ingredients: Vec<RecipeIngredient>,
    pub results: Vec<RecipeResult>,
    pub source_mod: String,
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TechEffect {
    #[serde(rename = "type")]
    pub effect_type: String,
    pub recipe: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScienceIngredient {
    pub name: String,
    pub amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TechUnit {
    pub count: Option<i64>,
    pub count_formula: Option<String>,
    pub time: f64,
    pub ingredients: Vec<ScienceIngredient>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TechnologyRecord {
    pub id: String,
    pub name: String,
    pub localized_names: LocalizedText,
    pub description: String,
    pub localized_descriptions: LocalizedText,
    pub icon: Option<String>,
    pub prerequisites: Vec<String>,
    pub effects: Vec<TechEffect>,
    pub unit: Option<TechUnit>,
    pub research_trigger: Option<serde_json::Value>,
    pub source_mod: String,
    pub order_str: String,
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuildingRecord {
    pub id: String,
    pub building_type: String,
    pub name: String,
    pub localized_names: LocalizedText,
    pub description: String,
    pub localized_descriptions: LocalizedText,
    pub icon: Option<String>,
    pub crafting_speed: f64,
    pub energy_usage: Option<String>,
    pub energy_usage_watts: Option<f64>,
    pub energy_source_type: String,
    pub crafting_categories: Vec<String>,
    pub module_slots: i64,
    pub allowed_effects: Vec<String>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub belt_speed: Option<f64>,
    pub source_mod: String,
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FluidRecord {
    pub id: String,
    pub name: String,
    pub localized_names: LocalizedText,
    pub description: String,
    pub localized_descriptions: LocalizedText,
    pub icon: Option<String>,
    pub subgroup: String,
    pub source_mod: String,
    pub default_temperature: f64,
    pub max_temperature: f64,
    pub heat_capacity: Option<String>,
    pub fuel_value: Option<String>,
    pub base_color: Option<String>,
    pub flow_color: Option<String>,
    pub auto_barrel: bool,
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RelationshipRecord {
    pub source_type: String,
    pub source_id: String,
    pub relation: String,
    pub target_type: String,
    pub target_id: String,
    pub metadata: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileRecord {
    pub id: String,
    pub name: String,
    pub factorio_version: String,
    pub description: String,
    pub is_active: bool,
    pub last_import_at: Option<String>,
    pub mod_count: i64,
    pub item_count: i64,
    pub recipe_count: i64,
    pub tech_count: i64,
    pub building_count: i64,
    pub fluid_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModRecord {
    pub name: String,
    pub version: String,
    pub title: String,
    pub author: String,
    pub description: String,
    pub factorio_version: String,
    pub homepage: String,
    pub dependencies: Vec<String>,
    pub enabled: bool,
    pub installed: bool,
    pub imported: bool,
    pub archive_path: Option<String>,
    pub file_size: i64,
    pub fingerprint: String,
    pub is_asset_pack: bool,
    pub missing_dependencies: Vec<String>,
    pub version_conflicts: Vec<String>,
    pub incompatible_mods: Vec<String>,
    pub extracted_counts: HashMap<String, i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub entity_type: String,
    pub id: String,
    pub name_en: String,
    pub name_ru: String,
    pub description_ru: String,
    pub category: String,
    pub source_mod: String,
    pub icon: Option<String>,
    pub score: f64,
    pub match_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    pub entity_type: String,
    pub label_en: String,
    pub label_ru: String,
    pub source_mod: String,
    pub icon: Option<String>,
    pub depth: i32,
    pub is_cycle: bool,
    pub meta: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub id: String,
    pub source: String,
    pub target: String,
    pub relation: String,
    pub label: String,
    pub amount: Option<f64>,
    pub is_cycle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductionGraph {
    pub root_id: String,
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
    pub cycles_detected: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlannerRequest {
    pub profile_id: String,
    pub target_item: String,
    pub target_rate_per_min: f64,
    pub recipe_overrides: HashMap<String, String>,
    pub building_overrides: HashMap<String, String>,
    pub speed_bonus: f64,
    pub productivity_bonus: f64,
    pub include_raw_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlannerStep {
    pub item_id: String,
    pub recipe_id: Option<String>,
    pub building_id: Option<String>,
    pub rate_per_min: f64,
    pub crafts_per_min: f64,
    pub buildings_needed: f64,
    pub power_watts: f64,
    pub effective_speed: f64,
    pub effective_productivity: f64,
    pub is_raw: bool,
    pub is_cycle: bool,
    pub byproducts: Vec<RecipeIngredient>,
    pub ingredients: Vec<RecipeIngredient>,
    pub required_techs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlannerResult {
    pub target_item: String,
    pub target_rate_per_min: f64,
    pub steps: Vec<PlannerStep>,
    pub raw_resources: Vec<RecipeIngredient>,
    pub byproducts: Vec<RecipeIngredient>,
    pub total_buildings: f64,
    pub total_power_watts: f64,
    pub required_technologies: Vec<String>,
    pub cycles_detected: Vec<String>,
    pub alternative_recipes: HashMap<String, Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileDiff {
    pub left_profile: String,
    pub right_profile: String,
    pub added_items: Vec<String>,
    pub removed_items: Vec<String>,
    pub added_recipes: Vec<String>,
    pub removed_recipes: Vec<String>,
    pub changed_recipes: Vec<serde_json::Value>,
    pub added_techs: Vec<String>,
    pub removed_techs: Vec<String>,
    pub added_buildings: Vec<String>,
    pub removed_buildings: Vec<String>,
    pub changed_buildings: Vec<serde_json::Value>,
    pub mod_changes: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnowledgeDataset {
    pub factorio_version: String,
    pub source_mod: String,
    pub fingerprint: String,
    pub items: Vec<ItemRecord>,
    pub fluids: Vec<FluidRecord>,
    pub recipes: Vec<RecipeRecord>,
    pub technologies: Vec<TechnologyRecord>,
    pub buildings: Vec<BuildingRecord>,
}
