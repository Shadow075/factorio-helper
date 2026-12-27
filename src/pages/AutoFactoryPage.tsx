import React from 'react';
import {
  Workflow, Copy, Check, Download, Save, Zap, Leaf, Box, Flame, Scale, BookOpen, Cpu, AlertTriangle, Sun, Atom, Eye,
} from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang } from '../types/knowledge';
import { formatWatts } from '../i18n';
import { exportJson, exportPlanMarkdown } from '../utils/export';
import { EntityIcon } from '../components/EntityIcon';
import { BlueprintCanvasViewer } from '../components/BlueprintCanvasViewer';
import { Button, Card, ModBadge, SectionHeader, StatTile } from '../components/ui';

const QUICK_TARGETS = [
  'electronic-circuit',
  'advanced-circuit',
  'processing-unit',
  'battery',
  'automation-science-pack',
  'logistic-science-pack',
  'rocket-part',
];

const PRIORITIES = [
  { id: 'balanced', ru: 'Сбалансированный', en: 'Balanced', Icon: Scale },
  { id: 'min_raw', ru: 'Минимум сырья', en: 'Min Raw', Icon: Leaf },
  { id: 'min_power', ru: 'Минимум энергии', en: 'Min Power', Icon: Zap },
  { id: 'min_buildings', ru: 'Минимум зданий', en: 'Min Buildings', Icon: Box },
  { id: 'max_speed', ru: 'Макс. скорость', en: 'Max Speed', Icon: Flame },
] as const;

