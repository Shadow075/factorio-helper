-- Factorio Knowledge Assistant: Runtime Export Command (/fka-export)
-- Uses Factorio 2.0/2.1 read-only `prototypes` and `helpers.write_file` APIs.

local function serialize_item(name, proto)
  return {
    name = name,
    type = proto.type,
    group = proto.group and proto.group.name or nil,
    subgroup = proto.subgroup and proto.subgroup.name or nil,
    order = proto.order,
    stack_size = proto.stack_size,
    fuel_value = proto.fuel_value,
    fuel_category = proto.fuel_category,
    place_result = proto.place_result and proto.place_result.name or nil,
    weight = proto.weight,
    hidden = proto.hidden,
  }
end

local function serialize_recipe(name, proto)
  local ingredients = {}
  for _, ing in ipairs(proto.ingredients or {}) do
    ingredients[#ingredients + 1] = {
      type = ing.type,
      name = ing.name,
      amount = ing.amount,
    }
  end
  local results = {}
  for _, res in ipairs(proto.products or {}) do
    results[#results + 1] = {
      type = res.type,
      name = res.name,
      amount = res.amount,
      amount_min = res.amount_min,
      amount_max = res.amount_max,
      probability = res.probability,
      ignored_by_productivity = res.ignored_by_productivity,
    }
  end
  return {
    name = name,
    category = proto.category,
    group = proto.group and proto.group.name or nil,
    subgroup = proto.subgroup and proto.subgroup.name or nil,
    order = proto.order,
    energy_required = proto.energy,
    enabled = proto.enabled,
    allow_productivity = proto.allow_productivity,
    hidden = proto.hidden,
    ingredients = ingredients,
    results = results,
  }
end

local function serialize_tech(name, proto)
  local prerequisites = {}
  for p_name, _ in pairs(proto.prerequisites or {}) do
    prerequisites[#prerequisites + 1] = p_name
  end
  local effects = {}
  for _, eff in ipairs(proto.effects or {}) do
    if eff.type == "unlock-recipe" then
      effects[#effects + 1] = { type = eff.type, recipe = eff.recipe }
    end
  end
  local ingredients = {}
  for _, ing in ipairs(proto.research_unit_ingredients or {}) do
    ingredients[#ingredients + 1] = { name = ing.name, amount = ing.amount }
  end
  return {
    name = name,
    order = proto.order,
    prerequisites = prerequisites,
    effects = effects,
    hidden = proto.hidden,
    unit = {
      count = proto.research_unit_count,
      time = proto.research_unit_energy and (proto.research_unit_energy / 60) or nil,
      ingredients = ingredients,
    },
    research_trigger = proto.research_trigger,
  }
end

local function serialize_fluid(name, proto)
  return {
    name = name,
    group = proto.group and proto.group.name or nil,
    subgroup = proto.subgroup and proto.subgroup.name or nil,
    order = proto.order,
    default_temperature = proto.default_temperature,
    max_temperature = proto.max_temperature,
    heat_capacity = proto.heat_capacity,
    fuel_value = proto.fuel_value,
    base_color = proto.base_color,
    flow_color = proto.flow_color,
    hidden = proto.hidden,
  }
end

local function export_knowledge_base(player)
  local active_mods = script.active_mods or {}
  local data_out = {
    schema_version = "1.0",
    stage = "runtime-control",
    exported_tick = game.tick,
    active_mods = active_mods,
    items = {},
    fluids = {},
    recipes = {},
    technologies = {},
    buildings = {},
    relationships = {},
  }

  for name, proto in pairs(prototypes.item) do
    if not proto.parameter then
      data_out.items[#data_out.items + 1] = serialize_item(name, proto)
    end
  end

  for name, proto in pairs(prototypes.fluid) do
    if not proto.parameter then
      data_out.fluids[#data_out.fluids + 1] = serialize_fluid(name, proto)
    end
  end

  for name, proto in pairs(prototypes.recipe) do
    if not proto.parameter then
      data_out.recipes[#data_out.recipes + 1] = serialize_recipe(name, proto)
    end
  end

  for name, proto in pairs(prototypes.technology) do
    data_out.technologies[#data_out.technologies + 1] = serialize_tech(name, proto)
  end

  local building_types = {
    ["assembling-machine"] = true, ["furnace"] = true, ["mining-drill"] = true,
    ["offshore-pump"] = true, ["boiler"] = true, ["generator"] = true,
    ["solar-panel"] = true, ["accumulator"] = true, ["reactor"] = true,
    ["lab"] = true, ["rocket-silo"] = true, ["beacon"] = true,
    ["inserter"] = true, ["transport-belt"] = true,
  }

  for name, proto in pairs(prototypes.entity) do
    if building_types[proto.type] then
      local cats = {}
      for cat, _ in pairs(proto.crafting_categories or {}) do
        cats[#cats + 1] = cat
      end
      local box = proto.collision_box
      data_out.buildings[#data_out.buildings + 1] = {
        name = name,
        type = proto.type,
        crafting_speed = proto.crafting_speed or proto.mining_speed or proto.researching_speed,
        energy_usage = proto.energy_usage,
        crafting_categories = cats,
        module_slots = proto.module_inventory_size,
        width = box and math.ceil(box.right_bottom.x - box.left_top.x) or nil,
        height = box and math.ceil(box.right_bottom.y - box.left_top.y) or nil,
      }
    end
  end

  local encoded = helpers.table_to_json(data_out)
  helpers.write_file("fka-export.json", encoded, false)

  local msg = string.format(
    "[FKA Exporter] Exported %d items, %d fluids, %d recipes, %d technologies, %d buildings to script-output/fka-export.json",
    #data_out.items, #data_out.fluids, #data_out.recipes, #data_out.technologies, #data_out.buildings
  )
  if player then
    player.print(msg)
  else
    game.print(msg)
  end
end

commands.add_command("fka-export", "Export final Factorio knowledge base JSON to script-output/fka-export.json", function(cmd)
  local player = cmd.player_index and game.get_player(cmd.player_index) or nil
  export_knowledge_base(player)
end)

script.on_init(function()
  if settings.global["fka-auto-export-on-init"] and settings.global["fka-auto-export-on-init"].value then
    export_knowledge_base(nil)
  end
end)
