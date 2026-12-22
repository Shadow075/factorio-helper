-- Factorio Knowledge Assistant: Final Data Stage Snapshot Exporter
-- Runs after all mods have completed data, data-updates, and data-final-fixes.
-- Emits structured JSON into factorio-current.log wrapped in FKA markers.

if not (settings.startup["fka-export-on-data-stage"] and settings.startup["fka-export-on-data-stage"].value) then
  return
end

local json = require("json")
local include_hidden = settings.startup["fka-include-hidden"] and settings.startup["fka-include-hidden"].value

local item_types = {
  "item", "ammo", "capsule", "gun", "item-with-entity-data",
  "module", "rail-planner", "repair-tool", "tool", "armor",
  "space-platform-starter-pack", "item-with-tags"
}

local building_types = {
  "assembling-machine", "furnace", "mining-drill", "offshore-pump",
  "boiler", "generator", "solar-panel", "accumulator", "reactor",
  "heat-exchanger", "lab", "rocket-silo", "beacon", "inserter",
  "transport-belt", "underground-belt", "splitter", "agricultural-tower",
  "foundry", "electromagnetic-plant", "biochamber", "cryogenic-plant",
  "crusher", "chemical-plant", "oil-refinery", "centrifuge"
}

local function should_skip(proto)
  if proto.parameter then return true end
  if not include_hidden and proto.hidden then return true end
  return false
end

local function extract_icon(proto)
  if proto.icon then return proto.icon end
  if proto.icons and proto.icons[1] and proto.icons[1].icon then
    return proto.icons[1].icon
  end
  return nil
end

local payload = {
  schema_version = "1.0",
  stage = "data-final-fixes",
  mods = mods or {},
  items = {},
  fluids = {},
  recipes = {},
  technologies = {},
  buildings = {},
  categories = {},
  item_groups = {},
  item_subgroups = {},
}

for _, t in ipairs(item_types) do
  local bucket = data.raw[t]
  if bucket then
    for name, proto in pairs(bucket) do
      if not should_skip(proto) then
        payload.items[#payload.items + 1] = {
          name = name,
          type = t,
          subgroup = proto.subgroup,
          order = proto.order,
          stack_size = proto.stack_size or 1,
          icon = extract_icon(proto),
          fuel_value = proto.fuel_value,
          fuel_category = proto.fuel_category,
          place_result = proto.place_result,
          hidden = proto.hidden or false,
          weight = proto.weight,
        }
      end
    end
  end
end

if data.raw.fluid then
  for name, proto in pairs(data.raw.fluid) do
    if not should_skip(proto) then
      payload.fluids[#payload.fluids + 1] = {
        name = name,
        subgroup = proto.subgroup or "fluid",
        order = proto.order,
        default_temperature = proto.default_temperature,
        max_temperature = proto.max_temperature,
        heat_capacity = proto.heat_capacity,
        fuel_value = proto.fuel_value,
        base_color = proto.base_color,
        flow_color = proto.flow_color,
        icon = extract_icon(proto),
        auto_barrel = proto.auto_barrel,
        hidden = proto.hidden or false,
      }
    end
  end
end

if data.raw.recipe then
  for name, proto in pairs(data.raw.recipe) do
    if not should_skip(proto) then
      local ingredients = {}
      if proto.ingredients then
        for _, ing in ipairs(proto.ingredients) do
          ingredients[#ingredients + 1] = {
            type = ing.type or "item",
            name = ing.name or ing[1],
            amount = ing.amount or ing[2] or 1,
          }
        end
      end
      local results = {}
      if proto.results then
        for _, res in ipairs(proto.results) do
          local prob = res.probability
          if not prob and res.shared_probability then
            prob = (res.shared_probability.max or 1) - (res.shared_probability.min or 0)
          end
          results[#results + 1] = {
            type = res.type or "item",
            name = res.name or res[1],
            amount = res.amount,
            amount_min = res.amount_min,
            amount_max = res.amount_max,
            probability = prob,
            ignored_by_productivity = res.ignored_by_productivity or res.catalyst_amount,
          }
        end
      end
      local primary_cat = proto.category or (proto.categories and proto.categories[1]) or "crafting"
      payload.recipes[#payload.recipes + 1] = {
        name = name,
        category = primary_cat,
        categories = proto.categories,
        additional_categories = proto.additional_categories,
        subgroup = proto.subgroup,
        order = proto.order,
        energy_required = proto.energy_required or 0.5,
        enabled = (proto.enabled ~= false),
        allow_productivity = proto.allow_productivity or false,
        allow_quality = proto.allow_quality ~= false,
        main_product = proto.main_product,
        icon = extract_icon(proto),
        ingredients = ingredients,
        results = results,
        hidden = proto.hidden or false,
      }
    end
  end
end

if data.raw.technology then
  for name, proto in pairs(data.raw.technology) do
    if not should_skip(proto) then
      local effects = {}
      if proto.effects then
        for _, eff in ipairs(proto.effects) do
          if eff.type == "unlock-recipe" then
            effects[#effects + 1] = { type = eff.type, recipe = eff.recipe }
          end
        end
      end
      payload.technologies[#payload.technologies + 1] = {
        name = name,
        order = proto.order,
        icon = extract_icon(proto),
        prerequisites = proto.prerequisites or {},
        effects = effects,
        unit = proto.unit,
        research_trigger = proto.research_trigger,
        hidden = proto.hidden or false,
      }
    end
  end
end

for _, bt in ipairs(building_types) do
  local bucket = data.raw[bt]
  if bucket then
    for name, proto in pairs(bucket) do
      if not should_skip(proto) then
        local cbox = proto.collision_box
        local w, h = nil, nil
        if cbox and cbox[1] and cbox[2] then
          w = math.ceil(cbox[2][1] - cbox[1][1])
          h = math.ceil(cbox[2][2] - cbox[1][2])
        end
        payload.buildings[#payload.buildings + 1] = {
          name = name,
          type = bt,
          crafting_speed = proto.crafting_speed or proto.mining_speed or proto.researching_speed,
          energy_usage = proto.energy_usage or proto.max_power_output,
          energy_source = proto.energy_source and {
            type = proto.energy_source.type,
            emissions_per_minute = proto.energy_source.emissions_per_minute,
          } or nil,
          crafting_categories = proto.crafting_categories or proto.resource_categories,
          module_slots = proto.module_slots,
          allowed_effects = proto.allowed_effects,
          width = w,
          height = h,
          icon = extract_icon(proto),
          minable = proto.minable and proto.minable.result or nil,
          hidden = proto.hidden or false,
        }
      end
    end
  end
end

if data.raw["recipe-category"] then
  for name, _ in pairs(data.raw["recipe-category"]) do
    payload.categories[#payload.categories + 1] = name
  end
end

if data.raw["item-group"] then
  for name, proto in pairs(data.raw["item-group"]) do
    payload.item_groups[#payload.item_groups + 1] = { name = name, order = proto.order, icon = proto.icon }
  end
end

if data.raw["item-subgroup"] then
  for name, proto in pairs(data.raw["item-subgroup"]) do
    payload.item_subgroups[#payload.item_subgroups + 1] = { name = name, group = proto.group, order = proto.order }
  end
end

log("<<<FKA_DATA_JSON_START>>>")
log(json.encode(payload))
log("<<<FKA_DATA_JSON_END>>>")
