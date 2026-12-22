import React from 'react';
import {
  SlidersHorizontal, Award, Zap, Leaf, Box, Flame, Scale, Calculator, FileCode2, CheckCircle2,
} from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang } from '../types/knowledge';
import { formatWatts } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, StatTile } from '../components/ui';

const QUICK_RESOURCES = [
  'solid-fuel',
  'petroleum-gas',
  'light-oil',
  'electronic-circuit',
  'advanced-circuit',
  'processing-unit',
  'battery',
  'iron-plate',
  'steel-plate',
  'plastic-bar',
  'uranium-235',
];

const PRIORITIES = [
  { id: 'balanced', ru: 'Сбалансированный', en: 'Balanced', Icon: Scale, color: 'text-amber-400' },
  { id: 'min_raw', ru: 'Минимум сырья', en: 'Min Raw Inputs', Icon: Leaf, color: 'text-emerald-400' },
  { id: 'min_power', ru: 'Минимум энергии', en: 'Min Power', Icon: Zap, color: 'text-sky-400' },
  { id: 'min_buildings', ru: 'Минимум зданий', en: 'Min Buildings', Icon: Box, color: 'text-violet-400' },
  { id: 'max_speed', ru: 'Макс. скорость', en: 'Max Throughput', Icon: Flame, color: 'text-orange-400' },
] as const;

