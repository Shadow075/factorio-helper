// #6 Oil & Uranium Byproduct Balancer
// Exact linear balance solver for Factorio 2.0/2.1 Advanced Oil Processing (+ cracking),
// Coal Liquefaction, and Uranium / Kovarex Enrichment.

export function solveOilBalance(req = {}) {
  const {
    mode = 'advanced', // 'advanced' | 'coal_liquefaction'
    target_petroleum_per_sec: targetPet = 55,
    target_light_oil_per_sec: targetLight = 0,
    target_heavy_oil_per_sec: targetHeavy = 0,
    productivity_bonus: prodBonus = 0,
    refinery_speed: refSpeed = 1,
    chem_speed: chemSpeed = 1,
  } = req;

  const p = 1 + Math.max(0, Number(prodBonus));
  const rSpeed = Math.max(0.1, Number(refSpeed));
  const cSpeed = Math.max(0.1, Number(chemSpeed));

  // Per-cycle outputs (Factorio 2.0/2.1 exact recipes, 5s cycle):
  // Advanced Oil Processing: 100 crude + 50 water -> 25 heavy, 45 light, 55 pet
  // Coal Liquefaction: 10 coal + 25 heavy (catalyst) + 50 steam -> 90 heavy, 20 light, 10 pet (net heavy: 65 + 90*prod? catalyst = 25 ignored)
  // Heavy -> Light Cracking (2s): 40 heavy + 30 water -> 30 light * p
  // Light -> Pet Cracking (2s): 30 light + 30 water -> 20 pet * p

  let hOut, lOut, gOut, crudeIn = 0, coalIn = 0, steamIn = 0, waterRef = 0;
  if (mode === 'coal_liquefaction') {
    hOut = (90 - 25) * p; // net heavy after 25 catalyst return
    lOut = 20 * p;
    gOut = 10 * p;
    coalIn = 10;
    steamIn = 50;
  } else {
    hOut = 25 * p;
    lOut = 45 * p;
    gOut = 55 * p;
    crudeIn = 100;
    waterRef = 50;
  }

  // Cracking yields per 1 input fluid
  const hToL = (30 / 40) * p; // light gained per 1 heavy cracked
  const lToG = (20 / 30) * p; // pet gained per 1 light cracked

  // Exact yields per refinery cycle after cracking all excess heavy -> light -> pet
  const heavyExcessPerRef = Math.max(0, hOut);
  const lightAfterHeavyCrack = lOut + heavyExcessPerRef * hToL;
  const petMaxPerRef = gOut + lightAfterHeavyCrack * lToG;

  // Solve refineries needed cleanly:
  // If user demands specific heavy/light/pet rates, find exact minimum refineries so NO product goes negative.
  const dH = Math.max(0, Number(targetHeavy));
  const dL = Math.max(0, Number(targetLight));
  const dG = Math.max(0, Number(targetPet));

  // Try refinery rate R (cycles/sec) = max of:
  // 1) Heavy floor: dH / hOut
  // 2) Light floor (with all excess heavy cracked): (dL + dH * hToL) / (lOut + hOut * hToL)
  // 3) Gas/total floor: (dG + dL * lToG + dH * hToL * lToG) / petMaxPerRef
  const r1 = dH / hOut;
  const r2 = (dL + dH * hToL) / lightAfterHeavyCrack;
  const r3 = (dG + dL * lToG + dH * hToL * lToG) / petMaxPerRef;
  const refCyclesPerSec = Math.max(0.0001, r1, r2, r3);

  const heavyProduced = refCyclesPerSec * hOut;
  const heavyToCrack = Math.max(0, heavyProduced - dH);
  const lightFromHeavyCrack = heavyToCrack * hToL;

  const lightAvailable = refCyclesPerSec * lOut + lightFromHeavyCrack;
  const lightToCrack = Math.max(0, lightAvailable - dL);
  const petFromLightCrack = lightToCrack * lToG;

  const petFinal = refCyclesPerSec * gOut + petFromLightCrack;

  // Machine counts (Refinery cycle = 5s, Cracking cycle = 2s)
  const refineries = refCyclesPerSec / (rSpeed / 5);
  const heavyCrackingCyclesPerSec = heavyToCrack / 40;
  const heavyCrackers = heavyCrackingCyclesPerSec / (cSpeed / 2);
  const lightCrackingCyclesPerSec = lightToCrack / 30;
  const lightCrackers = lightCrackingCyclesPerSec / (cSpeed / 2);

  const waterPerSec = refCyclesPerSec * waterRef + heavyCrackingCyclesPerSec * 30 + lightCrackingCyclesPerSec * 30;

  return {
    mode,
    productivity_bonus_pct: Math.round((p - 1) * 100),
    refineries_needed: Number(refineries.toFixed(2)),
    heavy_to_light_crackers: Number(heavyCrackers.toFixed(2)),
    light_to_gas_crackers: Number(lightCrackers.toFixed(2)),
    inputs_per_sec: {
      crude_oil: Number((refCyclesPerSec * crudeIn).toFixed(2)),
      coal: Number((refCyclesPerSec * coalIn).toFixed(2)),
      steam: Number((refCyclesPerSec * steamIn).toFixed(2)),
      water: Number(waterPerSec.toFixed(2)),
    },
    outputs_per_sec: {
      heavy_oil: Number((heavyProduced - heavyToCrack).toFixed(2)),
      light_oil: Number((lightAvailable - lightToCrack).toFixed(2)),
      petroleum_gas: Number(petFinal.toFixed(2)),
    },
    cracked_per_sec: {
      heavy_to_light: Number(heavyToCrack.toFixed(2)),
      light_to_gas: Number(lightToCrack.toFixed(2)),
    },
    recommended_ratio: `≈ ${Math.ceil(refineries)} НПЗ : ${Math.ceil(heavyCrackers)} (мазут→диз.) : ${Math.ceil(lightCrackers)} (диз.→газ)`,
  };
}

