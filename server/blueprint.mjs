// Factorio 2.1 Efficiency Blueprint Generator & Codec
// Produces authentic, importable Factorio blueprint strings ("0eN...") using zlib deflate + base64,
// with strict 2D tile occupancy checking (zero overlapping entities), Factorio 2.0/2.1 16-direction enum,
// real module requests, belt/inserter tier auto-selection, and 3-strategy efficiency comparison.

import zlib from 'node:zlib';

// Factorio 2.0 / 2.1 16-direction enum
const DIR = {
  NORTH: 0,
  EAST: 4,
  SOUTH: 8,
  WEST: 12,
};

// Module specs (Factorio 2.0/2.1 real values)
const MODULE_STATS = {
  1: { speed: 0.2, prod: 0.04, prodSpeed: -0.05, prodPower: 0.4, effPower: -0.3, speedPower: 0.5 },
  2: { speed: 0.3, prod: 0.06, prodSpeed: -0.1, prodPower: 0.6, effPower: -0.4, speedPower: 0.6 },
  3: { speed: 0.5, prod: 0.1, prodSpeed: -0.15, prodPower: 0.8, effPower: -0.5, speedPower: 0.7 },
};

const BELT_TIERS = [
  { name: 'transport-belt', ratePerSec: 15, label_ru: 'Обычный конвейер (15/с)' },
  { name: 'fast-transport-belt', ratePerSec: 30, label_ru: 'Быстрый конвейер (30/с)' },
  { name: 'express-transport-belt', ratePerSec: 45, label_ru: 'Экспресс-конвейер (45/с)' },
];

export function encodeFactorioVersion(verStr = '2.1.28') {
  const [maj = 2, min = 1, pat = 28] = String(verStr).split('.').map((n) => parseInt(n, 10) || 0);
  // Factorio encodes version as uint64: (major << 48) | (minor << 32) | (patch << 16) | dev
  const v = (BigInt(maj) << 48n) | (BigInt(min) << 32n) | (BigInt(pat) << 16n);
  return Number(v);
}

export function encodeBlueprintString(blueprintObj) {
  const json = JSON.stringify(blueprintObj);
  const deflated = zlib.deflateSync(Buffer.from(json, 'utf8'), { level: 9 });
  return '0' + deflated.toString('base64');
}

export function decodeBlueprintString(bpString) {
  const s = String(bpString || '').trim();
  if (!s.startsWith('0')) {
    throw new Error('Неверный формат чертежа Factorio: строка должна начинаться с "0".');
  }
  const buf = Buffer.from(s.slice(1), 'base64');
  const inflated = zlib.inflateSync(buf, { maxOutputLength: 16 * 1024 * 1024 });
  return JSON.parse(inflated.toString('utf8'));
}

// Accurate Factorio base entity footprints (width x height when facing NORTH/SOUTH)
const KNOWN_SIZES = {
  'rocket-silo': [9, 9],
  'oil-refinery': [5, 5],
  'nuclear-reactor': [5, 5],
  'roboport': [4, 4],
  'assembling-machine-1': [3, 3],
  'assembling-machine-2': [3, 3],
  'assembling-machine-3': [3, 3],
  'chemical-plant': [3, 3],
  'centrifuge': [3, 3],
  'electric-furnace': [3, 3],
  'beacon': [3, 3],
  'lab': [3, 3],
  'radar': [3, 3],
  'solar-panel': [3, 3],
  'storage-tank': [3, 3],
  'electric-mining-drill': [3, 3],
  'pumpjack': [3, 3],
  'heat-exchanger': [3, 2],
  'boiler': [3, 2],
  'steam-engine': [3, 5],
  'steam-turbine': [3, 5],
  'stone-furnace': [2, 2],
  'steel-furnace': [2, 2],
  'accumulator': [2, 2],
  'substation': [2, 2],
  'big-electric-pole': [2, 2],
  'train-stop': [2, 2],
  'burner-mining-drill': [2, 2],
  'offshore-pump': [2, 1],
  'gun-turret': [2, 2],
  'laser-turret': [2, 2],
  'flamethrower-turret': [2, 3],
  'artillery-turret': [3, 3],
  'gate': [1, 1],
  'straight-rail': [2, 2],
  'curved-rail': [4, 4],
  'splitter': [2, 1],
  'fast-splitter': [2, 1],
  'express-splitter': [2, 1],
  'turbo-splitter': [2, 1],
  'pump': [1, 2],
  'cargo-wagon': [2, 6],
  'fluid-wagon': [2, 6],
  'locomotive': [2, 6],
};

