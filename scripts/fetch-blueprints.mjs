// Fetches curated public Factorio blueprint books from GitHub,
// strictly validates every blueprint string by decoding zlib+base64+JSON,
// unpacks inner blueprints for instant offline browsing/copying, and saves
// data/blueprint-library-seed.json + imports into data/fka.sqlite.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { decodeBlueprintString, encodeBlueprintString } from '../server/blueprint.mjs';
import { openDatabase } from '../server/db.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'fka.sqlite');
const SEED_PATH = path.join(DATA_DIR, 'blueprint-library-seed.json');

const SOURCES = [
  {
    id: 'raynquist-balancers',
    title: "Raynquist's Belt Balancer Book",
    category: 'balancers',
    author: 'raynquist',
    description: 'Эталонная книга балансировщиков конвейеров (1×1 — 32×32, lane balancers, компактные и TU-схемы).',
    url: 'https://raw.githubusercontent.com/raynquist/balancer/master/blueprints/balancer_book.txt',
    tags: ['balancer', 'belts', '2.0', 'throughput'],
  },
  {
    id: 'deniszholob-smelting',
    title: 'Smelting Setups Book',
    category: 'smelting',
    author: 'deniszholob',
    description: 'Набор плавильных массивов (каменные, стальные, электрические печи и маячные плавильни).',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-smelting.txt',
    tags: ['smelting', 'furnace', 'iron', 'copper', 'steel'],
  },
  {
    id: 'deniszholob-science-belt',
    title: 'Belt Science Book',
    category: 'science',
    author: 'deniszholob',
    description: 'Конвейерные модули производства исследовательских пакетов.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-science-belt.txt',
    tags: ['science', 'belts', 'research'],
  },
  {
    id: 'deniszholob-belt-bus',
    title: 'Main Bus Belt Builds',
    category: 'production',
    author: 'deniszholob',
    description: 'Готовые производственные блоки для основной шины (Main Bus).',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-builds-belt-bus.txt',
    tags: ['bus', 'belts', 'circuits', 'production'],
  },
  {
    id: 'deniszholob-belt-beaconed',
    title: 'Beaconed Belt Production',
    category: 'beaconed',
    author: 'deniszholob',
    description: 'Высокопроизводительные конвейерные сборки с маяками и модулями.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-builds-belt-beaconed.txt',
    tags: ['beaconed', 'efficiency', 'late-game', 'belts'],
  },
  {
    id: 'deniszholob-bot-beaconed',
    title: 'Beaconed Bot Production',
    category: 'beaconed',
    author: 'deniszholob',
    description: 'Компактные дрон-сборки с маяками и модулями.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-builds-bot-beaconed.txt',
    tags: ['beaconed', 'bots', 'late-game'],
  },
  {
    id: 'deniszholob-oil',
    title: 'Oil Processing & Refining Book',
    category: 'oil',
    author: 'deniszholob',
    description: 'Переработка нефти, крекинг, пластик, сера, серная кислота и смазка.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-builds-oil.txt',
    tags: ['oil', 'plastic', 'sulfuric-acid', 'refinery'],
  },
  {
    id: 'deniszholob-nuclear',
    title: 'Nuclear Power Plants Book',
    category: 'power',
    author: 'deniszholob',
    description: 'Атомные электростанции (реакторы, теплообменники, турбины, обогащение Коварекса).',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-power-nuclear.txt',
    tags: ['power', 'nuclear', 'reactor', 'uranium'],
  },
  {
    id: 'deniszholob-solar',
    title: 'Solar Arrays Book',
    category: 'power',
    author: 'deniszholob',
    description: 'Оптимальные массивы солнечных панелей и аккумуляторов.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-power-solar.txt',
    tags: ['power', 'solar', 'accumulator'],
  },
  {
    id: 'deniszholob-steam',
    title: 'Steam Power Book',
    category: 'power',
    author: 'deniszholob',
    description: 'Стартовые паровые электростанции и котельные массивы.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-power-steam.txt',
    tags: ['power', 'steam', 'boiler', 'starter'],
  },
  {
    id: 'deniszholob-mining',
    title: 'Mining Outposts Book',
    category: 'mining',
    author: 'deniszholob',
    description: 'Эффективные шахтные раскладки и добыча руды/урана.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-mining.txt',
    tags: ['mining', 'ore', 'drill'],
  },
  {
    id: 'deniszholob-defense',
    title: 'Wall & Defense Book',
    category: 'defense',
    author: 'deniszholob',
    description: 'Оборонительные стены, турели, огнемёты и артиллерия.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-defense.txt',
    tags: ['defense', 'walls', 'turret'],
  },
  {
    id: 'deniszholob-military',
    title: 'Military Production Book',
    category: 'defense',
    author: 'deniszholob',
    description: 'Производство боеприпасов, гранат, турелей и военной техники.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-builds-military.txt',
    tags: ['military', 'ammo', 'defense'],
  },
  {
    id: 'deniszholob-city-block',
    title: 'City Block Grid Book',
    category: 'rails',
    author: 'deniszholob',
    description: 'Модульная сетка City Block для масштабируемых мегабаз.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-city-block.txt',
    tags: ['city-block', 'rails', 'megabase'],
  },
  {
    id: 'deniszholob-rails-rhd',
    title: '2-Lane RHD Rail Network',
    category: 'rails',
    author: 'deniszholob',
    description: 'Двухпутные правосторонние железнодорожные развязки и сегменты.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-rails-2-lane-rhd-mojod-remix.txt',
    tags: ['rails', 'trains', 'rhd', 'junctions'],
  },
  {
    id: 'deniszholob-rail-stations',
    title: 'Rail Outpost Stations',
    category: 'rails',
    author: 'deniszholob',
    description: 'Железнодорожные станции погрузки и разгрузки поездов.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-rail-outpost-stations.txt',
    tags: ['rails', 'stations', 'trains'],
  },
  {
    id: 'deniszholob-starter',
    title: 'Starter Basics Book',
    category: 'starter',
    author: 'deniszholob',
    description: 'Стартовые чертежи для быстрого развития базы.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-starter-basics.txt',
    tags: ['starter', 'early-game'],
  },
  {
    id: 'deniszholob-mall',
    title: 'Bot Mall / MEF Book',
    category: 'mall',
    author: 'deniszholob',
    description: 'Большой сборник цехов/моллов для автоматического производства предметов.',
    url: 'https://raw.githubusercontent.com/deniszholob/factorio-blueprints/master/blueprint-data/book-mef-bot-not-a-mall.txt',
    tags: ['mall', 'bots', 'automation'],
  },
  {
    id: 'aekrylov-balancers',
    title: 'Compact Balancers (1×1 — 8×8)',
    category: 'balancers',
    author: 'aekrylov',
    description: 'Компактный набор классических балансировщиков от 1×1 до 8×8.',
    url: 'https://raw.githubusercontent.com/aekrylov/factorio-balancers/master/balancers.txt',
    tags: ['balancer', 'compact', 'belts'],
  },
];

