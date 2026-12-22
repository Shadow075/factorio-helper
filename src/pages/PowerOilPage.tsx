import React from 'react';
import { Zap, Droplets, Flame, Sun, Atom, Radiation } from 'lucide-react';
import { api } from '../api/client';
import type { Lang } from '../types/knowledge';
import { Card, SectionHeader, StatTile } from '../components/ui';

export function PowerOilPage({ lang, initialMw }: { lang: Lang; initialMw?: number }) {
  const [tab, setTab] = React.useState<'power' | 'oil' | 'uranium'>('power');

  // Power state
  const [targetMw, setTargetMw] = React.useState(initialMw || 100);
  const [power, setPower] = React.useState<any>(null);

  // Oil state
  const [oilMode, setOilMode] = React.useState<'advanced' | 'coal_liquefaction'>('advanced');
  const [targetPet, setTargetPet] = React.useState(120);
  const [targetLight, setTargetLight] = React.useState(20);
  const [targetHeavy, setTargetHeavy] = React.useState(10);
  const [oilProd, setOilProd] = React.useState(0);
  const [oil, setOil] = React.useState<any>(null);

  // Uranium state
  const [targetU235, setTargetU235] = React.useState(10);
  const [useKovarex, setUseKovarex] = React.useState(true);
  const [uranium, setUranium] = React.useState<any>(null);

  React.useEffect(() => {
    if (initialMw) {
      setTargetMw(Math.max(1, Math.round(initialMw)));
      setTab('power');
    }
  }, [initialMw]);

  React.useEffect(() => {
    api.powerCalc(targetMw).then(setPower);
  }, [targetMw]);

  React.useEffect(() => {
    api.oilBalance({
      mode: oilMode,
      target_petroleum_per_sec: targetPet,
      target_light_oil_per_sec: targetLight,
      target_heavy_oil_per_sec: targetHeavy,
      productivity_bonus: oilProd / 100,
    }).then(setOil);
  }, [oilMode, targetPet, targetLight, targetHeavy, oilProd]);

  React.useEffect(() => {
    api.uraniumBalance({ target_u235_per_min: targetU235, use_kovarex: useKovarex }).then(setUranium);
  }, [targetU235, useKovarex]);

  return (
    <div className="space-y-4 max-w-[1280px]">
      <SectionHeader
        title={lang === 'ru' ? 'Энергосистема, нефть и уран' : 'Power Grid, Oil & Uranium'}
        subtitle={lang === 'ru' ? 'Точные балансировщики энергосети (пар, солнце 25:21, АЭС), крекинга нефти и обогащения Коварекса' : 'Exact power grid ratios (steam, solar 25:21, nuclear), oil cracking, and Kovarex enrichment'}
        actions={
          <div className="flex rounded-md border border-[#2a3547] bg-[#0f141b] p-0.5">
            <button onClick={() => setTab('power')} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${tab === 'power' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}>
              <Zap className="w-3.5 h-3.5" />
              Энергия
            </button>
            <button onClick={() => setTab('oil')} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${tab === 'oil' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}>
              <Droplets className="w-3.5 h-3.5" />
              Нефть
            </button>
            <button onClick={() => setTab('uranium')} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${tab === 'uranium' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}>
              <Radiation className="w-3.5 h-3.5" />
              Уран
            </button>
          </div>
        }
      />

      {tab === 'power' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">Целевая мощность (МВт)</label>
              <input type="number" min={1} max={100000} value={targetMw} onChange={(e) => setTargetMw(Math.max(1, Number(e.target.value) || 1))} className="w-[160px] h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[13px] font-mono-tech text-[#edf2f7] outline-none" />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-4">
              {[10, 36, 100, 480, 800, 1440].map((v) => (
                <button key={v} onClick={() => setTargetMw(v)} className={`px-2.5 py-1 rounded border text-[11.5px] font-mono-tech cursor-pointer ${targetMw === v ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0]'}`}>
                  {v} МВт
                </button>
              ))}
            </div>
          </Card>

          {power && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="p-4 space-y-2.5 border-amber-500/30">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-amber-300">
                  <Flame className="w-4 h-4" />
                  Паровая энергия
                </div>
                <Row k="Бойлеры (1.8 МВт)" v={power.steam.boilers} />
                <Row k="Паровые двигатели" v={power.steam.steam_engines} />
                <Row k="Прибрежные насосы" v={power.steam.offshore_pumps} />
                <Row k="Вода" v={`${power.steam.water_per_sec}/с`} />
                <Row k="Уголь" v={`${power.steam.coal_per_sec}/с`} />
                <Row k="Факт. мощность" v={`${power.steam.actual_mw} МВт`} />
              </Card>

              <Card className="p-4 space-y-2.5 border-sky-500/30">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-sky-300">
                  <Sun className="w-4 h-4" />
                  Солнце + аккумуляторы
                </div>
                <Row k="Солнечные панели" v={power.solar.solar_panels} />
                <Row k="Аккумуляторы" v={power.solar.accumulators} />
                <Row k="Соотношение" v={power.solar.ratio} />
                <Row k="Средняя мощность" v={`${power.solar.avg_mw} МВт`} />
                <Row k="Пиковая мощность" v={`${power.solar.peak_mw} МВт`} />
                <Row k="Запас энергии" v={`${power.solar.storage_mj} МДж`} />
                <Row k="Площадь" v={`~${power.solar.estimated_tiles} тайлов`} />
              </Card>

              <Card className="p-4 space-y-2.5 border-emerald-500/30">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-emerald-300">
                  <Atom className="w-4 h-4" />
                  Атомная станция (АЭС)
                </div>
                <Row k="Реакторы (2×N)" v={power.nuclear.reactors} />
                <Row k="Тепловая мощность" v={`${power.nuclear.thermal_mw} МВт`} />
                <Row k="Теплообменники" v={power.nuclear.heat_exchangers} />
                <Row k="Паровые турбины" v={power.nuclear.steam_turbines} />
                <Row k="Насосы воды" v={power.nuclear.offshore_pumps} />
                <Row k="Топливные элементы" v={`${power.nuclear.fuel_cells_per_min}/мин`} />
                <Row k="Факт. мощность" v={`${power.nuclear.actual_mw} МВт`} />
              </Card>
            </div>
          )}
        </div>
      )}

      {tab === 'oil' && (
        <div className="space-y-4">
          <Card className="p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Процесс</label>
              <select value={oilMode} onChange={(e) => setOilMode(e.target.value as any)} className="w-full h-9 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#edf2f7]">
                <option value="advanced">Продвинутая переработка</option>
                <option value="coal_liquefaction">Сжижение угля</option>
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Газ (ед/с)</label>
              <input type="number" min={0} value={targetPet} onChange={(e) => setTargetPet(Math.max(0, Number(e.target.value) || 0))} className="w-full h-9 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#edf2f7]" />
            </div>
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Дизтопливо (ед/с)</label>
              <input type="number" min={0} value={targetLight} onChange={(e) => setTargetLight(Math.max(0, Number(e.target.value) || 0))} className="w-full h-9 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#edf2f7]" />
            </div>
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Мазут (ед/с)</label>
              <input type="number" min={0} value={targetHeavy} onChange={(e) => setTargetHeavy(Math.max(0, Number(e.target.value) || 0))} className="w-full h-9 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#edf2f7]" />
            </div>
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Продуктивность (+{oilProd}%)</label>
              <input type="range" min={0} max={75} step={5} value={oilProd} onChange={(e) => setOilProd(Number(e.target.value))} className="w-full mt-2 accent-emerald-400" />
            </div>
          </Card>

          {oil && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatTile label="НПЗ (Refineries)" value={oil.refineries_needed} accent="amber" />
                <StatTile label="Крекинг мазут→диз." value={oil.heavy_to_light_crackers} accent="cyan" />
                <StatTile label="Крекинг диз.→газ" value={oil.light_to_gas_crackers} accent="emerald" />
                <StatTile label="Вода (ед/с)" value={oil.inputs_per_sec.water} hint={oil.recommended_ratio} accent="violet" />
              </div>
              <Card className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#6d7e95] mb-2">Вход ресурсов</div>
                  {oilMode === 'advanced' ? (
                    <Row k="Сырая нефть" v={`${oil.inputs_per_sec.crude_oil}/с`} />
                  ) : (
                    <>
                      <Row k="Уголь" v={`${oil.inputs_per_sec.coal}/с`} />
                      <Row k="Пар" v={`${oil.inputs_per_sec.steam}/с`} />
                    </>
                  )}
                  <Row k="Вода" v={`${oil.inputs_per_sec.water}/с`} />
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#6d7e95] mb-2">Выход (чистый)</div>
                  <Row k="Попутный газ" v={`${oil.outputs_per_sec.petroleum_gas}/с`} />
                  <Row k="Дизтопливо" v={`${oil.outputs_per_sec.light_oil}/с`} />
                  <Row k="Мазут" v={`${oil.outputs_per_sec.heavy_oil}/с`} />
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {tab === 'uranium' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Целевой U-235 (шт/мин)</label>
              <input type="number" min={1} max={1000} value={targetU235} onChange={(e) => setTargetU235(Math.max(1, Number(e.target.value) || 1))} className="w-[160px] h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7]" />
            </div>
            <label className="inline-flex items-center gap-2 text-[12.5px] text-[#e6edf5] pt-4 cursor-pointer">
              <input type="checkbox" checked={useKovarex} onChange={(e) => setUseKovarex(e.target.checked)} className="accent-emerald-400" />
              Использовать обогащение Коварекса
            </label>
          </Card>

          {uranium && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatTile label="Центрифуги (перераб.)" value={uranium.centrifuges_processing} accent="emerald" />
              <StatTile label="Центрифуги (Коварекс)" value={uranium.centrifuges_kovarex} accent="violet" />
              <StatTile label="Урановая руда/мин" value={uranium.uranium_ore_per_min} accent="amber" />
              <StatTile label="Избыток U-238/мин" value={uranium.excess_u238_per_min} hint={`Кислота ~${uranium.sulfuric_acid_per_min}/м`} accent="cyan" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="flex items-center justify-between py-1 border-b border-[#1d2633] last:border-0 text-[12.5px]">
      <span className="text-[#8c9bb0]">{k}</span>
      <span className="font-mono-tech font-medium text-[#edf2f7]">{v}</span>
    </div>
  );
}