function classifyEntity(name) {
  const n = String(name || '');
  if (/splitter/.test(n)) return 'splitter';
  if (/underground-belt/.test(n)) return 'underground';
  if (/belt/.test(n)) return 'belt';
  if (/inserter/.test(n)) return 'inserter';
  if (/beacon/.test(n)) return 'beacon';
  if (/assembling-machine|chemical-plant|oil-refinery|centrifuge|furnace|lab|rocket-silo/.test(n)) return 'machine';
  if (/nuclear-reactor|heat-exchanger|heat-pipe|steam-turbine|steam-engine|boiler|solar-panel|accumulator/.test(n)) return 'power';
  if (/electric-pole|substation/.test(n)) return 'pole';
  if (/rail|train-stop|locomotive|wagon/.test(n)) return 'rail';
  if (/pipe|pump|storage-tank/.test(n)) return 'fluid';
  if (/turret|wall|gate|radar|artillery/.test(n)) return 'defense';
  if (/roboport|chest/.test(n)) return 'logistics';
  if (/drill/.test(n)) return 'mining';
  if (/combinator|lamp|speaker/.test(n)) return 'circuit';
  return 'other';
}

function normalizeDir(rawDir, versionMajor = 2) {
  const d = Number(rawDir || 0);
  // Factorio 1.1 used 0..7 (N=0, E=2, S=4, W=6); Factorio 2.0/2.1 uses 0..15 (N=0, E=4, S=8, W=12)
  if (versionMajor >= 2) return d;
  return d * 2;
}

/**
 * Extracts a lightweight, high-accuracy 2D preview dataset from ANY Factorio blueprint string
 * (single blueprint or blueprint book).
 */
export function extractBlueprintPreview(db, bpString, opts = {}) {
  const decoded = decodeBlueprintString(bpString);
  const profileId = opts.profile_id || 'vanilla-2-1';
  const bookIndex = Number(opts.book_index || 0);

  // Collect all inner blueprints if it's a book
  const flat = [];
  const collect = (node, pathLabel = '') => {
    if (node?.blueprint_book?.blueprints) {
      for (const ch of node.blueprint_book.blueprints) {
        collect(ch, node.blueprint_book.label || pathLabel);
      }
    } else if (node?.blueprint) {
      flat.push({ bp: node.blueprint, parent: pathLabel });
    }
  };
  collect(decoded);

  if (flat.length === 0) {
    throw new Error('В чертеже не найдено ни одной схемы.');
  }

  const safeIdx = Math.max(0, Math.min(flat.length - 1, bookIndex));
  const selected = flat[safeIdx].bp;

  // Lookup real building sizes & icons from SQLite
  const iconMap = new Map();
  const dbSizes = new Map();
  if (db) {
    for (const r of db.prepare('SELECT id, width, height, icon FROM buildings WHERE profile_id = ?').all(profileId)) {
      if (r.width && r.height) dbSizes.set(r.id, [Number(r.width), Number(r.height)]);
      if (r.icon) iconMap.set(r.id, r.icon);
    }
    for (const r of db.prepare('SELECT id, icon FROM items WHERE profile_id = ?').all(profileId)) {
      if (r.icon && !iconMap.has(r.id)) iconMap.set(r.id, r.icon);
    }
  }

  const verInt = BigInt(selected.version || decoded.blueprint_book?.version || 0);
  const verMajor = verInt > 0n ? Number((verInt >> 48n) & 0xffffn) : 2;
  const verMinor = verInt > 0n ? Number((verInt >> 32n) & 0xffffn) : 0;
  const verPatch = verInt > 0n ? Number((verInt >> 16n) & 0xffffn) : 0;

  const rawEntities = selected.entities || [];
  const counts = {};
  const parsed = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const e of rawEntities) {
    const name = e.name || 'unknown';
    counts[name] = (counts[name] || 0) + 1;

    const baseSize = KNOWN_SIZES[name] || dbSizes.get(name) || [1, 1];
    const dir16 = normalizeDir(e.direction, verMajor);
    const rotated = dir16 === 4 || dir16 === 12;
    const w = rotated ? baseSize[1] : baseSize[0];
    const h = rotated ? baseSize[0] : baseSize[1];
    const cx = Number(e.position?.x || 0);
    const cy = Number(e.position?.y || 0);
    const x = cx - w / 2;
    const y = cy - h / 2;

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;

    parsed.push({
      name,
      kind: classifyEntity(name),
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      w,
      h,
      cx: Number(cx.toFixed(2)),
      cy: Number(cy.toFixed(2)),
      dir: dir16,
      recipe: e.recipe || null,
      icon: iconMap.get(name) || null,
    });
  }

  const rawTiles = (selected.tiles || []).slice(0, 8000).map((t) => {
    const tx = Number(t.position?.x || 0);
    const ty = Number(t.position?.y || 0);
    if (tx < minX) minX = tx;
    if (ty < minY) minY = ty;
    if (tx + 1 > maxX) maxX = tx + 1;
    if (ty + 1 > maxY) maxY = ty + 1;
    return { name: t.name, x: tx, y: ty };
  });

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 10; maxY = 10;
  }

  // Normalize origin to (0, 0)
  for (const p of parsed) {
    p.x = Number((p.x - minX).toFixed(2));
    p.y = Number((p.y - minY).toFixed(2));
  }
  for (const t of rawTiles) {
    t.x = Number((t.x - minX).toFixed(2));
    t.y = Number((t.y - minY).toFixed(2));
  }

  const topEntities = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count, icon: iconMap.get(name) || null }));

  return {
    label: selected.label || decoded.blueprint_book?.label || 'Blueprint',
    description: selected.description || '',
    factorio_version: `${verMajor}.${verMinor}.${verPatch}`,
    is_book: flat.length > 1,
    book_index: safeIdx,
    book_entries: flat.map((f, idx) => ({
      index: idx,
      label: f.bp.label || `#${idx + 1}`,
      entity_count: f.bp.entities?.length || 0,
    })),
    width: Math.max(1, Number((maxX - minX).toFixed(2))),
    height: Math.max(1, Number((maxY - minY).toFixed(2))),
    entity_count: parsed.length,
    tile_count: rawTiles.length,
    top_entities: topEntities,
    entities: parsed,
    tiles: rawTiles,
  };
}