function decodeFactorioVersion(verInt) {
  if (!verInt) return 'unknown';
  try {
    const v = BigInt(verInt);
    const maj = Number((v >> 48n) & 0xffffn);
    const min = Number((v >> 32n) & 0xffffn);
    const pat = Number((v >> 16n) & 0xffffn);
    return `${maj}.${min}.${pat}`;
  } catch {
    return 'unknown';
  }
}

function summarizeBlueprintEntities(bp) {
  const ents = bp?.entities || [];
  const counts = {};
  for (const e of ents) {
    if (e?.name) counts[e.name] = (counts[e.name] || 0) + 1;
  }
  const top = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));
  return { entityCount: ents.length, topEntities: top };
}

function collectInnerBlueprints(node, parentId, category, author, sourceUrl, baseTags, out, maxItems = 25) {
  if (out.length >= maxItems) return;
  if (node?.blueprint_book?.blueprints) {
    for (const child of node.blueprint_book.blueprints) {
      if (out.length >= maxItems) break;
      collectInnerBlueprints(child, parentId, category, author, sourceUrl, baseTags, out, maxItems);
    }
    return;
  }
  if (node?.blueprint?.entities?.length) {
    const bp = node.blueprint;
    const { entityCount, topEntities } = summarizeBlueprintEntities(bp);
    const label = (bp.label || '').trim() || `Blueprint #${out.length + 1}`;
    const ver = decodeFactorioVersion(bp.version);
    const hash = crypto.createHash('sha1').update(`${parentId}:${label}:${entityCount}:${out.length}`).digest('hex').slice(0, 10);
    // Re-encode single standalone blueprint so user can copy just this one item!
    const bpStr = encodeBlueprintString({ blueprint: bp });
    out.push({
      id: `${parentId}--${hash}`,
      title: label,
      category,
      description: (bp.description || '').slice(0, 320),
      source_url: sourceUrl,
      author,
      factorio_version: ver,
      parent_book: parentId,
      is_book: 0,
      inner_count: 0,
      entity_count: entityCount,
      top_entities: topEntities,
      tags: [...new Set([...baseTags, ...topEntities.slice(0, 3).map((t) => t.name)])],
      blueprint_string: bpStr,
    });
  }
}

