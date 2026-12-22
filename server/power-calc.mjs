// #7 Power Grid Calculator
// Computes exact Steam, Solar (25:21 ratio), and Nuclear power setups for any target MW load.

export function calculatePowerGrid(targetMw = 100) {
  const mw = Math.max(0.1, Number(targetMw));
  const kw = mw * 1000;

  // 1. Steam Power: 1 Boiler (1.8 MW) feeds 2 Steam Engines (900 kW each = 1.8 MW)
  const engines = Math.ceil(mw / 0.9);
  const boilers = Math.ceil(engines / 2);
  const steamWaterPerSec = boilers * 6; // 6 water/s per boiler -> 60 steam/s (165°C)
  const steamOffshorePumps = Math.ceil(steamWaterPerSec / 1200);
  const coalPerSec = Number(((boilers * 1.8) / 4).toFixed(2)); // Coal = 4 MJ fuel value

  // 2. Solar + Accumulators (Nauvis exact ideal ratio: 25 panels : 21 accumulators)
  // Average continuous output per solar panel on Nauvis = 42 kW (60 kW peak * 0.7 day factor)
  const solarPanels = Math.ceil(kw / 42);
  const accumulators = Math.ceil(solarPanels * 0.84);
  const solarPeakMw = Number(((solarPanels * 60) / 1000).toFixed(2));
  const accumulatorStorageMj = Math.round(accumulators * 5); // 5 MJ per accumulator

  // 3. Nuclear Power (exact Factorio adjacency neighbor bonus)
  // Each reactor base = 40 MW thermal; +40 MW per adjacent reactor.
  // Best standard 2×N layouts:
  //   1 reactor  -> 40 MW
  //   2 reactors -> 160 MW (2 * 80)
  //   4 reactors -> 480 MW (4 * 120)
  //   6 reactors -> 800 MW (4*120 + 2*160)
  //   2*N (N>=2) -> (4 * 120 + (2N - 4) * 160) MW = 160*2N - 160 MW
  let reactors = 1;
  let thermalMw = 40;
  if (mw > 40) {
    reactors = 2;
    thermalMw = 160;
    while (thermalMw < mw && reactors < 100) {
      reactors += 2;
      thermalMw = reactors === 4 ? 480 : 160 * reactors - 160;
    }
  }
  const heatExchangers = Math.ceil(thermalMw / 10); // 10 MW each
  const steamTurbines = Math.ceil(thermalMw / 5.82); // 5.82 MW each
  const nuclearWaterPerSec = Number((heatExchangers * 10.3).toFixed(1));
  const nuclearPumps = Math.ceil(nuclearWaterPerSec / 1200);
  const uraniumFuelCellsPerMin = Number(((reactors * 60) / 200).toFixed(2)); // 1 cell lasts 200s

  return {
    target_mw: mw,
    steam: {
      boilers,
      steam_engines: engines,
      offshore_pumps: steamOffshorePumps,
      water_per_sec: steamWaterPerSec,
      coal_per_sec: coalPerSec,
      actual_mw: Number((engines * 0.9).toFixed(2)),
    },
    solar: {
      solar_panels: solarPanels,
      accumulators,
      ratio: '25 : 21 (0.84)',
      avg_mw: Number(((solarPanels * 42) / 1000).toFixed(2)),
      peak_mw: solarPeakMw,
      storage_mj: accumulatorStorageMj,
      estimated_tiles: solarPanels * 9 + accumulators * 4,
    },
    nuclear: {
      reactors,
      thermal_mw: thermalMw,
      heat_exchangers: heatExchangers,
      steam_turbines: steamTurbines,
      offshore_pumps: nuclearPumps,
      water_per_sec: nuclearWaterPerSec,
      fuel_cells_per_min: uraniumFuelCellsPerMin,
      actual_mw: Number((steamTurbines * 5.82).toFixed(2)),
    },
  };
}