function entityCenter(tileX, tileY, w, h) {
  return {
    x: Number((tileX + w / 2).toFixed(2)),
    y: Number((tileY + h / 2).toFixed(2)),
  };
}

function makeModuleRequest(moduleName, count, inventoryId) {
  const in_inventory = [];
  for (let s = 0; s < count; s++) {
    in_inventory.push({ inventory: inventoryId, stack: s });
  }
  return [
    {
      id: { name: moduleName },
      items: { in_inventory },
    },
  ];
}

function pickBestMachine(compatBuildings, strategy, overrideId) {
  if (overrideId) {
    const found = compatBuildings.find((b) => b.id === overrideId);
    if (found) return found;
  }
  if (compatBuildings.length === 0) {
    return {
      id: 'assembling-machine-2',
      name_ru: 'Сборочный автомат 2',
      building_type: 'assembling-machine',
      crafting_speed: 0.75,
      energy_usage_watts: 150000,
      module_slots: 2,
      width: 3,
      height: 3,
    };
  }
  const sorted = [...compatBuildings];
  if (strategy === 'eco') {
    // Prefer buildings with module slots (for efficiency modules) and lowest power per speed
    sorted.sort((a, b) => {
      const aScore = ((a.energy_usage_watts || 100000) * (a.module_slots > 0 ? 0.2 : 1)) / Math.max(0.1, a.crafting_speed);
      const bScore = ((b.energy_usage_watts || 100000) * (b.module_slots > 0 ? 0.2 : 1)) / Math.max(0.1, b.crafting_speed);
      return aScore - bScore;
    });
  } else if (strategy === 'beaconed') {
    // Prefer fastest machine with most module slots
    sorted.sort((a, b) => (b.module_slots * 10 + b.crafting_speed) - (a.module_slots * 10 + a.crafting_speed));
  } else {
    // Compact: highest crafting speed per tile footprint
    sorted.sort((a, b) => {
      const aa = Math.max(1, (a.width || 3) * (a.height || 3));
      const ba = Math.max(1, (b.width || 3) * (b.height || 3));
      return b.crafting_speed / ba - a.crafting_speed / aa;
    });
  }
  return sorted[0];
}

