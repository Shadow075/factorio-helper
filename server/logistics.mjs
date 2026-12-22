// #1 Throughput & Logistics Calculator
// Converts items/min & fluids/min into exact Factorio 2.0/2.1 belt counts, inserter requirements, and pipe/pump needs.

export const BELTS = [
  { id: 'transport-belt', label_ru: 'Жёлтая лента', rate_per_sec: 15, rate_per_min: 900, color: '#facc15' },
  { id: 'fast-transport-belt', label_ru: 'Красная лента', rate_per_sec: 30, rate_per_min: 1800, color: '#f87171' },
  { id: 'express-transport-belt', label_ru: 'Синяя лента', rate_per_sec: 45, rate_per_min: 2700, color: '#38bdf8' },
  { id: 'turbo-transport-belt', label_ru: 'Зелёная лента (2.0+)', rate_per_sec: 60, rate_per_min: 3600, color: '#34d399' },
];

export const INSERTERS = [
  { id: 'burner-inserter', label_ru: 'Твердотопливный', rate_per_sec: 0.6 },
  { id: 'inserter', label_ru: 'Обычный манипулятор', rate_per_sec: 0.86 },
  { id: 'fast-inserter', label_ru: 'Быстрый манипулятор', rate_per_sec: 2.5 },
  { id: 'bulk-inserter', label_ru: 'Пакетный (Bulk)', rate_per_sec: 13.85 }, // max stack bonus 12
];

// Factorio 2.0/2.1 fluid pipes are instant within extent (1200/s pump throughput baseline)
export const PUMP_RATE_PER_SEC = 1200;

export function calculateStepLogistics(ratePerMin, machinesNeeded = 1, isFluid = false) {
  const ratePerSec = ratePerMin / 60;
  if (isFluid) {
    return {
      is_fluid: true,
      rate_per_sec: Number(ratePerSec.toFixed(2)),
      pumps_needed: Math.max(1, Math.ceil(ratePerSec / PUMP_RATE_PER_SEC)),
      recommended_belt: null,
      belt_counts: {},
      inserters_per_machine: 0,
      recommended_inserter: 'pipe',
      bottleneck_warning: ratePerSec > PUMP_RATE_PER_SEC ? `Требуется >${PUMP_RATE_PER_SEC}/с жидкости — ставьте несколько насосов параллельно` : null,
    };
  }

  const beltCounts = {};
  for (const b of BELTS) {
    beltCounts[b.id] = Number((ratePerMin / b.rate_per_min).toFixed(2));
  }
  const recommendedBelt = BELTS.find((b) => ratePerMin <= b.rate_per_min) || BELTS[BELTS.length - 1];

  const perMachinePerSec = machinesNeeded > 0 ? ratePerSec / Math.max(1, machinesNeeded) : ratePerSec;
  const recInserter = INSERTERS.find((ins) => ins.rate_per_sec >= perMachinePerSec) || INSERTERS[INSERTERS.length - 1];
  const insertersPerMachine = Math.max(1, Math.ceil(perMachinePerSec / recInserter.rate_per_sec));

  const bottleneckWarning =
    ratePerMin > 2700
      ? `Высокий поток (${ratePerMin}/м) — нужно ${beltCounts['express-transport-belt']} синих лент`
      : null;

  return {
    is_fluid: false,
    rate_per_sec: Number(ratePerSec.toFixed(2)),
    recommended_belt: recommendedBelt.id,
    recommended_belt_label: recommendedBelt.label_ru,
    recommended_belt_count: beltCounts[recommendedBelt.id],
    belt_counts: beltCounts,
    recommended_inserter: recInserter.id,
    recommended_inserter_label: recInserter.label_ru,
    inserters_per_machine: insertersPerMachine,
    bottleneck_warning: bottleneckWarning,
  };
}

export function enrichPlanWithLogistics(plan) {
  if (!plan || !Array.isArray(plan.steps)) return plan;
  const enrichedSteps = plan.steps.map((s) => ({
    ...s,
    logistics: calculateStepLogistics(s.rate_per_min, s.buildings_needed, false),
  }));
  const enrichedRaw = (plan.raw_resources || []).map((r) => ({
    ...r,
    logistics: calculateStepLogistics(r.amount, 1, r.type === 'fluid'),
  }));
  return { ...plan, steps: enrichedSteps, raw_resources: enrichedRaw };
}
