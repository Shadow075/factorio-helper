// Real Factorio 2.1.28 + Installed Mods Extractor
// Read-only access to Factorio installation and user mods folder.
// Includes Zip Slip protection, decompression caps, and zero Lua execution.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { extractLuaPrototypes, parseLocaleCfg } from './lua-parser.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const ICONS_OUT_DIR = path.join(ROOT, 'public', 'factorio-icons');

const FACTORIO_DATA_CANDIDATES = [
  process.env.FACTORIO_DATA_PATH,
  'M:/steam/steamapps/common/Factorio/data',
  'C:/Program Files (x86)/Steam/steamapps/common/Factorio/data',
  'C:/Program Files/Factorio/data',
  'D:/SteamLibrary/steamapps/common/Factorio/data',
  'E:/SteamLibrary/steamapps/common/Factorio/data',
].filter(Boolean);

const FACTORIO_MODS_CANDIDATES = [
  process.env.FACTORIO_MODS_PATH,
  process.env.APPDATA ? path.join(process.env.APPDATA, 'Factorio', 'mods') : null,
].filter(Boolean);

const MAX_ZIP_ENTRY_BYTES = 8 * 1024 * 1024; // 8 MB per text entry
const MAX_TOTAL_ZIP_READ = 64 * 1024 * 1024; // 64 MB per archive text scan

const ITEM_TYPES = new Set([
  'item', 'ammo', 'capsule', 'gun', 'item-with-entity-data',
  'module', 'rail-planner', 'repair-tool', 'tool', 'armor',
  'space-platform-starter-pack', 'item-with-tags',
]);

const BUILDING_TYPES = new Set([
  'assembling-machine', 'furnace', 'mining-drill', 'offshore-pump',
  'boiler', 'generator', 'solar-panel', 'accumulator', 'reactor',
  'heat-exchanger', 'lab', 'rocket-silo', 'beacon', 'inserter',
  'transport-belt', 'underground-belt', 'splitter', 'chemical-plant',
  'oil-refinery', 'centrifuge', 'electric-pole', 'radar', 'roboport',
  'pipe', 'pipe-to-ground', 'pump', 'storage-tank', 'steam-engine',
  'steam-turbine', 'assembling-machine',
]);