function calcPerformanceMetrics(recipe, machine, strategy, moduleTier, beaconCountPerMachine = 0) {
  const tier = [1, 2, 3].includes(Number(moduleTier)) ? Number(moduleTier) : 3;
  const ms = MODULE_STATS[tier];
  const slots = Math.max(0, Number(machine.module_slots || 0));
  const baseSpeed = Number(machine.crafting_speed || 1);
  const basePower = Number(machine.energy_usage_watts || 150000);
  const allowProd = Boolean(recipe.allow_productivity);

  let speedMod = 0;
  let powerMod = 0;
  let prodMod = 0;
  let machineModuleName = null;
  let machineModuleCount = 0;
  let beaconModuleName = null;

  if (strategy === 'eco' && slots > 0) {
    machineModuleName = moduleTier === 1 ? 'efficiency-module' : `efficiency-module-${tier}`;
    machineModuleCount = slots;
    powerMod += ms.effPower * slots;
  } else if (strategy === 'beaconed') {
    if (slots > 0) {
      if (allowProd) {
        machineModuleName = tier === 1 ? 'productivity-module' : `productivity-module-${tier}`;
        machineModuleCount = slots;
        prodMod += ms.prod * slots;
        speedMod += ms.prodSpeed * slots;
        powerMod += ms.prodPower * slots;
      } else {
        machineModuleName = tier === 1 ? 'speed-module' : `speed-module-${tier}`;
        machineModuleCount = slots;
        speedMod += ms.speed * slots;
        powerMod += ms.speedPower * slots;
      }
    }
    if (beaconCountPerMachine > 0) {
      beaconModuleName = tier === 1 ? 'speed-module' : `speed-module-${tier}`;
      // Factorio 2.0/2.1 beacon diminishing returns: effectiveness = 1.5 / sqrt(n) per beacon (2 modules per beacon)
      const beaconStrength = 1.5 / Math.sqrt(beaconCountPerMachine);
      speedMod += beaconCountPerMachine * beaconStrength * (2 * ms.speed);
      powerMod += beaconCountPerMachine * beaconStrength * (2 * ms.speedPower);
    }
  } else if (strategy === 'compact' && slots > 0) {
    // Balanced compact: speed modules for fewer machines, or efficiency if requested
    machineModuleName = tier === 1 ? 'speed-module' : `speed-module-${tier}`;
    machineModuleCount = slots;
    speedMod += ms.speed * slots;
    powerMod += ms.speedPower * slots;
  }

  // Factorio hard clamps: speed >= 0.2x, power >= 0.2x (-80% floor)
  const effectiveSpeed = Math.max(0.2, baseSpeed * (1 + speedMod));
  const effectivePowerMult = Math.max(0.2, 1 + powerMod);
  const machinePowerWatts = basePower * effectivePowerMult;
  const beaconPowerWatts = strategy === 'beaconed' ? 480000 : 0; // 480 kW per Factorio beacon

  const primaryOut = recipe.results?.[0] || { name: recipe.id, expected_amount: 1, type: 'item' };
  const expectedOut = Number(primaryOut.expected_amount ?? primaryOut.amount ?? 1);
  const catalyst = Number(primaryOut.ignored_by_productivity ?? 0);
  const effectiveOut = Math.max(0, expectedOut - catalyst) * (1 + prodMod) + catalyst;
  const craftsPerMinPerMachine = (60 / Math.max(0.01, recipe.energy_required || 0.5)) * effectiveSpeed;
  const itemsPerMinPerMachine = craftsPerMinPerMachine * effectiveOut;

  return {
    effective_speed: Number(effectiveSpeed.toFixed(3)),
    effective_productivity: Number(prodMod.toFixed(3)),
    power_modifier: Number((effectivePowerMult - 1).toFixed(3)),
    machine_power_watts: Math.round(machinePowerWatts),
    beacon_unit_power_watts: beaconPowerWatts,
    items_per_min_per_machine: Number(itemsPerMinPerMachine.toFixed(3)),
    crafts_per_min_per_machine: Number(craftsPerMinPerMachine.toFixed(3)),
    machine_module_name: machineModuleName,
    machine_module_count: machineModuleCount,
    beacon_module_name: beaconModuleName,
    module_tier: tier,
  };
}

/**
 * Generates a complete, strictly non-overlapping Factorio 2.1 blueprint for a recipe.
 */