async function fetchOne(src) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(src.url, { signal: ctrl.signal, headers: { 'User-Agent': 'FactorioKnowledgeAssistant/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.text()).trim();
    // Some files may have comments/headers — find the first line starting with "0eN"
    const line = raw.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith('0eN')) || raw;
    if (!line.startsWith('0eN')) throw new Error('No 0eN blueprint string found');

    const decoded = decodeBlueprintString(line);
    const isBook = Boolean(decoded.blueprint_book);
    const ver = decodeFactorioVersion(decoded.blueprint_book?.version || decoded.blueprint?.version);

    const inner = [];
    if (isBook) {
      collectInnerBlueprints(decoded, src.id, src.category, src.author, src.url, src.tags, inner, 25);
    }

    const totalEntities = isBook
      ? inner.reduce((acc, x) => acc + x.entity_count, 0)
      : (decoded.blueprint?.entities?.length || 0);
    const topEntities = isBook
      ? (() => {
          const agg = {};
          for (const x of inner) for (const t of x.top_entities) agg[t.name] = (agg[t.name] || 0) + t.count;
          return Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }));
        })()
      : summarizeBlueprintEntities(decoded.blueprint).topEntities;

    const bookEntry = {
      id: src.id,
      title: src.title,
      category: src.category,
      description: src.description,
      source_url: src.url,
      author: src.author,
      factorio_version: ver,
      parent_book: null,
      is_book: isBook ? 1 : 0,
      inner_count: inner.length,
      entity_count: totalEntities,
      top_entities: topEntities,
      tags: src.tags,
      blueprint_string: line,
    };

    return { ok: true, bookEntry, inner };
  } catch (err) {
    return { ok: false, id: src.id, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export function importBlueprintsIntoDb(db, entries) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blueprint_library (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT '',
      factorio_version TEXT NOT NULL DEFAULT '',
      parent_book TEXT,
      is_book INTEGER NOT NULL DEFAULT 0,
      inner_count INTEGER NOT NULL DEFAULT 0,
      entity_count INTEGER NOT NULL DEFAULT 0,
      top_entities_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      blueprint_string TEXT NOT NULL,
      imported_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bp_cat ON blueprint_library(category);
  `);

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO blueprint_library (
      id, title, category, description, source_url, author, factorio_version,
      parent_book, is_book, inner_count, entity_count, top_entities_json, tags_json, blueprint_string, imported_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const e of entries) {
      stmt.run(
        e.id, e.title, e.category, e.description || '', e.source_url || '',
        e.author || '', e.factorio_version || '', e.parent_book || null,
        e.is_book ? 1 : 0, e.inner_count || 0, e.entity_count || 0,
        JSON.stringify(e.top_entities || []), JSON.stringify(e.tags || []),
        e.blueprint_string, now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  console.log(`Downloading & validating ${SOURCES.length} public Factorio blueprint collections...`);

  const allEntries = [];
  let booksOk = 0;
  let innerCount = 0;
  let failed = 0;

  for (const src of SOURCES) {
    const res = await fetchOne(src);
    if (res.ok) {
      booksOk++;
      innerCount += res.inner.length;
      allEntries.push(res.bookEntry, ...res.inner);
      console.log(
        `  [OK] ${src.id} (v${res.bookEntry.factorio_version}) — ` +
          `${res.bookEntry.is_book ? `book (${res.inner.length} extracted)` : 'blueprint'}, ${res.bookEntry.entity_count} entities`
      );
    } else {
      failed++;
      console.log(`  [SKIP] ${src.id}: ${res.error}`);
    }
  }

  fs.writeFileSync(
    SEED_PATH,
    JSON.stringify({ fetched_at: new Date().toISOString(), books: booksOk, inner_blueprints: innerCount, entries: allEntries }),
    'utf8'
  );

  if (fs.existsSync(DB_PATH)) {
    const db = openDatabase(DB_PATH);
    importBlueprintsIntoDb(db, allEntries);
    const totalInDb = db.prepare('SELECT COUNT(*) AS c FROM blueprint_library').get().c;
    db.close();
    console.log(`\nSaved ${allEntries.length} verified entries (${booksOk} books + ${innerCount} individual blueprints) into SQLite blueprint_library (total=${totalInDb}, failed=${failed}).`);
  } else {
    console.log(`\nSaved ${SEED_PATH} (${allEntries.length} verified entries).`);
  }
}

if (process.argv[1]?.endsWith('fetch-blueprints.mjs')) {
  main();
}