export function AutoFactoryPage({
  profileId,
  lang,
  initialItem,
  onOpenEntity,
}: {
  profileId: string;
  lang: Lang;
  initialItem?: string;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [target, setTarget] = React.useState(initialItem || 'electronic-circuit');
  const [rate, setRate] = React.useState(60);
  const [priority, setPriority] = React.useState<'balanced' | 'min_raw' | 'min_power' | 'min_buildings' | 'max_speed'>('balanced');
  const [maxTier, setMaxTier] = React.useState(2);
  const [allowBeacons, setAllowBeacons] = React.useState(true);
  const [allowProd, setAllowProd] = React.useState(true);
  const [allowOil, setAllowOil] = React.useState(true);
  const [vanillaOnly, setVanillaOnly] = React.useState(false);

  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copiedBook, setCopiedBook] = React.useState(false);
  const [copiedStep, setCopiedStep] = React.useState('');
  const [expandedStep, setExpandedStep] = React.useState<string>('');
  const [msg, setMsg] = React.useState('');

  React.useEffect(() => {
    if (initialItem) setTarget(initialItem);
  }, [initialItem]);

  const build = React.useCallback(async () => {
    if (!target.trim()) return;
    setLoading(true);
    setError('');
    setMsg('');
    try {
      const res = await api.autoFactory({
        profile_id: profileId,
        target_item: target.trim(),
        target_rate_per_min: rate,
        priority,
        max_module_tier: maxTier,
        allow_beacons: allowBeacons,
        allow_productivity: allowProd,
        allow_oil: allowOil,
        vanilla_only: vanillaOnly,
      });
      setData(res);
    } catch (e: any) {
      setError(e.message || 'Ошибка расчёта автозавода');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [profileId, target, rate, priority, maxTier, allowBeacons, allowProd, allowOil, vanillaOnly]);

  React.useEffect(() => {
    const t = setTimeout(build, 140);
    return () => clearTimeout(t);
  }, [build]);

  const copyBook = async () => {
    if (!data?.blueprint_book_string) return;
    await navigator.clipboard.writeText(data.blueprint_book_string);
    setCopiedBook(true);
    setTimeout(() => setCopiedBook(false), 2000);
  };

  const downloadBook = () => {
    if (!data?.blueprint_book_string) return;
    const blob = new Blob([data.blueprint_book_string], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fka-autofactory-${data.target_item}-${data.target_rate_per_min}m.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveChecklist = async () => {
    if (!data?.plan_payload) return;
    await api.savePlan({
      profile_id: profileId,
      title: `[Автозавод] ${data.target_name_ru} (${data.target_rate_per_min}/мин · ${priority})`,
      target_item: data.target_item,
      target_rate_per_min: data.target_rate_per_min,
      plan: data.plan_payload,
    });
    setMsg('План сохранён в раздел «Сохранённые планы» с чеклистом постройки.');
  };

  const phaseBadge = (phase: string) => {
    if (phase === 'base') return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
    if (phase === 'final') return 'bg-amber-500/18 border-amber-500/45 text-amber-300';
    return 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300';
  };
  const phaseLabel = (phase: string) => {
    if (phase === 'base') return 'БАЗА / СЫРЬЁ';
    if (phase === 'final') return 'ФИНАЛЬНЫЙ ПРОДУКТ';
    return 'ПРОМЕЖУТОЧНЫЙ';
  };

  return (
    <div className="space-y-4 max-w-[1380px]">
      <SectionHeader
        title={lang === 'ru' ? 'Автозавод — полный цикл в один клик' : 'Auto-Factory Wizard'}
        subtitle={
          lang === 'ru'
            ? 'Сам подбирает оптимальный рецепт, здание и модули на КАЖДОМ уровне цепочки, строит порядок возведения и выдаёт единую книгу чертежей (Blueprint Book)'
            : 'Automatically optimizes every stage of a production chain and bundles every block into one Factorio Blueprint Book'
        }
        actions={
          data && (
            <>
              <Button variant="secondary" size="sm" onClick={saveChecklist}>
                <Save className="w-3.5 h-3.5" />
                В чеклист
              </Button>
              <Button variant="secondary" size="sm" onClick={() => exportPlanMarkdown(data.plan_payload)}>
                <Download className="w-3.5 h-3.5" />
                MD
              </Button>
              <Button variant="secondary" size="sm" onClick={() => exportJson(`autofactory-${data.target_item}.json`, data.plan_payload)}>
                JSON
              </Button>
              <Button variant="secondary" size="sm" onClick={downloadBook}>
                <BookOpen className="w-3.5 h-3.5" />
                .TXT
              </Button>
              <Button variant="primary" size="sm" onClick={copyBook}>
                {copiedBook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedBook ? 'Книга скопирована!' : `Копировать книгу (${data.blueprint_count})`}
              </Button>
            </>
          )
        }
      />

      {/* Priorities */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {PRIORITIES.map(({ id, ru, en, Icon }) => {
          const active = priority === id;
          return (
            <button
              key={id}
              onClick={() => setPriority(id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[12px] cursor-pointer transition-colors ${
                active
                  ? 'border-[#e59a24]/55 bg-[#e59a24]/14 text-[#f5b951] font-medium'
                  : 'border-[#232c3a] bg-[#12171f] text-[#9aa9be] hover:border-[#344256]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{lang === 'ru' ? ru : en}</span>
            </button>
          );
        })}
      </div>

      {/* Inputs & Constraints */}
      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Что нужно производить автоматически?' : 'Target item to automate'}
            </label>
            <input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="electronic-circuit, battery, processing-unit..."
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7] outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Целевой выход (шт/мин)' : 'Rate (/min)'}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={rate}
              onChange={(e) => setRate(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7] outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Макс. модули' : 'Max Modules'}
            </label>
            <select
              value={maxTier}
              onChange={(e) => setMaxTier(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7] outline-none"
            >
              <option value={0}>Без модулей (старт)</option>
              <option value={1}>До Tier 1</option>
              <option value={2}>До Tier 2</option>
              <option value={3}>До Tier 3</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#1e2633] text-[12px] text-[#cbd5e1]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={allowProd} onChange={(e) => setAllowProd(e.target.checked)} className="accent-[#e59a24]" />
            Продуктивность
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
            Только ваниль
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1e2633]">
          {QUICK_TARGETS.map((r) => (
            <button
              key={r}
              onClick={() => setTarget(r)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono-tech border cursor-pointer ${
                target === r ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </Card>

      {msg && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12px] text-emerald-200">
          {msg}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/12 px-3.5 py-2 text-[12px] text-rose-200">
          {error}
        </div>
      )}

      {loading && !data && <div className="py-10 text-center text-[#7c8ca3]">Оптимизация всей цепочки и сборка книги чертежей...</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatTile label="Этапов постройки" value={data.steps.length} hint={`${data.blueprint_count} чертежей в книге`} accent="amber" />
            <StatTile label="Всего машин" value={data.total_buildings} hint={data.total_beacons ? `+ ${data.total_beacons} маяков` : 'без маяков'} accent="emerald" />
            <StatTile label="Нужная мощность" value={formatWatts(data.total_power_watts)} hint={`${data.total_power_mw} МВт`} accent="cyan" />
            <StatTile label="Источников сырья" value={data.raw_resources.length} accent="slate" />
            <StatTile label="Технологий" value={data.required_technologies.length} accent="violet" />
            <StatTile label="Побочных прод." value={data.byproducts.length} accent="amber" />
          </div>

          {data.cycles_detected?.length > 0 && (
            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 flex items-center gap-2 text-[12px] text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              Циклические зависимости ограничены автоматически: {data.cycles_detected.join(', ')}
            </div>
          )}

          {/* Raw Resources to Supply */}
          <Card className="p-4">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-sky-300 mb-2.5">
              Шаг 0 — Подведите базовое сырьё
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
              {data.raw_resources.map((r: any) => (
                <button
                  key={r.id}
                  onClick={() => onOpenEntity(r.type === 'fluid' ? 'fluid' : 'item', r.id)}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-[#232c3a] bg-[#0f141b] hover:border-sky-500/40 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <EntityIcon icon={r.icon} type={r.type === 'fluid' ? 'fluid' : 'item'} size={24} alt={r.id} />
                    <div className="min-w-0">
                      <div className="text-[12px] text-[#edf2f7] truncate">{r.name_ru}</div>
                      <div className="text-[10px] font-mono-tech text-[#7c8ca3]">
                        {r.type === 'fluid' ? `${r.logistics.pumps_needed} нас.` : `${r.logistics.recommended_belt_count}× ${r.logistics.recommended_belt_label}`}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tech text-[12px] font-semibold text-sky-300 shrink-0">{r.rate_per_min}/м</span>
                </button>
              ))}
            </div>
          </Card>

          {/* Bottom-Up Construction Steps */}
          <div className="space-y-2.5">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-[#8c9bb0] flex items-center gap-2">
              <Workflow className="w-4 h-4 text-[#e59a24]" />
              Порядок постройки (от базы к конечному продукту)
            </div>
            {data.steps.map((s: any) => (
              <Card key={s.item_id} className="p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-[260px] flex-1">
                    <div className="w-7 h-7 rounded-md bg-[#18202c] border border-[#2c384a] flex items-center justify-center font-mono-tech text-[12px] font-bold text-[#e59a24] shrink-0">
                      {s.order}
                    </div>
                    <EntityIcon icon={s.icon} type="item" size={34} alt={s.item_id} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          onClick={() => onOpenEntity('item', s.item_id)}
                          className="text-[13.5px] font-semibold text-[#edf2f7] hover:text-amber-300 cursor-pointer"
                        >
                          {s.name_ru}
                        </button>
                        <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono-tech ${phaseBadge(s.phase)}`}>
                          {phaseLabel(s.phase)}
                        </span>
                        <ModBadge mod={s.source_mod} />
                      </div>
                      <div className="text-[11.5px] text-[#9aa9be] mt-0.5">
                        <b>{s.machines_needed}× {s.building_name_ru}</b>
                        {s.beacons_needed ? ` + ${s.beacons_needed} маяков` : ''} · {s.loadout_label_ru}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[10.5px] font-mono-tech text-[#7c8ca3] mt-1">
                        <span className="text-amber-300">{s.rate_per_min}/мин</span>
                        <span className="text-sky-300">
                          {s.logistics.recommended_belt_label ? `${s.logistics.recommended_belt_count}× ${s.logistics.recommended_belt_label}` : 'Трубы'}
                        </span>
                        <span>{s.logistics.inserters_per_machine} ман./маш.</span>
                        <span>{formatWatts(s.power_watts)}</span>
                        {s.blueprint_footprint && <span>блок {s.blueprint_footprint.width}×{s.blueprint_footprint.height}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {s.preview_entities?.length > 0 && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setExpandedStep((prev) => (prev === s.item_id ? '' : s.item_id))}
                      >
                        <Eye className="w-3 h-3 text-sky-400" />
                        {expandedStep === s.item_id ? 'Скрыть' : 'Превью'}
                      </Button>
                    )}
                    {s.blueprint_string && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={async () => {
                          await navigator.clipboard.writeText(s.blueprint_string);
                          setCopiedStep(s.item_id);
                          setTimeout(() => setCopiedStep(''), 1500);
                        }}
                      >
                        {copiedStep === s.item_id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        {copiedStep === s.item_id ? 'Ок' : 'Чертёж блока'}
                      </Button>
                    )}
                  </div>
                </div>
                {expandedStep === s.item_id && s.blueprint_footprint && (
                  <BlueprintCanvasViewer
                    width={s.blueprint_footprint.width}
                    height={s.blueprint_footprint.height}
                    entities={s.preview_entities}
                    className="h-[280px]"
                  />
                )}
              </Card>
            ))}
          </div>

          {/* Power Recommendation */}
          <Card className="p-4 space-y-2.5 border-emerald-500/30">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-emerald-300 flex items-center gap-2">
              <Zap className="w-4 h-4" />
              Финальный шаг — Запитайте завод ({data.total_power_mw} МВт, выберите любой вариант)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px] font-mono-tech">
              <div className="p-3 rounded bg-[#0f141b] border border-[#232c3a]">
                <div className="text-amber-300 font-semibold mb-1 flex items-center gap-1.5"><Flame className="w-3.5 h-3.5" />Паровая</div>
                <div>{data.power_plan.steam.boilers} котлов + {data.power_plan.steam.steam_engines} двиг.</div>
                <div className="text-[#7c8ca3] text-[10.5px] mt-0.5">уголь: {data.power_plan.steam.coal_per_sec}/с</div>
              </div>
              <div className="p-3 rounded bg-[#0f141b] border border-[#232c3a]">
                <div className="text-sky-300 font-semibold mb-1 flex items-center gap-1.5"><Sun className="w-3.5 h-3.5" />Солнце (25:21)</div>
                <div>{data.power_plan.solar.solar_panels} панелей + {data.power_plan.solar.accumulators} аккум.</div>
                <div className="text-[#7c8ca3] text-[10.5px] mt-0.5">~{data.power_plan.solar.estimated_tiles} тайлов</div>
              </div>
              <div className="p-3 rounded bg-[#0f141b] border border-[#232c3a]">
                <div className="text-emerald-300 font-semibold mb-1 flex items-center gap-1.5"><Atom className="w-3.5 h-3.5" />АЭС</div>
                <div>{data.power_plan.nuclear.reactors} реакт. + {data.power_plan.nuclear.heat_exchangers} т/о + {data.power_plan.nuclear.steam_turbines} турб.</div>
                <div className="text-[#7c8ca3] text-[10.5px] mt-0.5">тепло: {data.power_plan.nuclear.thermal_mw} МВт</div>
              </div>
            </div>
          </Card>

          {/* Total BOM + Techs */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            <Card className="lg:col-span-2 p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3] mb-2.5">
                Суммарно для постройки всей книги (BOM)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(data.total_bom)
                  .sort((a, b) => Number(b[1]) - Number(a[1]))
                  .map(([name, cnt]) => (
                    <span key={name} className="px-2 py-1 rounded bg-[#0f141b] border border-[#232c3a] text-[11px] font-mono-tech text-[#e2e8f0]">
                      {name}: <b className="text-amber-300">×{String(cnt)}</b>
                    </span>
                  ))}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-violet-300 mb-2.5 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5" />
                Нужные технологии ({data.required_technologies.length})
              </div>
              {data.required_technologies.length === 0 ? (
                <div className="text-[12px] text-emerald-300">Доступно со старта</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.required_technologies.map((t: string) => (
                    <button
                      key={t}
                      onClick={() => onOpenEntity('technology', t)}
                      className="px-2 py-0.5 rounded bg-[#161c28] border border-violet-500/30 text-[10.5px] font-mono-tech text-violet-200 cursor-pointer"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
