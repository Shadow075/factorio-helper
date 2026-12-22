// Safely extracts ONLY referenced PNG icon files from installed Factorio mod ZIPs
// (Krastorio2Assets, FluidMustFlow, RateCalculator, etc.) into public/factorio-icons/<mod>/
// Zero Lua execution, strict Zip Slip protection, max 2 MB per PNG.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { openDatabase } from '../server/db.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const ICONS_OUT = path.join(ROOT, 'public', 'factorio-icons');
const MODS_SEED_PATH = path.join(DATA_DIR, 'installed-mods-seed.json');
const DB_PATH = path.join(DATA_DIR, 'fka.sqlite');
const MAX_PNG_BYTES = 2 * 1024 * 1024;

function readZipIndex(zipPath) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const tailLen = Math.min(stat.size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, stat.size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) return new Map();
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOffset);

    const map = new Map();
    let p = 0;
    while (p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50) {
      const method = cd.readUInt16LE(p + 10);
      const compSize = cd.readUInt32LE(p + 20);
      const uncompSize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const lfhOffset = cd.readUInt32LE(p + 42);
      const rawName = cd.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
      if (!rawName.includes('..') && !rawName.startsWith('/') && !/^[a-zA-Z]:/.test(rawName) && rawName.toLowerCase().endsWith('.png')) {
        // Strip top-level folder "ModName_1.2.3/"
        const slash = rawName.indexOf('/');
        const rel = slash >= 0 ? rawName.slice(slash + 1) : rawName;
        map.set(rel.toLowerCase(), { rawName, rel, method, compSize, uncompSize, lfhOffset });
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return map;
  } finally {
    fs.closeSync(fd);
  }
}