export function ResourceOptimizerPage({
  profileId,
  lang,
  initialResource,
  onOpenEntity,
  onOpenInPlanner,
  onOpenInBlueprint,
}: {
  profileId: string;
  lang: Lang;
  initialResource?: string;
  onOpenEntity: (type: EntityType, id: string) => void;
  onOpenInPlanner: (itemId: string) => void;
  onOpenInBlueprint: (recipeId: string, rate: number, strategy: 'compact' | 'eco' | 'beaconed') => void;
}) {
  const [resource, setResource] = React.useState(initialResource || 'solid-fuel');
  const [rate, setRate] = React.useState(60);
  const [priority, setPriority] = React.useState<'balanced' | 'min_raw' | 'min_power' | 'min_buildings' | 'max_speed'>('balanced');
  const [maxTier, setMaxTier] = React.useState(3);
  const [allowBeacons, setAllowBeacons] = React.useState(true);
  const [allowProd, setAllowProd] = React.useState(true);
  const [allowOil, setAllowOil] = React.useState(true);
  const [vanillaOnly, setVanillaOnly] = React.useState(false);
  const [result, setResult] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (initialResource) setResource(initialResource);
  }, [initialResource]);

  const run = React.useCallback(async () => {
    if (!resource.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.optimizeResource({
        profile_id: profileId,
        target_resource: resource.trim(),
        target_rate_per_min: rate,
        priority,
        max_module_tier: maxTier,
        allow_beacons: allowBeacons,
        allow_productivity: allowProd,
        allow_oil: allowOil,
        vanilla_only: vanillaOnly,
      });
      setResult(res);
    } catch (e: any) {
      setError(e.message || 'Ошибка оптимизации');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [profileId, resource, rate, priority, maxTier, allowBeacons, allowProd, allowOil, vanillaOnly]);

  React.useEffect(() => {
    const t = setTimeout(run, 100);
    return () => clearTimeout(t);
  }, [run]);

  const best = result?.recommended;

  return (
    <div className="space-y-4 max-w-[1380px]">
      <SectionHeader
        title={lang === 'ru' ? 'Настройка и оптимизация ресурсов' : 'Resource Optimizer'}
        subtitle={
          lang === 'ru'
            ? 'Подбирает самый выгодный рецепт, здание, модули и маяки под ваши ограничения и приоритеты'
            : 'Finds the best recipe, building, module, and beacon setup for any resource under your constraints'
        }
      />

      {/* Priorities */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        {PRIORITIES.map(({ id, ru, en, Icon, color }) => {
          const active = priority === id;
          return (
            <button
              key={id}
              onClick={() => setPriority(id)}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[#e59a24]/50 bg-[#e59a24]/14 text-[#f5b951]'
                  : 'border-[#232c3a] bg-[#12171f] text-[#9aa9be] hover:border-[#344256]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#e59a24]' : color}`} />
              <span className="text-[12px] font-medium truncate">{lang === 'ru' ? ru : en}</span>
            </button>
          );
        })}
      </div>

      {/* Resource & Constraints */}
      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Целевой ресурс / предмет / жидкость' : 'Target Resource'}
            </label>
            <input
              value={resource}
              onChange={(e) => setResource(e.target.value)}
              placeholder="solid-fuel, petroleum-gas, electronic-circuit..."
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7] outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Темп (шт/мин)' : 'Rate (/min)'}
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={rate}
              onChange={(e) => setRate(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7] outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Макс. уровень модулей' : 'Max Module Tier'}
            </label>
            <select
              value={maxTier}
              onChange={(e) => setMaxTier(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7] outline-none"
            >
              <option value={0}>Без модулей (Tier 0)</option>
              <option value={1}>До Tier 1</option>
              <option value={2}>До Tier 2</option>
              <option value={3}>До Tier 3</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#1e2633] text-[12px] text-[#cbd5e1]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={allowProd} onChange={(e) => setAllowProd(e.target.checked)} className="accent-[#e59a24]" />
            Модули продуктивности
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={allowBeacons} onChange={(e) => setAllowBeacons(e.target.checked)} className="accent-[#e59a24]" />
            Маяки скорости
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={allowOil} onChange={(e) => setAllowOil(e.target.checked)} className="accent-[#e59a24]" />
            Разрешить нефть
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={vanillaOnly} onChange={(e) => setVanillaOnly(e.target.checked)} className="accent-[#e59a24]" />
            Только ванильные рецепты
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1e2633]">
          {QUICK_RESOURCES.map((r) => (
            <button
              key={r}
              onClick={() => setResource(r)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono-tech border cursor-pointer ${
                resource === r ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </Card>

      {error && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-[12.5px] text-rose-200">
          {error}
        </div>
      )}

      {loading && !result && <div className="py-10 text-center text-[#7c8ca3]">Анализ всех вариантов...</div>}

      {result && !best && (
        <Card className="p-5 text-[13px] text-[#cbd5e1]">{result.summary_ru}</Card>
      )}

      {result && best && (
        <>
          {/* Winner Recommendation Card */}
          <Card className="p-5 border-emerald-500/40 bg-gradient-to-br from-[#121c19] to-[#12171f] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <EntityIcon icon={result.target_icon} type="item" size={44} alt={result.target_resource} />
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider text-emerald-300">
                    <Award className="w-3.5 h-3.5" />
                    Лучшая конфигурация · Оценка {best.score}/100
                  </div>
                  <h2 className="text-[17px] font-semibold text-[#f0f4f8] mt-0.5">
                    {best.recipe_name_ru} → {best.building_name_ru}
                  </h2>
                  <p className="text-[12.5px] text-[#a7b9cc] mt-1">{result.summary_ru}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button variant="secondary" size="sm" onClick={() => onOpenInPlanner(result.target_resource)}>
                  <Calculator className="w-3.5 h-3.5" />
                  В планировщик
                </Button>
                <Button variant="primary" size="sm" onClick={() => onOpenInBlueprint(best.recipe_id, rate, best.bp_strategy)}>
                  <FileCode2 className="w-3.5 h-3.5" />
                  Создать чертёж
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <StatTile label="Машин" value={best.machines_needed} hint={best.beacons_needed ? `+ ${best.beacons_needed} маяков` : 'без маяков'} accent="amber" />
              <StatTile label="Энергия" value={formatWatts(best.power_watts)} hint={`${best.energy_per_unit_kj} кДж/шт`} accent="cyan" />
              <StatTile label="Вход сырья/мин" value={best.raw_inputs_per_min} accent="emerald" />
              <StatTile label="Продуктивность" value={`+${best.productivity_pct}%`} hint={`скорость ${best.effective_speed}×`} accent="violet" />
              <StatTile label="Оценка" value={`${best.score}/100`} hint={`из ${result.total_evaluated} вар.`} accent="slate" />
            </div>

            <div className="flex flex-wrap gap-2">
              {best.pros.map((p: string) => (
                <span key={p} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/30 text-[11px] text-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  {p}
                </span>
              ))}
              <ModBadge mod={best.recipe_source_mod} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#1e2e29]">
              <div>
                <div className="text-[10.5px] uppercase tracking-wider text-[#7a8ba3] mb-1.5">Расход на 1 ед. ресурса</div>
                <div className="flex flex-wrap gap-1.5">
                  {best.inputs_per_unit.map((i: any) => (
                    <button
                      key={i.name}
                      onClick={() => onOpenEntity(i.type === 'fluid' ? 'fluid' : 'item', i.name)}
                      className="px-2 py-1 rounded bg-[#0c1210] border border-[#243630] text-[11.5px] font-mono-tech text-[#d8e6e0] hover:border-emerald-500/40 cursor-pointer"
                    >
                      {i.per_unit}× {i.name_ru} ({i.per_min}/м)
                    </button>
                  ))}
                </div>
              </div>
              {best.byproducts.length > 0 && (
                <div>
                  <div className="text-[10.5px] uppercase tracking-wider text-[#7a8ba3] mb-1.5">Побочные продукты</div>
                  <div className="flex flex-wrap gap-1.5">
                    {best.byproducts.map((b: any) => (
                      <span key={b.name} className="px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-[11.5px] font-mono-tech text-amber-200">
                        +{b.per_min}/м {b.name_ru}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* Full Ranked Comparison Table */}
          <Card className="overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#232c3a] bg-[#0f141b] flex items-center justify-between text-[12px] font-semibold text-[#edf2f7]">
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#e59a24]" />
                Рейтинг всех вариантов ({result.total_evaluated} оценено, {result.recipe_count} рецептов)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#232c3a] text-[10.5px] uppercase tracking-wider text-[#6d7e95]">
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Рецепт</th>
                    <th className="py-2 px-3">Здание</th>
                    <th className="py-2 px-3">Конфигурация модулей</th>
                    <th className="py-2 px-3">Машин</th>
                    <th className="py-2 px-3">Сырьё/м</th>
                    <th className="py-2 px-3">Энергия</th>
                    <th className="py-2 px-3">Оценка</th>
                    <th className="py-2 px-3 text-right">Чертёж</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1b2330]">
                  {result.candidates.map((c: any, idx: number) => (
                    <tr key={c.key} className={idx === 0 ? 'bg-emerald-500/8' : 'hover:bg-[#161e2a]'}>
                      <td className="py-2 px-3 font-mono-tech text-[11.5px] text-[#7c8ca3]">{idx + 1}</td>
                      <td className="py-2 px-3">
                        <div className="text-[12px] font-medium text-[#edf2f7]">{c.recipe_name_ru}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] font-mono-tech text-[#6c7d94]">{c.recipe_id}</span>
                          <ModBadge mod={c.recipe_source_mod} />
                        </div>
                      </td>
                      <td className="py-2 px-3 text-[12px] text-[#cbd5e1]">{c.building_name_ru}</td>
                      <td className="py-2 px-3 text-[11.5px] text-[#b8c4d4]">{c.loadout_label_ru}</td>
                      <td className="py-2 px-3 font-mono-tech text-[12px] text-amber-300">
                        {c.machines_needed}{c.beacons_needed ? ` +${c.beacons_needed}м` : ''}
                      </td>
                      <td className="py-2 px-3 font-mono-tech text-[12px] text-emerald-300">{c.raw_inputs_per_min}</td>
                      <td className="py-2 px-3 font-mono-tech text-[11.5px] text-sky-300">{formatWatts(c.power_watts)}</td>
                      <td className="py-2 px-3 font-mono-tech text-[12.5px] font-semibold text-[#f0f4f8]">{c.score}</td>
                      <td className="py-2 px-3 text-right">
                        <Button variant="ghost" size="xs" onClick={() => onOpenInBlueprint(c.recipe_id, rate, c.bp_strategy)}>
                          <FileCode2 className="w-3.5 h-3.5 text-amber-400" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
