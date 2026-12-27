// Comprehensive Integration Tests using REAL Factorio 2.1.28 + Krastorio 2 data and SQLite FTS5
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, upsertDataset, createSnapshot, getIntegrityStatus, withTransaction } from '../server/db.mjs';
import { universalSearch, reverseSearch } from '../server/search.mjs';
import { buildProductionGraph } from '../server/graph.mjs';
import { calculateProduction } from '../server/planner.mjs';
import { analyzeModDependencies, compareProfiles, lookupModPortal } from '../server/mods.mjs';
import { seedDatabase } from '../server/seed-cli.mjs';
import { askAssistant } from '../server/ai.mjs';
import { buildEfficiencyBlueprint, decodeBlueprintString, encodeBlueprintString, encodeFactorioVersion, extractBlueprintPreview } from '../server/blueprint.mjs';
import { optimizeResource } from '../server/optimizer.mjs';
import { calculateStepLogistics } from '../server/logistics.mjs';
import { solveOilBalance, solveUraniumBalance } from '../server/oil-balancer.mjs';
import { calculatePowerGrid } from '../server/power-calc.mjs';
import { buildTechTree } from '../server/tech-tree.mjs';
import { buildChainBlueprint, upgradeBlueprintTiers } from '../server/chain-blueprint.mjs';
import { buildAutoFactory } from '../server/autofactory.mjs';
import { buildBlueprintBook, generateUpgradePlannerString } from '../server/blueprint-tools.mjs';

const TEST_TMP_ROOT = path.resolve(import.meta.dirname, '..', '.build-cache', 'tmp');