function readZipFile(zipPath, entry) {
  if (entry.uncompSize > MAX_PNG_BYTES) return null;
  const fd = fs.openSync(zipPath, 'r');
  try {
    const lfh = Buffer.alloc(30);
    fs.readSync(fd, lfh, 0, 30, entry.lfhOffset);
    if (lfh.readUInt32LE(0) !== 0x04034b50) return null;
    const nameLen = lfh.readUInt16LE(26);
    const extraLen = lfh.readUInt16LE(28);
    const offset = entry.lfhOffset + 30 + nameLen + extraLen;
    const comp = Buffer.alloc(entry.compSize);
    fs.readSync(fd, comp, 0, entry.compSize, offset);
    if (entry.method === 0) return comp;
    if (entry.method === 8) return zlib.inflateRawSync(comp, { maxOutputLength: MAX_PNG_BYTES });
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function main() {
  if (!fs.existsSync(MODS_SEED_PATH)) {
    console.error('Missing installed-mods-seed.json');
    process.exit(1);
  }
  const modsSeed = JSON.parse(fs.readFileSync(MODS_SEED_PATH, 'utf8'));
  const zipByModName = new Map();
  for (const m of modsSeed.mods || []) {
    if (m.archive_path && fs.existsSync(m.archive_path)) {
      zipByModName.set(m.name, m.archive_path);
    }
  }

  const zipIndexes = new Map();
  const getIndex = (modName) => {
    if (!zipIndexes.has(modName)) {
      const zp = zipByModName.get(modName);
      zipIndexes.set(modName, zp ? readZipIndex(zp) : new Map());
    }
    return zipIndexes.get(modName);
  };

  let extracted = 0;
  let updated = 0;
  const resolvedCache = new Map();

  const extractRef = (iconStr) => {
    if (!iconStr || typeof iconStr !== 'string') return iconStr;
    if (iconStr.startsWith('/factorio-icons/')) return iconStr;
    if (resolvedCache.has(iconStr)) return resolvedCache.get(iconStr);

    const m = iconStr.match(/^__([^_][^/]*?)__\/(.+)$/);
    if (!m) return iconStr;
    const [, modName, rel] = m;
    if (modName === 'base') {
      const candidate = `/factorio-icons/base/${rel}`;
      const localPath = path.join(ICONS_OUT, 'base', rel);
      const out = fs.existsSync(localPath) ? candidate : null;
      resolvedCache.set(iconStr, out);
      return out;
    }

    const zipPath = zipByModName.get(modName);
    if (!zipPath) {
      resolvedCache.set(iconStr, null);
      return null;
    }
    const idx = getIndex(modName);
    const entry = idx.get(rel.toLowerCase());
    if (!entry) {
      resolvedCache.set(iconStr, null);
      return null;
    }

    const safeRel = entry.rel.replace(/\.\./g, '');
    const dest = path.join(ICONS_OUT, modName, safeRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (!fs.existsSync(dest)) {
      const buf = readZipFile(zipPath, entry);
      if (!buf) {
        resolvedCache.set(iconStr, null);
        return null;
      }
      fs.writeFileSync(dest, buf);
      extracted++;
    }
    const url = `/factorio-icons/${modName}/${safeRel}`;
    resolvedCache.set(iconStr, url);
    return url;
  };

  // Walk all mod entities & resolve icons
  for (const mod of modsSeed.mods || []) {
    if (!mod.entities) continue;
    for (const bucket of ['items', 'fluids', 'recipes', 'technologies', 'buildings']) {
      for (const ent of mod.entities[bucket] || []) {
        if (ent.icon && ent.icon.startsWith('__')) {
          const next = extractRef(ent.icon);
          if (next) {
            ent.icon = next;
            updated++;
          }
        }
      }
    }
    // Backfill recipe & building icons from matching item/fluid icons within the same mod
    const iconById = new Map();
    for (const it of mod.entities.items || []) if (it.icon?.startsWith('/')) iconById.set(it.id, it.icon);
    for (const fl of mod.entities.fluids || []) if (fl.icon?.startsWith('/')) iconById.set(fl.id, fl.icon);
    for (const r of mod.entities.recipes || []) {
      if (!r.icon?.startsWith('/')) {
        const hit = iconById.get(r.main_product) || iconById.get(r.id) || (r.results?.[0] && iconById.get(r.results[0].name));
        if (hit) { r.icon = hit; updated++; }
      }
    }
    for (const b of mod.entities.buildings || []) {
      if (!b.icon?.startsWith('/') && iconById.get(b.id)) {
        b.icon = iconById.get(b.id);
        updated++;
      }
    }
  }

  fs.writeFileSync(MODS_SEED_PATH, JSON.stringify(modsSeed, null, 2), 'utf8');

  // Update SQLite directly for immediate effect without losing user saved data
  if (fs.existsSync(DB_PATH)) {
    const db = openDatabase(DB_PATH);
    const updMap = {
      items: db.prepare("UPDATE items SET icon = ? WHERE profile_id = 'installed-modpack' AND id = ?"),
      fluids: db.prepare("UPDATE fluids SET icon = ? WHERE profile_id = 'installed-modpack' AND id = ?"),
      recipes: db.prepare("UPDATE recipes SET icon = ? WHERE profile_id = 'installed-modpack' AND id = ?"),
      technologies: db.prepare("UPDATE technologies SET icon = ? WHERE profile_id = 'installed-modpack' AND id = ?"),
      buildings: db.prepare("UPDATE buildings SET icon = ? WHERE profile_id = 'installed-modpack' AND id = ?"),
    };
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const mod of modsSeed.mods || []) {
        if (!mod.entities) continue;
        for (const bucket of Object.keys(updMap)) {
          for (const ent of mod.entities[bucket] || []) {
            if (ent.icon?.startsWith('/factorio-icons/')) {
              updMap[bucket].run(ent.icon, ent.id);
            }
          }
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    db.close();
  }

  console.log(`Mod icons extracted: ${extracted} new PNG files, ${updated} entity icon paths updated.`);
}

main();