export function solveUraniumBalance(req = {}) {
  const { target_u235_per_min: targetU235 = 10, use_kovarex: useKovarex = true, centrifuge_speed: cSpeed = 1 } = req;
  const u235Rate = Math.max(0.1, Number(targetU235));
  // Uranium Processing (12s): 10 uranium-ore -> 0.007 U-235 + 0.993 U-238
  // Kovarex Enrichment (60s): 40 U-235 + 5 U-238 -> 41 U-235 + 2 U-238 (net: -3 U-238 -> +1 U-235)
  const craftsPerMinPerCentrifugeUP = (60 / 12) * Math.max(0.1, cSpeed);
  const craftsPerMinPerCentrifugeKov = (60 / 60) * Math.max(0.1, cSpeed);

  if (!useKovarex) {
    const upCrafts = u235Rate / 0.007;
    return {
      mode: 'uranium-processing-only',
      target_u235_per_min: u235Rate,
      uranium_ore_per_min: Number((upCrafts * 10).toFixed(1)),
      sulfuric_acid_per_min: Number((upCrafts * 10).toFixed(1)), // 1 ore mining ≈ 1 acid
      centrifuges_processing: Number((upCrafts / craftsPerMinPerCentrifugeUP).toFixed(2)),
      centrifuges_kovarex: 0,
      excess_u238_per_min: Number((upCrafts * 0.993).toFixed(1)),
    };
  }

  // With Kovarex: 3 U-238 -> 1 U-235 net. Each UP craft makes 0.007 U-235 + 0.993 U-238.
  // Total U-235 per UP craft (after Kovarex converts U-238): 0.007 + 0.993/3 = 0.338
  const upCrafts = u235Rate / (0.007 + 0.993 / 3);
  const u238Produced = upCrafts * 0.993;
  const kovCrafts = u238Produced / 3;

  return {
    mode: 'with-kovarex',
    target_u235_per_min: u235Rate,
    uranium_ore_per_min: Number((upCrafts * 10).toFixed(1)),
    sulfuric_acid_per_min: Number((upCrafts * 10).toFixed(1)),
    centrifuges_processing: Number((upCrafts / craftsPerMinPerCentrifugeUP).toFixed(2)),
    centrifuges_kovarex: Number((kovCrafts / craftsPerMinPerCentrifugeKov).toFixed(2)),
    excess_u238_per_min: 0,
  };
}