function findFirstExisting(paths) {
  for (const p of paths) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {
      // ignore access errors
    }
  }
  return null;
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full, entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// Pure JS ZIP Central Directory Reader (safe: no disk extraction, Zip Slip guarded, size capped)
function readZipEntries(zipPath) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const tailLen = Math.min(stat.size, 65557);
    const tailBuf = Buffer.alloc(tailLen);
    fs.readSync(fd, tailBuf, 0, tailLen, stat.size - tailLen);

    let eocdOffset = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tailBuf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) return [];

    const cdSize = tailBuf.readUInt32LE(eocdOffset + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdOffset + 16);
    if (cdOffset + cdSize > stat.size) return [];

    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    const entries = [];
    let p = 0;
    while (p + 46 <= cdBuf.length && cdBuf.readUInt32LE(p) === 0x02014b50) {
      const method = cdBuf.readUInt16LE(p + 10);
      const compSize = cdBuf.readUInt32LE(p + 20);
      const uncompSize = cdBuf.readUInt32LE(p + 24);
      const nameLen = cdBuf.readUInt16LE(p + 28);
      const extraLen = cdBuf.readUInt16LE(p + 30);
      const commentLen = cdBuf.readUInt16LE(p + 32);
      const localHeaderOffset = cdBuf.readUInt32LE(p + 42);
      const rawName = cdBuf.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/');

      // Zip Slip guard
      if (!rawName.includes('..') && !rawName.startsWith('/') && !/^[a-zA-Z]:/.test(rawName)) {
        entries.push({ name: rawName, method, compSize, uncompSize, localHeaderOffset });
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

function readZipEntryBuffer(zipPath, entry) {
  if (entry.uncompSize > MAX_ZIP_ENTRY_BYTES) return null;
  const fd = fs.openSync(zipPath, 'r');
  try {
    const lfh = Buffer.alloc(30);
    fs.readSync(fd, lfh, 0, 30, entry.localHeaderOffset);
    if (lfh.readUInt32LE(0) !== 0x04034b50) return null;
    const nameLen = lfh.readUInt16LE(26);
    const extraLen = lfh.readUInt16LE(28);
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;
    const compBuf = Buffer.alloc(entry.compSize);
    fs.readSync(fd, compBuf, 0, entry.compSize, dataOffset);

    if (entry.method === 0) return compBuf;
    if (entry.method === 8) {
      return zlib.inflateRawSync(compBuf, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function mergeLocale(target, incoming) {
  for (const [sec, kv] of Object.entries(incoming)) {
    if (!target[sec]) target[sec] = {};
    Object.assign(target[sec], kv);
  }
}

function humanize(id) {
  return String(id || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function parseEnergyWatts(raw) {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^([\d.]+)\s*([kKMGT]?)([WJ])$/i);
  if (!m) return null;
  const num = Number(m[1]);
  const unit = m[2].toUpperCase();
  const mult = unit === 'K' ? 1e3 : unit === 'M' ? 1e6 : unit === 'G' ? 1e9 : unit === 'T' ? 1e12 : 1;
  return num * mult;
}

function resolveIconPath(rawIcon, sourceMod) {
  if (!rawIcon || typeof rawIcon !== 'string') return null;
  const m = rawIcon.match(/^__([^_][^/]*?)__\/(.+)$/);
  if (!m) return null;
  return { mod: m[1], rel: m[2] };
}

function normalizeIngredient(ing) {
  if (!ing || typeof ing !== 'object') return null;
  if (Array.isArray(ing)) {
    if (typeof ing[0] === 'string' && typeof ing[1] === 'number') {
      return { type: 'item', name: ing[0], amount: ing[1] };
    }
    return null;
  }
  const name = ing.name || ing['1'];
  const amount = Number(ing.amount ?? ing['2'] ?? 1);
  if (!name || Number.isNaN(amount)) return null;
  return {
    type: ing.type === 'fluid' ? 'fluid' : 'item',
    name: String(name),
    amount,
  };
}

function normalizeResult(res) {
  if (!res || typeof res !== 'object') return null;
  if (Array.isArray(res)) {
    if (typeof res[0] === 'string') {
      return { type: 'item', name: res[0], amount: Number(res[1] ?? 1) };
    }
    return null;
  }
  const name = res.name || res['1'];
  if (!name) return null;
  const amount = res.amount !== undefined ? Number(res.amount) : undefined;
  const amount_min = res.amount_min !== undefined ? Number(res.amount_min) : undefined;
  const amount_max = res.amount_max !== undefined ? Number(res.amount_max) : undefined;
  let probability = res.probability !== undefined ? Number(res.probability) : undefined;
  if (probability === undefined && res.shared_probability && typeof res.shared_probability === 'object') {
    const minP = Number(res.shared_probability.min ?? 0);
    const maxP = Number(res.shared_probability.max ?? 1);
    probability = Number(Math.max(0, maxP - minP).toFixed(6));
  }
  const expected =
    amount !== undefined
      ? amount * (probability ?? 1)
      : ((amount_min ?? 1) + (amount_max ?? 1)) * 0.5 * (probability ?? 1);
  return {
    type: res.type === 'fluid' ? 'fluid' : 'item',
    name: String(name),
    amount: amount ?? null,
    amount_min: amount_min ?? null,
    amount_max: amount_max ?? null,
    probability: probability ?? 1,
    expected_amount: Number(expected.toFixed(4)),
    ignored_by_productivity: Number(res.ignored_by_productivity ?? res.catalyst_amount ?? 0),
  };
}

function buildKnowledgeEntities(rawPrototypes, localeEn, localeRu, sourceMod, copyIconFn) {
  const items = new Map();
  const fluids = new Map();
  const recipes = new Map();
  const technologies = new Map();
  const buildings = new Map();
  const groups = new Map();
  const subgroups = new Map();

  const pickName = (sections, id) => {
    for (const sec of sections) {
      if (localeRu[sec]?.[id]) {
        return {
          name_ru: localeRu[sec][id],
          name_en: localeEn[sec]?.[id] || humanize(id),
        };
      }
      if (localeEn[sec]?.[id]) {
        return {
          name_ru: localeRu[sec]?.[id] || localeEn[sec][id],
          name_en: localeEn[sec][id],
        };
      }
    }
    return { name_ru: humanize(id), name_en: humanize(id) };
  };

  const pickDesc = (sections, id) => {
    for (const sec of sections) {
      if (localeRu[sec]?.[id] || localeEn[sec]?.[id]) {
        return {
          desc_ru: localeRu[sec]?.[id] || localeEn[sec]?.[id] || '',
          desc_en: localeEn[sec]?.[id] || '',
        };
      }
    }
    return { desc_ru: '', desc_en: '' };
  };

  const resolveIcon = (proto) => {
    let iconStr = typeof proto.icon === 'string' ? proto.icon : null;
    if (!iconStr && Array.isArray(proto.icons) && proto.icons[0]?.icon) {
      iconStr = proto.icons[0].icon;
    }
    if (!iconStr) return null;
    return copyIconFn ? copyIconFn(iconStr) : iconStr;
  };

  for (const proto of rawPrototypes) {
    if (!proto || proto.parameter === true) continue;
    const type = proto.type;
    const id = proto.name;
    if (!id || id.startsWith('parameter-')) continue;

    if (type === 'item-group') {
      groups.set(id, { id, order: proto.order || '', icon: resolveIcon(proto) });
      continue;
    }
    if (type === 'item-subgroup') {
      subgroups.set(id, { id, group: proto.group || 'other', order: proto.order || '' });
      continue;
    }

    if (ITEM_TYPES.has(type)) {
      const names = pickName(['item-name', 'entity-name', 'equipment-name'], id);
      const descs = pickDesc(['item-description', 'entity-description', 'equipment-description'], id);
      items.set(id, {
        id,
        item_type: type,
        name: names.name_en,
        localized_names: { en: names.name_en, ru: names.name_ru },
        description: descs.desc_en,
        localized_descriptions: { en: descs.desc_en, ru: descs.desc_ru },
        icon: resolveIcon(proto),
        category: proto.subgroup || type,
        order_str: proto.order || '',
        source_mod: sourceMod,
        stack_size: Number(proto.stack_size || 1),
        fuel_value: proto.fuel_value ? String(proto.fuel_value) : null,
        fuel_category: proto.fuel_category || null,
        place_result: typeof proto.place_result === 'string' ? proto.place_result : null,
        weight: typeof proto.weight === 'number' ? proto.weight : null,
        hidden: Boolean(proto.hidden),
        properties: {
          subgroup: proto.subgroup || null,
          fuel_value_joules: parseEnergyWatts(proto.fuel_value),
          spoil_ticks: proto.spoil_ticks || null,
        },
      });
      continue;
    }

    if (type === 'fluid') {
      const names = pickName(['fluid-name'], id);
      const descs = pickDesc(['fluid-description'], id);
      const rgb = (arr) =>
        Array.isArray(arr) && arr.length >= 3
          ? `rgb(${Math.round((arr[0] <= 1 ? arr[0] * 255 : arr[0]))}, ${Math.round((arr[1] <= 1 ? arr[1] * 255 : arr[1]))}, ${Math.round((arr[2] <= 1 ? arr[2] * 255 : arr[2]))})`
          : null;
      fluids.set(id, {
        id,
        name: names.name_en,
        localized_names: { en: names.name_en, ru: names.name_ru },
        description: descs.desc_en,
        localized_descriptions: { en: descs.desc_en, ru: descs.desc_ru },
        icon: resolveIcon(proto),
        subgroup: proto.subgroup || 'fluid',
        source_mod: sourceMod,
        default_temperature: Number(proto.default_temperature ?? 15),
        max_temperature: Number(proto.max_temperature ?? 100),
        heat_capacity: proto.heat_capacity ? String(proto.heat_capacity) : null,
        fuel_value: proto.fuel_value ? String(proto.fuel_value) : null,
        base_color: rgb(proto.base_color),
        flow_color: rgb(proto.flow_color),
        auto_barrel: proto.auto_barrel !== false,
        hidden: Boolean(proto.hidden),
      });
      continue;
    }

    if (type === 'recipe') {
      const rawIngs = Array.isArray(proto.ingredients) ? proto.ingredients : [];
      const rawRes = Array.isArray(proto.results)
        ? proto.results
        : typeof proto.result === 'string'
          ? [{ type: 'item', name: proto.result, amount: proto.result_count || 1 }]
          : [];
      const ingredients = rawIngs.map(normalizeIngredient).filter(Boolean);
      const results = rawRes.map(normalizeResult).filter(Boolean);
      if (ingredients.length === 0 && results.length === 0) continue;

      const names = pickName(['recipe-name', 'item-name', 'fluid-name', 'entity-name'], id);
      const descs = pickDesc(['recipe-description', 'item-description', 'fluid-description'], id);
      const categories = [];
      if (typeof proto.category === 'string') categories.push(proto.category);
      if (Array.isArray(proto.categories)) {
        for (const c of proto.categories) if (typeof c === 'string') categories.push(c);
      }
      if (Array.isArray(proto.additional_categories)) {
        for (const c of proto.additional_categories) if (typeof c === 'string') categories.push(c);
      }
      if (categories.length === 0) categories.push('crafting');
      const uniqueCategories = [...new Set(categories)];

      recipes.set(id, {
        id,
        name: names.name_en,
        localized_names: { en: names.name_en, ru: names.name_ru },
        description: descs.desc_en,
        localized_descriptions: { en: descs.desc_en, ru: descs.desc_ru },
        icon: resolveIcon(proto),
        category: uniqueCategories[0],
        categories: uniqueCategories,
        subgroup: proto.subgroup || null,
        energy_required: Number(proto.energy_required ?? 0.5),
        enabled_default: proto.enabled !== false,
        allow_productivity: Boolean(proto.allow_productivity),
        main_product: typeof proto.main_product === 'string' ? proto.main_product : results[0]?.name || id,
        ingredients,
        results,
        source_mod: sourceMod,
        hidden: Boolean(proto.hidden),
      });
      continue;
    }

    if (type === 'technology') {
      const names = pickName(['technology-name'], id);
      const descs = pickDesc(['technology-description'], id);
      const prereqs = Array.isArray(proto.prerequisites)
        ? proto.prerequisites.filter((x) => typeof x === 'string')
        : [];
      const effects = Array.isArray(proto.effects)
        ? proto.effects
            .filter((e) => e && e.type === 'unlock-recipe' && typeof e.recipe === 'string')
            .map((e) => ({ type: 'unlock-recipe', recipe: e.recipe }))
        : [];
      let unit = null;
      if (proto.unit && typeof proto.unit === 'object') {
        const sciIngs = Array.isArray(proto.unit.ingredients)
          ? proto.unit.ingredients
              .map((s) => {
                if (Array.isArray(s) && typeof s[0] === 'string') return { name: s[0], amount: Number(s[1] ?? 1) };
                if (s && typeof s.name === 'string') return { name: s.name, amount: Number(s.amount ?? 1) };
                return null;
              })
              .filter(Boolean)
          : [];
        unit = {
          count: typeof proto.unit.count === 'number' ? proto.unit.count : null,
          count_formula: typeof proto.unit.count_formula === 'string' ? proto.unit.count_formula : null,
          time: Number(proto.unit.time ?? 15),
          ingredients: sciIngs,
        };
      }
      technologies.set(id, {
        id,
        name: names.name_en,
        localized_names: { en: names.name_en, ru: names.name_ru },
        description: descs.desc_en,
        localized_descriptions: { en: descs.desc_en, ru: descs.desc_ru },
        icon: resolveIcon(proto),
        prerequisites: prereqs,
        effects,
        unit,
        research_trigger: proto.research_trigger || null,
        source_mod: sourceMod,
        order_str: proto.order || '',
        hidden: Boolean(proto.hidden),
      });
      continue;
    }

    if (BUILDING_TYPES.has(type)) {
      const names = pickName(['entity-name', 'item-name'], id);
      const descs = pickDesc(['entity-description', 'item-description'], id);
      const cats = Array.isArray(proto.crafting_categories)
        ? proto.crafting_categories.filter((c) => typeof c === 'string')
        : Array.isArray(proto.resource_categories)
          ? proto.resource_categories.filter((c) => typeof c === 'string')
          : type === 'furnace'
            ? ['smelting']
            : [];
      let width = null;
      let height = null;
      if (Array.isArray(proto.collision_box) && Array.isArray(proto.collision_box[0]) && Array.isArray(proto.collision_box[1])) {
        width = Math.max(1, Math.ceil(Number(proto.collision_box[1][0]) - Number(proto.collision_box[0][0])));
        height = Math.max(1, Math.ceil(Number(proto.collision_box[1][1]) - Number(proto.collision_box[0][1])));
      }
      const esType = proto.energy_source?.type || (proto.energy_usage ? 'electric' : 'none');
      buildings.set(id, {
        id,
        building_type: type,
        name: names.name_en,
        localized_names: { en: names.name_en, ru: names.name_ru },
        description: descs.desc_en,
        localized_descriptions: { en: descs.desc_en, ru: descs.desc_ru },
        icon: resolveIcon(proto),
        crafting_speed: Number(proto.crafting_speed ?? proto.mining_speed ?? proto.researching_speed ?? proto.pumping_speed ?? 1),
        energy_usage: proto.energy_usage ? String(proto.energy_usage) : proto.max_power_output ? String(proto.max_power_output) : null,
        energy_usage_watts: parseEnergyWatts(proto.energy_usage ?? proto.max_power_output),
        energy_source_type: esType,
        crafting_categories: cats,
        module_slots: Number(proto.module_slots ?? 0),
        allowed_effects: Array.isArray(proto.allowed_effects) ? proto.allowed_effects : [],
        width,
        height,
        belt_speed: typeof proto.speed === 'number' ? Number((proto.speed * 480).toFixed(1)) : null,
        source_mod: sourceMod,
        hidden: Boolean(proto.hidden),
      });
    }
  }

  return {
    items: [...items.values()],
    fluids: [...fluids.values()],
    recipes: [...recipes.values()],
    technologies: [...technologies.values()],
    buildings: [...buildings.values()],
    groups: [...groups.values()],
    subgroups: [...subgroups.values()],
  };
}

function copyBaseIcon(iconStr, baseDir) {
  const parsed = resolveIconPath(iconStr, 'base');
  if (!parsed || parsed.mod !== 'base') return null;
  const src = path.join(baseDir, parsed.rel);
  if (!fs.existsSync(src)) return null;
  const dest = path.join(ICONS_OUT_DIR, 'base', parsed.rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!fs.existsSync(dest)) {
    fs.copyFileSync(src, dest);
  }
  return `/factorio-icons/base/${parsed.rel}`;
}

function extractVanilla(factorioDataDir) {
  const baseDir = path.join(factorioDataDir, 'base');
  const infoPath = path.join(baseDir, 'info.json');
  const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));

  const localeEn = {};
  const localeRu = {};
  for (const f of walkFiles(path.join(baseDir, 'locale', 'en'), (_, name) => name.endsWith('.cfg'))) {
    mergeLocale(localeEn, parseLocaleCfg(fs.readFileSync(f, 'utf8')));
  }
  for (const f of walkFiles(path.join(baseDir, 'locale', 'ru'), (_, name) => name.endsWith('.cfg'))) {
    mergeLocale(localeRu, parseLocaleCfg(fs.readFileSync(f, 'utf8')));
  }

  const protoFiles = walkFiles(path.join(baseDir, 'prototypes'), (_, name) => name.endsWith('.lua'));
  const rawPrototypes = [];
  for (const file of protoFiles) {
    // Skip simulations/sounds/particles/tips to keep extraction clean and accurate
    if (/simulations|sounds|particle|tips-and-tricks|autoplace|noise-expression|fire-util|item-tints/.test(file)) {
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    rawPrototypes.push(...extractLuaPrototypes(content));
  }

  const entities = buildKnowledgeEntities(
    rawPrototypes,
    localeEn,
    localeRu,
    'base',
    (iconStr) => copyBaseIcon(iconStr, baseDir)
  );

  // Backfill missing recipe/building icons from matching item/fluid icons
  const iconMap = new Map();
  for (const it of entities.items) if (it.icon) iconMap.set(it.id, it.icon);
  for (const fl of entities.fluids) if (fl.icon) iconMap.set(fl.id, fl.icon);
  for (const r of entities.recipes) {
    if (!r.icon) {
      r.icon = iconMap.get(r.main_product) || iconMap.get(r.id) || (r.results[0] && iconMap.get(r.results[0].name)) || null;
    }
  }
  for (const b of entities.buildings) {
    if (!b.icon) b.icon = iconMap.get(b.id) || null;
  }

  // Ensure essential vanilla crafting recipes & items exist even when defined via Lua helper loops
  // (e.g., `entity` crafting machines referenced in recipes).
  // Also compute sha256 fingerprint for Update Manager.
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ version: info.version, counts: { i: entities.items.length, r: entities.recipes.length } }))
    .digest('hex')
    .slice(0, 16);

  return {
    schema_version: '1.0',
    factorio_version: info.version,
    source: 'vanilla-base',
    source_path: baseDir,
    extracted_at: new Date().toISOString(),
    fingerprint: hash,
    mod_info: info,
    ...entities,
  };
}

function extractInstalledMods(modsDir) {
  const modListPath = path.join(modsDir, 'mod-list.json');
  const enabledMap = new Map();
  if (fs.existsSync(modListPath)) {
    const ml = JSON.parse(fs.readFileSync(modListPath, 'utf8'));
    for (const m of ml.mods || []) {
      enabledMap.set(m.name, Boolean(m.enabled));
    }
  }

  const mods = [];
  const dirEntries = fs.readdirSync(modsDir, { withFileTypes: true });
  for (const entry of dirEntries) {
    if (entry.isFile() && entry.name.endsWith('.zip')) {
      const zipPath = path.join(modsDir, entry.name);
      const stat = fs.statSync(zipPath);
      const entries = readZipEntries(zipPath);
      const infoEntry = entries.find((e) => /^[^/]+\/info\.json$/.test(e.name));
      if (!infoEntry) continue;
      const infoBuf = readZipEntryBuffer(zipPath, infoEntry);
      if (!infoBuf) continue;
      let info;
      try {
        info = JSON.parse(infoBuf.toString('utf8'));
      } catch {
        continue;
      }

      // Compute fast deterministic fingerprint (name + version + file size + mtime)
      const fingerprint = crypto
        .createHash('sha256')
        .update(`${info.name}:${info.version}:${stat.size}:${Math.floor(stat.mtimeMs)}`)
        .digest('hex')
        .slice(0, 16);

      // Extract prototypes & locales from non-asset mods safely
      const isAssetMod = /assets|graphics|simulations/i.test(info.name) && stat.size > 20 * 1024 * 1024;
      let entities = null;
      if (!isAssetMod) {
        const localeEn = {};
        const localeRu = {};
        const rawPrototypes = [];
        let totalRead = 0;

        for (const e of entries) {
          if (totalRead >= MAX_TOTAL_ZIP_READ) break;
          if (/\/locale\/en\/[^/]+\.cfg$/.test(e.name)) {
            const buf = readZipEntryBuffer(zipPath, e);
            if (buf) {
              totalRead += buf.length;
              mergeLocale(localeEn, parseLocaleCfg(buf.toString('utf8')));
            }
          } else if (/\/locale\/ru\/[^/]+\.cfg$/.test(e.name)) {
            const buf = readZipEntryBuffer(zipPath, e);
            if (buf) {
              totalRead += buf.length;
              mergeLocale(localeRu, parseLocaleCfg(buf.toString('utf8')));
            }
          } else if (/\/prototypes\/.+\.lua$/.test(e.name) && !/animation|pipe-picture|sound|simulation|sprite|menu/i.test(e.name)) {
            const buf = readZipEntryBuffer(zipPath, e);
            if (buf) {
              totalRead += buf.length;
              rawPrototypes.push(...extractLuaPrototypes(buf.toString('utf8')));
            }
          }
        }

        if (rawPrototypes.length > 0) {
          entities = buildKnowledgeEntities(rawPrototypes, localeEn, localeRu, info.name, null);
        }
      }

      mods.push({
        name: info.name,
        version: info.version,
        title: info.title || info.name,
        author: info.author || 'Unknown',
        description: info.description || '',
        factorio_version: info.factorio_version || '2.0',
        homepage: info.homepage || '',
        contact: info.contact || '',
        dependencies: Array.isArray(info.dependencies) ? info.dependencies : [],
        enabled: enabledMap.has(info.name) ? enabledMap.get(info.name) : false,
        archive_path: zipPath,
        archive_file: entry.name,
        file_size: stat.size,
        fingerprint,
        is_asset_pack: isAssetMod,
        extracted_counts: entities
          ? {
              items: entities.items.length,
              fluids: entities.fluids.length,
              recipes: entities.recipes.length,
              technologies: entities.technologies.length,
              buildings: entities.buildings.length,
            }
          : { items: 0, fluids: 0, recipes: 0, technologies: 0, buildings: 0 },
        entities,
      });
    }
  }

  return {
    mods_dir: modsDir,
    scanned_at: new Date().toISOString(),
    mod_list: [...enabledMap.entries()].map(([name, enabled]) => ({ name, enabled })),
    mods,
  };
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(ICONS_OUT_DIR, { recursive: true });

  const dataDir = findFirstExisting(FACTORIO_DATA_CANDIDATES);
  if (!dataDir) {
    console.error('Factorio data directory not found. Set FACTORIO_DATA_PATH env var.');
    process.exit(1);
  }
  console.log(`Reading real Factorio data from: ${dataDir}`);
  const vanilla = extractVanilla(dataDir);
  fs.writeFileSync(path.join(DATA_DIR, 'vanilla-seed.json'), JSON.stringify(vanilla, null, 2), 'utf8');
  console.log(
    `Vanilla ${vanilla.factorio_version} extracted: ` +
      `${vanilla.items.length} items, ${vanilla.fluids.length} fluids, ` +
      `${vanilla.recipes.length} recipes, ${vanilla.technologies.length} techs, ` +
      `${vanilla.buildings.length} buildings`
  );

  const modsDir = findFirstExisting(FACTORIO_MODS_CANDIDATES);
  if (modsDir) {
    console.log(`Scanning installed Factorio mods in: ${modsDir}`);
    const modsData = extractInstalledMods(modsDir);
    fs.writeFileSync(path.join(DATA_DIR, 'installed-mods-seed.json'), JSON.stringify(modsData, null, 2), 'utf8');
    console.log(`Scanned ${modsData.mods.length} mod archives:`);
    for (const m of modsData.mods) {
      const c = m.extracted_counts;
      console.log(
        `  - ${m.name} v${m.version} [${m.enabled ? 'ON' : 'OFF'}] ` +
          `(items=${c.items}, fluids=${c.fluids}, recipes=${c.recipes}, techs=${c.technologies}, bldgs=${c.buildings})`
      );
    }
  } else {
    console.warn('Factorio mods directory not found — skipping mod scan.');
  }
}

main();
