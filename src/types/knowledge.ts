export type EntityType = 'item' | 'recipe' | 'technology' | 'building' | 'fluid' | 'mod';

export type NavSection =
  | 'dashboard'
  | 'search'
  | 'items'
  | 'recipes'
  | 'technologies'
  | 'buildings'
  | 'fluids'
  | 'explorer'
  | 'techtree'
  | 'autofactory'
  | 'planner'
  | 'plans'
  | 'optimizer'
  | 'poweroil'
  | 'blueprints'
  | 'mods'
  | 'profiles'
  | 'compare'
  | 'ai'
  | 'settings';

export type Lang = 'ru' | 'en';

export interface Profile {
  id: string;
  name: string;
  factorio_version: string;
  description: string;
  is_active: boolean;
  last_import_at: string | null;
  created_at: string;
  mod_count: number;
  active_mod_count?: number;
  item_count: number;
  recipe_count: number;
  tech_count: number;
  building_count: number;
  fluid_count: number;
  relationship_count?: number;
}

export interface SearchHit {
  entity_type: EntityType;
  id: string;
  name_en: string;
  name_ru: string;
  description_ru: string;
  category: string;
  source_mod: string;
  icon: string | null;
  score: number;
  match_reason: string;
}

export interface RecipeIngredient {
  type: string;
  name: string;
  amount: number;
  name_ru?: string;
  icon?: string | null;
}

export interface RecipeResult {
  type: string;
  name: string;
  amount: number | null;
  amount_min: number | null;
  amount_max: number | null;
  probability: number;
  expected_amount: number;
  ignored_by_productivity: number;
}

export interface GraphNode {
  id: string;
  entity_type: EntityType;
  label_en: string;
  label_ru: string;
  source_mod: string;
  icon: string | null;
  depth: number;
  is_cycle: boolean;
  meta: {
    category?: string;
    recipe_count?: number;
    active_recipe?: string;
    active_recipe_mod?: string;
  };
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  label: string;
  recipe_id?: string;
  amount?: number;
  is_cycle: boolean;
}

export interface ProductionGraph {
  root_id: string;
  direction: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  cycles_detected: string[];
  alternative_recipes: Record<string, Array<{ id: string; name_en: string; name_ru: string; source_mod: string }>>;
}

export interface PlannerStep {
  item_id: string;
  name_en: string;
  name_ru: string;
  icon: string | null;
  recipe_id: string;
  recipe_name_ru: string;
  source_mod: string;
  category: string;
  building_id: string | null;
  building_name_ru: string;
  compatible_buildings: Array<{ id: string; name_ru: string; crafting_speed: number; energy_usage_watts: number }>;
  energy_required: number;
  rate_per_min: number;
  crafts_per_min: number;
  buildings_needed: number;
  power_watts: number;
  effective_speed: number;
  effective_productivity: number;
  allow_productivity: boolean;
  byproducts: RecipeIngredient[];
  ingredients: RecipeIngredient[];
  required_techs: string[];
  depth: number;
}

export interface PlannerResult {
  target_item: string;
  target_item_name_ru: string;
  target_rate_per_min: number;
  steps: PlannerStep[];
  raw_resources: RecipeIngredient[];
  byproducts: RecipeIngredient[];
  total_buildings: number;
  total_power_watts: number;
  unit_craft_time_sec: number;
  required_technologies: string[];
  cycles_detected: string[];
  alternative_recipes: Record<string, Array<{ id: string; name_en: string; name_ru: string; source_mod: string }>>;
}

export interface ModInfo {
  name: string;
  version: string;
  title: string;
  author: string;
  description: string;
  factorio_version: string;
  homepage: string;
  dependencies: string[];
  enabled: boolean;
  installed: boolean;
  imported: boolean;
  archive_path: string | null;
  file_size: number;
  fingerprint: string;
  is_asset_pack: boolean;
  extracted_counts: Record<string, number>;
  missing_dependencies: string[];
  version_conflicts: string[];
  incompatible_mods: string[];
}

export interface ProfileDiff {
  left_profile: string;
  right_profile: string;
  added_items: string[];
  removed_items: string[];
  added_fluids: string[];
  removed_fluids: string[];
  added_recipes: string[];
  removed_recipes: string[];
  changed_recipes: Array<{
    id: string;
    left_source: string;
    right_source: string;
    left_energy: number;
    right_energy: number;
    left_ingredients: RecipeIngredient[];
    right_ingredients: RecipeIngredient[];
  }>;
  added_techs: string[];
  removed_techs: string[];
  added_buildings: string[];
  removed_buildings: string[];
  changed_buildings: Array<{
    id: string;
    left_speed: number;
    right_speed: number;
    left_energy: string | null;
    right_energy: string | null;
  }>;
  mod_changes: Array<{
    name: string;
    change: string;
    left_version: string | null;
    right_version: string | null;
  }>;
}

export interface SnapshotRecord {
  id: string;
  profile_id: string;
  label: string;
  reason: string;
  backup_path: string;
  checksum: string;
  created_at: string;
}

export interface AiAnswer {
  answer: string;
  model: string;
  used_ollama: boolean;
  citations: SearchHit[];
  grounded_facts?: string[];
}

export interface BlueprintPreviewEntity {
  id: number;
  name: string;
  kind: 'machine' | 'beacon' | 'belt-in' | 'belt-out' | 'inserter' | 'pole';
  x: number;
  y: number;
  w: number;
  h: number;
  direction: number;
  hasModules: boolean;
  moduleName: string | null;
}

export interface BlueprintStrategySummary {
  strategy: 'compact' | 'eco' | 'beaconed';
  machine_id: string;
  machine_name_ru: string;
  machine_count: number;
  beacon_count: number;
  power_watts: number;
  achieved_rate_per_min: number;
  energy_per_item_kj: number;
  estimated_area: number;
  productivity_bonus_pct: number;
  power_saved_vs_base_pct: number;
}

export interface BlueprintResult {
  blueprint_string: string;
  blueprint_label: string;
  strategy: 'compact' | 'eco' | 'beaconed';
  recipe_id: string;
  recipe_name_ru: string;
  machine_id: string;
  machine_name_ru: string;
  machine_count: number;
  beacon_count: number;
  belt_tier: string;
  inserter_tier: string;
  pole_tier: string;
  capped_at_32: boolean;
  target_rate_per_min: number;
  achieved_rate_per_min: number;
  footprint: { width: number; height: number; area: number };
  power_watts: number;
  baseline_power_watts: number;
  power_saved_pct: number;
  energy_per_item_kj: number;
  throughput_per_tile: number;
  efficiency_score: number;
  effective_speed: number;
  effective_productivity: number;
  power_modifier: number;
  entity_count: number;
  bom: Record<string, number>;
  preview_entities: BlueprintPreviewEntity[];
  strategy_comparison: BlueprintStrategySummary[];
  compatible_buildings: Array<{ id: string; name_ru: string; crafting_speed: number; module_slots: number }>;
  has_fluids: boolean;
}

export interface DashboardPayload {
  active_profile: Profile;
  profiles: Profile[];
  recent_views: Array<{
    entity_type: EntityType;
    entity_id: string;
    viewed_at: string;
    name_en: string;
    name_ru: string;
    icon: string | null;
    source_mod: string;
  }>;
  import_logs: Array<{
    id: number;
    source: string;
    status: string;
    summary: string;
    created_at: string;
  }>;
  settings: Record<string, string>;
  integrity: string;
}