export function buildEfficiencyBlueprint(db, req) {
  const {
    profile_id: profileId = 'vanilla-2-1',
    recipe_id: recipeId,
    target_rate_per_min: targetRate = 60,
    strategy = 'eco', // 'compact' | 'eco' | 'beaconed'
    module_tier: moduleTier = 3,
    building_id: buildingOverride = null,
    label = null,
    factorio_version: factorioVersion = '2.1.28',
  } = req;

  let recipeRow = db.prepare('SELECT * FROM recipes WHERE profile_id = ? AND id = ?').get(profileId, recipeId);
  if (!recipeRow) {
    // Allow passing an item ID as convenience
    const rel = db
      .prepare("SELECT source_id FROM relationships WHERE profile_id = ? AND relation = 'produces' AND target_id = ? LIMIT 1")
      .get(profileId, recipeId);
    if (rel) {
      recipeRow = db.prepare('SELECT * FROM recipes WHERE profile_id = ? AND id = ?').get(profileId, rel.source_id);
    }
  }
  if (!recipeRow) {
    throw new Error(`Рецепт "${recipeId}" не найден в профиле "${profileId}".`);
  }

  const recipe = {
    ...recipeRow,
    allow_productivity: Boolean(recipeRow.allow_productivity),
    categories: JSON.parse(recipeRow.categories_json || '[]'),
    ingredients: JSON.parse(recipeRow.ingredients_json || '[]'),
    results: JSON.parse(recipeRow.results_json || '[]'),
  };

  const allBuildings = db
    .prepare('SELECT * FROM buildings WHERE profile_id = ?')
    .all(profileId)
    .map((b) => ({
      ...b,
      crafting_categories: JSON.parse(b.crafting_categories_json || '[]'),
      width: Math.max(1, Number(b.width || 3)),
      height: Math.max(1, Number(b.height || 3)),
      module_slots: Number(b.module_slots || 0),
    }));

  const cats = recipe.categories.length ? recipe.categories : [recipe.category];
  const compatBuildings = allBuildings.filter((b) => cats.some((c) => b.crafting_categories.includes(c)));
  const machine = pickBestMachine(compatBuildings, strategy, buildingOverride);
  const mw = Math.max(1, machine.width || 3);
  const mh = Math.max(1, machine.height || 3);

  // Baseline (no modules, no beacons) for savings comparison
  const baselinePerf = calcPerformanceMetrics(recipe, machine, 'baseline', 1, 0);
  const baselineCount = Math.max(1, Math.ceil(Number(targetRate) / Math.max(0.001, baselinePerf.items_per_min_per_machine)));
  const baselineTotalPower = baselineCount * (machine.energy_usage_watts || 150000);

  // Determine machine count with chosen strategy
  const estBeaconsPerMachine = strategy === 'beaconed' ? 2 : 0;
  const perf = calcPerformanceMetrics(recipe, machine, strategy, moduleTier, estBeaconsPerMachine);
  const rawMachinesNeeded = Number(targetRate) / Math.max(0.001, perf.items_per_min_per_machine);
  // Cap physical blueprint size cleanly at 32 machines so blueprint stays crisp and practical
  const machineCount = Math.max(1, Math.min(32, Math.ceil(rawMachinesNeeded)));
  const capped = rawMachinesNeeded > 32;

  // Choose belt & inserter tier from actual line throughput
  const totalOutPerSec = (machineCount * perf.items_per_min_per_machine) / 60;
  const belt = BELT_TIERS.find((b) => b.ratePerSec >= totalOutPerSec * 1.05) || BELT_TIERS[2];
  const inserterName = strategy === 'beaconed' ? 'bulk-inserter' : totalOutPerSec > 8 ? 'fast-inserter' : 'inserter';
  const poleName = strategy === 'beaconed' ? 'substation' : 'medium-electric-pole';

  const hasSolidIngredients = recipe.ingredients.some((i) => i.type !== 'fluid');
  const isFurnace = machine.building_type === 'furnace';

  // Build entity list with strict 2D occupancy map to guarantee ZERO overlaps
  const occupied = new Set();
  const entities = [];
  const previewEntities = [];
  const bom = {};
  let nextEntityNum = 1;

  const canPlace = (tx, ty, w, h) => {
    for (let x = tx; x < tx + w; x++) {
      for (let y = ty; y < ty + h; y++) {
        if (occupied.has(`${x},${y}`)) return false;
      }
    }
    return true;
  };

  const placeEntity = (name, tx, ty, w, h, kind, opts = {}) => {
    if (!canPlace(tx, ty, w, h)) return false;
    for (let x = tx; x < tx + w; x++) {
      for (let y = ty; y < ty + h; y++) {
        occupied.add(`${x},${y}`);
      }
    }
    const ent = {
      entity_number: nextEntityNum++,
      name,
      position: entityCenter(tx, ty, w, h),
    };
    if (opts.direction !== undefined) ent.direction = opts.direction;
    if (opts.recipe && !isFurnace) ent.recipe = opts.recipe;
    if (opts.items) ent.items = opts.items;
    entities.push(ent);
    previewEntities.push({
      id: ent.entity_number,
      name,
      kind,
      x: tx,
      y: ty,
      w,
      h,
      direction: opts.direction ?? 0,
      hasModules: Boolean(opts.items?.length),
      moduleName: opts.moduleName || null,
    });
    bom[name] = (bom[name] || 0) + 1;
    if (opts.moduleName && opts.moduleCount) {
      bom[opts.moduleName] = (bom[opts.moduleName] || 0) + opts.moduleCount;
    }
    return true;
  };

  // Layout geometry (double-row mirrored for compactness when >= 4 machines)
  const useDoubleRow = machineCount >= 4 && strategy !== 'eco';
  const cols = useDoubleRow ? Math.ceil(machineCount / 2) : machineCount;
  const rows = useDoubleRow ? 2 : 1;

  // Vertical layout coordinates:
  // If beaconed: top beacon row (y = 0..2), gap/belt row (y = 3), inserters (y = 4), machines row 0 (y = 5..5+mh-1), ...
  const pitchX = mw + (strategy === 'beaconed' ? 0 : 0);
  const topBeaconY = 0;
  const inputBeltTopY = strategy === 'beaconed' ? 3 : 0;
  const inputInserterTopY = inputBeltTopY + 1;
  const machineRow0Y = inputInserterTopY + 1;
  const outputInserterMidY = machineRow0Y + mh;
  const outputBeltMidY = outputInserterMidY + 1;
  const outputInserterBotY = outputBeltMidY + 1;
  const machineRow1Y = outputInserterBotY + 1;
  const inputInserterBotY = machineRow1Y + mh;
  const inputBeltBotY = inputInserterBotY + 1;
  const botBeaconY = inputBeltBotY + 1;

  let placed = 0;
  const totalWidth = cols * pitchX;

  // 1. Place machines + inserters + electric poles cleanly
  for (let r = 0; r < rows; r++) {
    const my = r === 0 ? machineRow0Y : machineRow1Y;
    const inInsY = r === 0 ? inputInserterTopY : inputInserterBotY;
    const outInsY = r === 0 ? outputInserterMidY : outputInserterBotY;
    const inDir = r === 0 ? DIR.SOUTH : DIR.NORTH;
    const outDir = r === 0 ? DIR.SOUTH : DIR.NORTH;

    for (let c = 0; c < cols; c++) {
      if (placed >= machineCount) break;
      const mx = c * pitchX;

      const modItems =
        perf.machine_module_name && perf.machine_module_count > 0
          ? makeModuleRequest(perf.machine_module_name, perf.machine_module_count, 4)
          : undefined;

      placeEntity(machine.id, mx, my, mw, mh, 'machine', {
        recipe: recipe.id,
        items: modItems,
        moduleName: perf.machine_module_name,
        moduleCount: perf.machine_module_count,
      });

      // Input inserter (centered on machine)
      const midX = mx + Math.floor(mw / 2);
      if (hasSolidIngredients) {
        placeEntity(inserterName, midX, inInsY, 1, 1, 'inserter', { direction: inDir });
      }

      // Output inserter (centered on machine)
      placeEntity(inserterName, midX, outInsY, 1, 1, 'inserter', { direction: outDir });

      // Medium electric pole tucked neatly in the inserter lane (never overlaps machine or belt!)
      if (poleName === 'medium-electric-pole' && (c % 2 === 0 || c === cols - 1)) {
        const poleX = mx;
        const poleY = r === 0 ? inputInserterTopY : inputInserterBotY;
        if (poleX !== midX) {
          placeEntity('medium-electric-pole', poleX, poleY, 1, 1, 'pole');
        }
      }

      placed++;
    }
  }

  // 2. Place Substations for beaconed strategy cleanly at ends of output corridor
  if (poleName === 'substation') {
    const subY = useDoubleRow ? outputBeltMidY + 0 : outputBeltMidY + 1;
    for (let x = 0; x < totalWidth; x += 12) {
      if (useDoubleRow) {
        // Place substation outside the belt lane (to the left/right of machine block)
        placeEntity('substation', totalWidth, Math.max(0, machineRow0Y), 2, 2, 'pole');
        if (x === 0) placeEntity('substation', -2, Math.max(0, machineRow0Y), 2, 2, 'pole');
      } else {
        placeEntity('substation', x, subY, 2, 2, 'pole');
      }
    }
  }

  // 3. Place Beacons (aligned along outer rows for beaconed strategy)
  let beaconCount = 0;
  if (strategy === 'beaconed' && perf.beacon_module_name) {
    const beaconItems = makeModuleRequest(perf.beacon_module_name, 2, 1);
    for (let x = 0; x + 3 <= totalWidth; x += 3) {
      if (
        placeEntity('beacon', x, topBeaconY, 3, 3, 'beacon', {
          items: beaconItems,
          moduleName: perf.beacon_module_name,
          moduleCount: 2,
        })
      ) {
        beaconCount++;
      }
      if (useDoubleRow) {
        if (
          placeEntity('beacon', x, botBeaconY, 3, 3, 'beacon', {
            items: beaconItems,
            moduleName: perf.beacon_module_name,
            moduleCount: 2,
          })
        ) {
          beaconCount++;
        }
      }
    }
  }

  // 4. Place continuous Input & Output Transport Belts
  for (let x = 0; x < totalWidth; x++) {
    if (hasSolidIngredients) {
      placeEntity(belt.name, x, inputBeltTopY, 1, 1, 'belt-in', { direction: DIR.EAST });
      if (useDoubleRow) {
        placeEntity(belt.name, x, inputBeltBotY, 1, 1, 'belt-in', { direction: DIR.EAST });
      }
    }
    placeEntity(belt.name, x, outputBeltMidY, 1, 1, 'belt-out', { direction: DIR.EAST });
  }

  // 5. #3 Smart Fluid Pipe Bus Routing for fluid recipes (e.g. battery, processing-unit, lubricant)
  const fluidIngredients = recipe.ingredients.filter((i) => i.type === 'fluid');
  const fluidResults = recipe.results.filter((r) => r.type === 'fluid');
  const fluidLines = [...fluidIngredients, ...fluidResults];
  if (fluidLines.length > 0) {
    const pipeBusY = -1;
    for (let x = 0; x < totalWidth; x++) {
      const isPort = (x % mw) === Math.floor(mw / 2);
      if (isPort) {
        placeEntity('pipe-to-ground', x, pipeBusY, 1, 1, 'fluid', { direction: DIR.SOUTH });
      } else {
        placeEntity('pipe', x, pipeBusY, 1, 1, 'fluid');
      }
    }
    // Add second clean horizontal pipe line if recipe has multiple fluids (e.g. oil/sulfuric/water)
    if (fluidLines.length > 1) {
      const secondY = useDoubleRow ? inputBeltBotY + 1 : outputBeltMidY + 1;
      for (let x = 0; x < totalWidth; x++) {
        placeEntity('pipe', x, secondY, 1, 1, 'fluid');
      }
    }
  }

  // Compute exact bounding box
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pe of previewEntities) {
    minX = Math.min(minX, pe.x);
    minY = Math.min(minY, pe.y);
    maxX = Math.max(maxX, pe.x + pe.w);
    maxY = Math.max(maxY, pe.y + pe.h);
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const area = width * height;

  // Normalize positions relative to (0, 0) for tidy blueprint placement
  for (const ent of entities) {
    ent.position.x = Number((ent.position.x - minX).toFixed(2));
    ent.position.y = Number((ent.position.y - minY).toFixed(2));
  }
  for (const pe of previewEntities) {
    pe.x -= minX;
    pe.y -= minY;
  }

  const totalPowerWatts = machineCount * perf.machine_power_watts + beaconCount * perf.beacon_unit_power_watts;
  const achievedRatePerMin = Number((machineCount * perf.items_per_min_per_machine).toFixed(2));
  const powerSavedPct =
    baselineTotalPower > 0 ? Number((((baselineTotalPower - totalPowerWatts) / baselineTotalPower) * 100).toFixed(1)) : 0;
  const energyPerItemKj = achievedRatePerMin > 0 ? Number((((totalPowerWatts / 1000) * 60) / achievedRatePerMin).toFixed(1)) : 0;
  const throughputPerTile = Number((achievedRatePerMin / Math.max(1, area)).toFixed(3));

  const strategyTitle = {
    compact: 'Компактный',
    eco: 'Энергоэффективный',
    beaconed: 'Максимальная производительность',
  }[strategy] || strategy;

  const bpLabel = label || `[FKA ${strategyTitle}] ${recipe.name_ru || recipe.id} (${achievedRatePerMin}/м)`;
  const blueprintObject = {
    blueprint: {
      item: 'blueprint',
      label: bpLabel,
      description: `Generated by Factorio Knowledge Assistant · Strategy: ${strategy} · Target: ${targetRate}/min · Actual: ${achievedRatePerMin}/min · Power: ${(totalPowerWatts / 1e6).toFixed(2)} MW · Footprint: ${width}x${height}`,
      icons: [
        {
          signal: { type: 'item', name: machine.id },
          index: 1,
        },
        {
          signal: { type: recipe.results?.[0]?.type === 'fluid' ? 'fluid' : 'item', name: recipe.results?.[0]?.name || recipe.id },
          index: 2,
        },
      ],
      entities,
      version: encodeFactorioVersion(factorioVersion),
    },
  };

  const blueprintString = encodeBlueprintString(blueprintObject);

  // Build comparison table across all 3 strategies for this exact recipe & target
  const strategyComparison = ['compact', 'eco', 'beaconed'].map((st) => {
    const m = pickBestMachine(compatBuildings, st, buildingOverride);
    const estB = st === 'beaconed' ? 2 : 0;
    const p = calcPerformanceMetrics(recipe, m, st, moduleTier, estB);
    const cnt = Math.max(1, Math.min(32, Math.ceil(Number(targetRate) / Math.max(0.001, p.items_per_min_per_machine))));
    const bc = st === 'beaconed' ? Math.ceil(cnt / 2) + 1 : 0;
    const pw = cnt * p.machine_power_watts + bc * p.beacon_unit_power_watts;
    const estRate = Number((cnt * p.items_per_min_per_machine).toFixed(1));
    const estEnergyPerItem = estRate > 0 ? Number((((pw / 1000) * 60) / estRate).toFixed(1)) : 0;
    const estRows = cnt >= 4 && st !== 'eco' ? 2 : 1;
    const estCols = Math.ceil(cnt / estRows);
    const estArea = (estCols * Math.max(1, m.width || 3)) * (estRows * (Math.max(1, m.height || 3) + 2) + (st === 'beaconed' ? 6 : 2));
    return {
      strategy: st,
      machine_id: m.id,
      machine_name_ru: m.name_ru || m.id,
      machine_count: cnt,
      beacon_count: bc,
      power_watts: pw,
      achieved_rate_per_min: estRate,
      energy_per_item_kj: estEnergyPerItem,
      estimated_area: estArea,
      productivity_bonus_pct: Math.round(p.effective_productivity * 100),
      power_saved_vs_base_pct:
        baselineTotalPower > 0 ? Number((((baselineTotalPower - pw) / baselineTotalPower) * 100).toFixed(1)) : 0,
    };
  });

  // Compute balanced efficiency score (0–100)
  const minEpi = Math.max(0.1, Math.min(...strategyComparison.map((s) => s.energy_per_item_kj || 999999)));
  const minArea = Math.max(1, Math.min(...strategyComparison.map((s) => s.estimated_area || 999999)));
  const efficiencyScore = Math.min(
    100,
    Math.round(
      (strategy === 'eco' ? 0.65 : strategy === 'compact' ? 0.45 : 0.35) * (minEpi / Math.max(0.1, energyPerItemKj)) * 100 +
      (strategy === 'compact' ? 0.55 : strategy === 'eco' ? 0.35 : 0.65) * (minArea / Math.max(1, area)) * 100
    )
  );

  return {
    blueprint_string: blueprintString,
    blueprint_label: bpLabel,
    strategy,
    recipe_id: recipe.id,
    recipe_name_ru: recipe.name_ru || recipe.id,
    machine_id: machine.id,
    machine_name_ru: machine.name_ru || machine.id,
    machine_count: machineCount,
    beacon_count: beaconCount,
    belt_tier: belt.name,
    inserter_tier: inserterName,
    pole_tier: poleName,
    capped_at_32: capped,
    target_rate_per_min: Number(targetRate),
    achieved_rate_per_min: achievedRatePerMin,
    footprint: { width, height, area },
    power_watts: totalPowerWatts,
    baseline_power_watts: baselineTotalPower,
    power_saved_pct: powerSavedPct,
    energy_per_item_kj: energyPerItemKj,
    throughput_per_tile: throughputPerTile,
    efficiency_score: efficiencyScore,
    effective_speed: perf.effective_speed,
    effective_productivity: perf.effective_productivity,
    power_modifier: perf.power_modifier,
    entity_count: entities.length,
    bom,
    preview_entities: previewEntities,
    strategy_comparison: strategyComparison,
    compatible_buildings: compatBuildings.map((b) => ({
      id: b.id,
      name_ru: b.name_ru || b.id,
      crafting_speed: b.crafting_speed,
      module_slots: b.module_slots,
    })),
    has_fluids: recipe.ingredients.some((i) => i.type === 'fluid') || recipe.results.some((r) => r.type === 'fluid'),
  };
}