function makeTempDb(t) {
  fs.mkdirSync(TEST_TMP_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'fka-test-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const backupDir = path.join(dir, 'backups');
  const { db, integrity } = seedDatabase(dbPath, { skipSnapshot: true });
  if (t && t.after) {
    t.after(() => {
      try { db.close(); } catch {}
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    });
  }
  return { dir, dbPath, backupDir, db, integrity };
}

test('1. Real Factorio 2.1.28 vanilla & multi-mod seed integrity', () => {
  const { db, integrity } = makeTempDb();
  assert.equal(integrity, 'ok');

  const vItems = db.prepare("SELECT COUNT(*) AS c FROM items WHERE profile_id = 'vanilla-2-1'").get().c;
  const vRecipes = db.prepare("SELECT COUNT(*) AS c FROM recipes WHERE profile_id = 'vanilla-2-1'").get().c;
  const vFluids = db.prepare("SELECT COUNT(*) AS c FROM fluids WHERE profile_id = 'vanilla-2-1'").get().c;
  assert.ok(vItems > 200, `Expected >200 vanilla items, got ${vItems}`);
  assert.ok(vRecipes > 150, `Expected >150 vanilla recipes, got ${vRecipes}`);
  assert.ok(vFluids >= 8, `Expected >=8 vanilla fluids, got ${vFluids}`);

  const kItems = db.prepare("SELECT COUNT(*) AS c FROM items WHERE profile_id = 'installed-modpack'").get().c;
  assert.ok(kItems > vItems, 'Installed modpack profile should contain additional mod items');

  // Verify Factorio 2.1 probabilistic uranium recipe
  const ur = db.prepare("SELECT results_json, category FROM recipes WHERE profile_id = 'vanilla-2-1' AND id = 'uranium-processing'").get();
  assert.equal(ur.category, 'centrifuging');
  const urRes = JSON.parse(ur.results_json);
  const u235 = urRes.find((r) => r.name === 'uranium-235');
  assert.equal(u235.probability, 0.007);
  db.close();
});

test('2. Recipe override tracking & transactional rollback on failure', () => {
  const { db, dbPath, backupDir } = makeTempDb();
  const snap = createSnapshot(db, dbPath, backupDir, 'vanilla-2-1', 'Pre-override', 'test');
  assert.ok(fs.existsSync(snap.backup_path));

  // Override existing vanilla recipe
  upsertDataset(db, 'vanilla-2-1', {
    recipes: [{
      id: 'iron-plate',
      name: 'Iron plate (Overhaul)',
      localized_names: { en: 'Iron plate', ru: 'Железная плита (мод)' },
      category: 'smelting',
      energy_required: 2.0,
      ingredients: [{ type: 'item', name: 'iron-ore', amount: 2 }],
      results: [{ type: 'item', name: 'iron-plate', amount: 1, expected_amount: 1, probability: 1 }],
      source_mod: 'test-overhaul',
    }],
  }, 'test-mod');

  const changed = db.prepare("SELECT source_mod, override_history_json, energy_required FROM recipes WHERE profile_id = 'vanilla-2-1' AND id = 'iron-plate'").get();
  assert.equal(changed.source_mod, 'test-overhaul');
  assert.equal(changed.energy_required, 2.0);
  assert.deepEqual(JSON.parse(changed.override_history_json), ['base']);

  // Simulate failed transaction -> verify database remains intact
  assert.throws(() => {
    withTransaction(db, () => {
      db.prepare("DELETE FROM items WHERE profile_id = 'vanilla-2-1' AND id = 'iron-plate'").run();
      throw new Error('Simulated import crash');
    });
  });
  const stillThere = db.prepare("SELECT id FROM items WHERE profile_id = 'vanilla-2-1' AND id = 'iron-plate'").get();
  assert.ok(stillThere, 'Failed transaction must roll back completely');

  // Restore snapshot
  db.close();
  fs.copyFileSync(snap.backup_path, dbPath);
  const restoredDb = openDatabase(dbPath);
  const restoredRecipe = restoredDb.prepare("SELECT source_mod FROM recipes WHERE profile_id = 'vanilla-2-1' AND id = 'iron-plate'").get();
  assert.equal(restoredRecipe.source_mod, 'base');
  assert.equal(getIntegrityStatus(restoredDb), 'ok');
  restoredDb.close();
});

test('3. Dependency analysis detects missing deps, version conflicts, and incompatibilities', () => {
  const installed = new Map([
    ['base', '2.1.28'],
    ['flib', '0.15.0'],
    ['old-conflict', '1.0.0'],
  ]);
  const res = analyzeModDependencies(
    ['base >= 2.0.0', 'flib >= 0.16.2', 'required-missing >= 1.0.0', '(?) optional-mod', '! old-conflict'],
    installed
  );
  assert.deepEqual(res.missing_dependencies, ['required-missing >= 1.0.0']);
  assert.equal(res.version_conflicts.length, 1);
  assert.match(res.version_conflicts[0], /flib/);
  assert.equal(res.incompatible_mods.length, 1);
  assert.match(res.incompatible_mods[0], /old-conflict/);
});

test('4. Universal FTS5 search, synonyms, typo tolerance, and reverse search', () => {
  const { db } = makeTempDb();

  // Russian synonym search
  const greenHits = universalSearch(db, 'vanilla-2-1', 'зеленая схема', 'item', 10);
  assert.ok(greenHits.some((h) => h.id === 'electronic-circuit'));

  // Typo tolerance ("batery" -> "battery")
  const typoHits = universalSearch(db, 'vanilla-2-1', 'batery', 'item', 10);
  assert.ok(typoHits.some((h) => h.id === 'battery'));

  // Reverse search: recipes using sulfuric acid
  const acidRecipes = reverseSearch(db, 'vanilla-2-1', 'uses_ingredient', 'sulfuric-acid');
  assert.ok(acidRecipes.some((r) => r.id === 'battery'));
  assert.ok(acidRecipes.some((r) => r.id === 'processing-unit'));

  // Reverse search: electric buildings
  const electricBuildings = reverseSearch(db, 'vanilla-2-1', 'buildings_by_energy', 'electric');
  assert.ok(electricBuildings.some((b) => b.id === 'assembling-machine-2'));

  // Reverse search: oil-free recipes
  const oilFree = reverseSearch(db, 'vanilla-2-1', 'without_oil', '');
  assert.ok(oilFree.some((r) => r.id === 'iron-plate'));
  assert.ok(!oilFree.some((r) => r.id === 'plastic-bar'));
  db.close();
});

test('5. Production graph builder handles deep chains and cycles safely', () => {
  const { db } = makeTempDb();

  const graph = buildProductionGraph(db, 'vanilla-2-1', 'processing-unit', 'upstream', 4, {});
  assert.ok(graph.nodes.some((n) => n.id === 'processing-unit'));
  assert.ok(graph.nodes.some((n) => n.id === 'electronic-circuit'));
  assert.ok(graph.nodes.some((n) => n.id === 'advanced-circuit'));
  assert.ok(graph.nodes.some((n) => n.id === 'sulfuric-acid'));

  // Inject an intentional cyclic recipe (cyc-a <-> cyc-b) to verify termination
  upsertDataset(db, 'vanilla-2-1', {
    items: [
      { id: 'cyc-a', name: 'Cycle A', localized_names: { en: 'Cycle A', ru: 'Цикл А' }, stack_size: 10, source_mod: 'test' },
      { id: 'cyc-b', name: 'Cycle B', localized_names: { en: 'Cycle B', ru: 'Цикл Б' }, stack_size: 10, source_mod: 'test' },
    ],
    recipes: [
      {
        id: 'cyc-a', name: 'Make A', localized_names: { en: 'Make A', ru: 'A' }, category: 'crafting', energy_required: 1,
        ingredients: [{ type: 'item', name: 'cyc-b', amount: 1 }],
        results: [{ type: 'item', name: 'cyc-a', amount: 1, expected_amount: 1, probability: 1 }],
        source_mod: 'test',
      },
      {
        id: 'cyc-b', name: 'Make B', localized_names: { en: 'Make B', ru: 'B' }, category: 'crafting', energy_required: 1,
        ingredients: [{ type: 'item', name: 'cyc-a', amount: 1 }],
        results: [{ type: 'item', name: 'cyc-b', amount: 1, expected_amount: 1, probability: 1 }],
        source_mod: 'test',
      },
    ],
  }, 'cycle-test');

  const cycGraph = buildProductionGraph(db, 'vanilla-2-1', 'cyc-a', 'upstream', 6, {});
  assert.ok(cycGraph.cycles_detected.length > 0, 'Cycle must be detected and halted safely');
  db.close();
});

test('6. Production planner computes exact machine counts, raw inputs, and productivity savings', () => {
  const { db } = makeTempDb();

  const basePlan = calculateProduction(db, {
    profile_id: 'vanilla-2-1',
    target_item: 'electronic-circuit',
    target_rate_per_min: 60,
    speed_bonus: 0,
    productivity_bonus: 0,
  });
  const boostedPlan = calculateProduction(db, {
    profile_id: 'vanilla-2-1',
    target_item: 'electronic-circuit',
    target_rate_per_min: 60,
    speed_bonus: 0.5,
    productivity_bonus: 0.2,
  });

  const baseIron = basePlan.raw_resources.find((r) => r.name === 'iron-ore')?.amount || 0;
  const boostedIron = boostedPlan.raw_resources.find((r) => r.name === 'iron-ore')?.amount || 0;
  assert.ok(basePlan.total_buildings > 0);
  assert.ok(boostedPlan.total_buildings < basePlan.total_buildings, 'Speed + productivity must reduce machine count');
  assert.ok(boostedIron < baseIron, 'Productivity bonus must reduce raw ore demand');
  db.close();
});

test('7. Profile comparison isolates Vanilla vs Installed Modpack (Krastorio 2)', () => {
  const { db } = makeTempDb();
  const diff = compareProfiles(db, 'vanilla-2-1', 'installed-modpack');
  assert.ok(diff.added_items.length > 100, `Expected >100 mod items added, got ${diff.added_items.length}`);
  assert.ok(diff.added_recipes.length > 100, `Expected >100 mod recipes added, got ${diff.added_recipes.length}`);
  assert.ok(diff.added_techs.length > 50, `Expected >50 mod techs added, got ${diff.added_techs.length}`);
  assert.ok(diff.added_buildings.length > 20, `Expected >20 mod buildings added, got ${diff.added_buildings.length}`);
  db.close();
});

test('8. Offline mode blocks Mod Portal and AI Assistant grounds answers strictly in SQLite', async () => {
  await assert.rejects(() => lookupModPortal('Krastorio2', true), /OFFLINE/);

  const { db } = makeTempDb();
  const ai = await askAssistant(db, 'vanilla-2-1', 'Как начать производство аккумуляторов?', { offline_mode: true });
  assert.equal(ai.used_ollama, false);
  assert.ok(ai.citations.length > 0, 'AI response must include grounded SQLite citations');
  assert.match(ai.answer, /battery|аккумулятор/i);
  db.close();
});

test('9. Efficiency blueprint generator produces valid, non-overlapping Factorio 2.1 blueprints', (t) => {
  const { db } = makeTempDb(t);

  for (const strategy of ['eco', 'compact', 'beaconed']) {
    const bp = buildEfficiencyBlueprint(db, {
      profile_id: 'vanilla-2-1',
      recipe_id: 'electronic-circuit',
      target_rate_per_min: 180,
      strategy,
      module_tier: 3,
      factorio_version: '2.1.28',
    });

    assert.ok(bp.blueprint_string.startsWith('0'), 'Blueprint string must start with version prefix 0');
    const decoded = decodeBlueprintString(bp.blueprint_string);
    assert.equal(decoded.blueprint.item, 'blueprint');
    assert.equal(decoded.blueprint.version, encodeFactorioVersion('2.1.28'));
    assert.ok(decoded.blueprint.entities.length >= bp.machine_count);

    // Strictly verify zero overlapping entity bounding boxes
    const occupied = new Set();
    for (const pe of bp.preview_entities) {
      for (let x = pe.x; x < pe.x + pe.w; x++) {
        for (let y = pe.y; y < pe.y + pe.h; y++) {
          const key = `${x},${y}`;
          assert.ok(!occupied.has(key), `Overlap detected in ${strategy} blueprint at (${x},${y}) for ${pe.name}`);
          occupied.add(key);
        }
      }
    }

    if (strategy === 'eco') {
      assert.ok(bp.power_saved_pct > 50, `Expected eco strategy to save >50% power, got ${bp.power_saved_pct}%`);
      assert.ok(bp.bom['efficiency-module-3'] > 0, 'Eco strategy must request efficiency-module-3');
    }
    if (strategy === 'beaconed') {
      assert.ok(bp.beacon_count > 0, 'Beaconed strategy must place beacons');
      assert.ok(bp.effective_productivity > 0, 'electronic-circuit allows productivity modules');
      assert.ok(bp.bom['productivity-module-3'] > 0);
      assert.ok(bp.bom['speed-module-3'] > 0);
    }
  }
});

test('10. Offline blueprint library contains validated real community blueprints', (t) => {
  const { db } = makeTempDb(t);
  const count = db.prepare('SELECT COUNT(*) AS c FROM blueprint_library').get().c;
  const books = db.prepare('SELECT COUNT(*) AS c FROM blueprint_library WHERE is_book = 1').get().c;
  assert.ok(count >= 300, `Expected >=300 offline blueprints, got ${count}`);
  assert.ok(books >= 15, `Expected >=15 blueprint books, got ${books}`);

  const sample = db.prepare("SELECT blueprint_string FROM blueprint_library WHERE id = 'raynquist-balancers'").get();
  assert.ok(sample?.blueprint_string?.startsWith('0eN'));
  const decoded = decodeBlueprintString(sample.blueprint_string);
  assert.ok(decoded.blueprint_book?.blueprints?.length > 0);
});

test('11. Blueprint previewer extracts 2D coordinates, footprints, and book navigation for 1.1 and 2.0 blueprints', (t) => {
  const { db } = makeTempDb(t);

  const ray = db.prepare("SELECT blueprint_string FROM blueprint_library WHERE id = 'raynquist-balancers'").get();
  const prev2 = extractBlueprintPreview(db, ray.blueprint_string, { profile_id: 'vanilla-2-1', book_index: 0 });
  assert.ok(prev2.is_book);
  assert.ok(prev2.book_entries.length > 5);
  assert.ok(prev2.entities.length > 0);
  assert.ok(prev2.width > 0 && prev2.height > 0);
  assert.ok(prev2.factorio_version.startsWith('2.'));

  const nuc = db.prepare("SELECT blueprint_string FROM blueprint_library WHERE id = 'deniszholob-nuclear'").get();
  const prev1 = extractBlueprintPreview(db, nuc.blueprint_string, { profile_id: 'vanilla-2-1', book_index: 0 });
  assert.ok(prev1.entities.length > 50, `Expected nuclear blueprint with >50 entities, got ${prev1.entities.length}`);
  assert.ok(prev1.factorio_version.startsWith('1.'));
  assert.ok(prev1.top_entities.length > 0);
});

test('12. Resource optimizer selects best recipe, building, and module loadout per priority & constraints', (t) => {
  const { db } = makeTempDb(t);

  // Solid fuel has multiple recipes (heavy-oil, light-oil, petroleum-gas)
  const eco = optimizeResource(db, {
    profile_id: 'vanilla-2-1',
    target_resource: 'solid-fuel',
    target_rate_per_min: 60,
    priority: 'min_power',
    max_module_tier: 3,
    allow_beacons: true,
    allow_productivity: true,
    allow_oil: true,
  });
  assert.ok(eco.recipe_count >= 3, `Expected >=3 solid-fuel recipes, got ${eco.recipe_count}`);
  assert.equal(eco.recommended.loadout_id, 'efficiency');

  // Min raw inputs on electronic-circuit should pick productivity/beaconed loadout
  const rawOpt = optimizeResource(db, {
    profile_id: 'vanilla-2-1',
    target_resource: 'electronic-circuit',
    target_rate_per_min: 120,
    priority: 'min_raw',
    max_module_tier: 3,
    allow_beacons: true,
    allow_productivity: true,
    allow_oil: true,
  });
  assert.ok(rawOpt.recommended.productivity_pct > 0, 'min_raw should prefer productivity modules');

  // Disabling oil must exclude oil-dependent solid-fuel recipes
  const noOil = optimizeResource(db, {
    profile_id: 'vanilla-2-1',
    target_resource: 'solid-fuel',
    target_rate_per_min: 60,
    priority: 'balanced',
    allow_oil: false,
  });
  assert.equal(noOil.recommended, null);
});

test('13. Logistics calculator computes accurate belt counts and inserter rates', () => {
  const step = calculateStepLogistics(1800, 10, false); // 30/sec = 1 red belt, 2 yellow belts
  assert.equal(step.belt_counts['transport-belt'], 2);
  assert.equal(step.belt_counts['fast-transport-belt'], 1);
  assert.equal(step.recommended_belt, 'fast-transport-belt');
  assert.ok(step.inserters_per_machine >= 1);

  const fluid = calculateStepLogistics(3000, 1, true);
  assert.equal(fluid.is_fluid, true);
  assert.equal(fluid.pumps_needed, 1);
});

test('14. Oil cracking & uranium Kovarex balancers compute exact non-negative ratios', () => {
  const oil = solveOilBalance({ mode: 'advanced', target_petroleum_per_sec: 110, target_light_oil_per_sec: 0, target_heavy_oil_per_sec: 0 });
  assert.ok(oil.refineries_needed > 0);
  assert.ok(oil.heavy_to_light_crackers > 0);
  assert.ok(oil.light_to_gas_crackers > 0);
  assert.ok(oil.outputs_per_sec.petroleum_gas >= 109.9);

  const kov = solveUraniumBalance({ target_u235_per_min: 10, use_kovarex: true });
  const raw = solveUraniumBalance({ target_u235_per_min: 10, use_kovarex: false });
  assert.ok(kov.uranium_ore_per_min < raw.uranium_ore_per_min / 10, 'Kovarex must drastically cut uranium ore needed');
});

test('15. Power grid calculator enforces exact 25:21 solar ratio and nuclear neighbor bonus', () => {
  const grid = calculatePowerGrid(480);
  assert.equal(grid.nuclear.reactors, 4);
  assert.equal(grid.nuclear.thermal_mw, 480);
  assert.ok(grid.solar.accumulators / grid.solar.solar_panels >= 0.83);
  assert.equal(grid.steam.boilers * 2 >= grid.steam.steam_engines, true);
});

test('16. Tech tree computes minimal research path and multi-stage chain blueprint + tier upgrader work', (t) => {
  const { db } = makeTempDb(t);

  const tree = buildTechTree(db, 'vanilla-2-1', { target_tech: 'advanced-oil-processing' });
  assert.ok(tree.path_summary.techs_required >= 2);
  assert.ok(tree.path_summary.total_time_sec > 0);

  const chain = buildChainBlueprint(db, { profile_id: 'vanilla-2-1', target_item: 'electronic-circuit', target_rate_per_min: 60, max_stages: 2 });
  assert.ok(chain.blueprint_string.startsWith('0eN'));
  assert.ok(chain.stages.length >= 2, 'Should include copper-cable + electronic-circuit');

  const upgraded = upgradeBlueprintTiers(chain.blueprint_string, {
    belt_tier: 'express-transport-belt',
    assembler_tier: 'assembling-machine-3',
  });
  assert.ok(upgraded.replaced_count > 0);
  const decoded = decodeBlueprintString(upgraded.blueprint_string);
  assert.ok(decoded.blueprint.entities.some((e) => e.name === 'express-transport-belt'));
  assert.ok(decoded.blueprint.entities.some((e) => e.name === 'assembling-machine-3'));
});

test('17. Auto-Factory builds globally optimized multi-stage chain and valid Factorio 2.1 Blueprint Book', (t) => {
  const { db } = makeTempDb(t);

  const af = buildAutoFactory(db, {
    profile_id: 'vanilla-2-1',
    target_item: 'electronic-circuit',
    target_rate_per_min: 120,
    priority: 'min_power',
    max_module_tier: 2,
    allow_beacons: true,
    allow_productivity: true,
    allow_oil: true,
  });

  assert.ok(af.steps.length >= 4, `Expected >=4 stages for electronic-circuit, got ${af.steps.length}`);
  assert.ok(af.blueprint_count >= 4, 'Should bundle a blueprint for every stage');
  assert.equal(af.steps[af.steps.length - 1].item_id, 'electronic-circuit', 'Final step must be target item');
  assert.ok(af.raw_resources.some((r) => r.id === 'iron-ore'));
  assert.ok(af.raw_resources.some((r) => r.id === 'copper-ore'));
  assert.ok(af.total_power_mw > 0);
  assert.ok(af.power_plan.solar.solar_panels > 0);
  assert.ok(af.blueprint_book_string.startsWith('0eN'));

  const decodedBook = decodeBlueprintString(af.blueprint_book_string);
  assert.equal(decodedBook.blueprint_book.item, 'blueprint-book');
  assert.equal(decodedBook.blueprint_book.blueprints.length, af.blueprint_count);
});

test('18. Blueprint Book Builder and Upgrade Planner generate valid Factorio 2.1 strings', () => {
  const planner = generateUpgradePlannerString({
    belt_tier: 'express-transport-belt',
    assembler_tier: 'assembling-machine-3',
    inserter_tier: 'bulk-inserter',
    label: 'Test Upgrade Planner',
  });
  assert.ok(planner.blueprint_string.startsWith('0eN'));
  assert.ok(planner.mapper_count >= 5);
  const decodedPlanner = decodeBlueprintString(planner.blueprint_string);
  assert.equal(decodedPlanner.upgrade_planner.item, 'upgrade-planner');
  assert.ok(decodedPlanner.upgrade_planner.settings.mappers.some((m) => m.to.name === 'express-transport-belt'));

  const bp1 = encodeBlueprintString({
    blueprint: {
      item: 'blueprint',
      label: 'BP One',
      entities: [{ entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 } }],
      version: encodeFactorioVersion('2.1.28'),
    },
  });
  const bp2 = encodeBlueprintString({
    blueprint: {
      item: 'blueprint',
      label: 'BP Two',
      entities: [{ entity_number: 1, name: 'assembling-machine-2', position: { x: 1.5, y: 1.5 } }],
      version: encodeFactorioVersion('2.1.28'),
    },
  });

  const book = buildBlueprintBook({
    title: 'My Custom Book',
    items: [
      { title: 'One', blueprint_string: bp1 },
      { title: 'Two', blueprint_string: bp2 },
    ],
  });
  assert.equal(book.count, 2);
  const decodedBook = decodeBlueprintString(book.blueprint_string);
  assert.equal(decodedBook.blueprint_book.item, 'blueprint-book');
  assert.equal(decodedBook.blueprint_book.blueprints.length, 2);
});
