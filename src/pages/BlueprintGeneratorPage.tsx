import React from 'react';
import {
  FileCode2, Copy, Check, Download, ShieldCheck, Zap, Maximize2, Leaf, Flame, Box, AlertTriangle,
  BookOpen, Search, FolderOpen, ArrowLeft, Eye, Layers, ArrowUpCircle, Trash2, Star, Plus, Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import type { BlueprintResult, Lang } from '../types/knowledge';
import { formatWatts } from '../i18n';
import { BlueprintPreviewModal } from '../components/BlueprintPreviewModal';
import { BlueprintCanvasViewer } from '../components/BlueprintCanvasViewer';
import { BlueprintMiniThumb } from '../components/BlueprintMiniThumb';
import { RecipePicker } from '../components/RecipePicker';
import { Button, Card, SectionHeader, StatTile } from '../components/ui';

const PRESET_RECIPES = [
  'electronic-circuit',
  'advanced-circuit',
  'processing-unit',
  'iron-gear-wheel',
  'copper-cable',
  'iron-plate',
  'steel-plate',
  'battery',
  'automation-science-pack',
  'logistic-science-pack',
];

const STRATEGY_META = {
  eco: {
    ru: 'Энергоэффективный',
    en: 'Eco / Power-Saving',
    desc_ru: 'Модули эффективности (-80% энергии), минимум потерь и без маяков',
    desc_en: 'Efficiency modules (up to -80% power floor), no beacon overhead',
    Icon: Leaf,
    accent: 'text-emerald-400',
    border: 'border-emerald-500/45 bg-emerald-500/12',
  },
  compact: {
    ru: 'Компактный',
    en: 'Compact',
    desc_ru: 'Минимальная площадь (двойной ряд с общей выходной лентой)',
    desc_en: 'Minimal tile footprint with mirrored double-row shared belt',
    Icon: Box,
    accent: 'text-amber-400',
    border: 'border-amber-500/45 bg-amber-500/12',
  },
  beaconed: {
    ru: 'Макс. производительность',
    en: 'High-Throughput Beaconed',
    desc_ru: 'Модули продуктивности + ряды маяков со скоростью и подстанциями',
    desc_en: 'Productivity modules + speed beacons & substations',
    Icon: Flame,
    accent: 'text-sky-400',
    border: 'border-sky-500/45 bg-sky-500/12',
  },
} as const;

const CAT_LABELS: Record<string, string> = {
  all: 'Все',
  balancers: 'Балансировщики',
  smelting: 'Плавильни',
  science: 'Наука',
  production: 'Производство',
  beaconed: 'Маячные сборки',
  oil: 'Нефть и химия',
  power: 'Энергетика',
  mining: 'Добыча',
  defense: 'Оборона',
  rails: 'Поезда и сетка',
  starter: 'Старт',
  mall: 'Моллы / Цеха',
  custom: 'Мои чертежи',
};

const FAV_KEY = 'fka_bp_favorites';

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

export function BlueprintGeneratorPage({
  profileId,
  lang,
  initialRecipe,
  initialRate,
  initialStrategy,
}: {
  profileId: string;
  lang: Lang;
  initialRecipe?: string;
  initialRate?: number;
  initialStrategy?: 'compact' | 'eco' | 'beaconed';
}) {
  const [mode, setMode] = React.useState<'generator' | 'chain' | 'library' | 'custom'>('generator');
  const [customSeedStr, setCustomSeedStr] = React.useState<{ title: string; bp: string } | null>(null);
  const [bookCart, setBookCart] = React.useState<Array<{ key: string; title: string; blueprint_string: string }>>([]);

  const addToBook = (entry: { key: string; title: string; blueprint_string: string }) => {
    setBookCart((prev) => (prev.some((x) => x.key === entry.key) ? prev : [...prev, entry]));
  };
  const [recipeId, setRecipeId] = React.useState(initialRecipe || 'electronic-circuit');
  const [rate, setRate] = React.useState(initialRate || 120);
  const [strategy, setStrategy] = React.useState<'compact' | 'eco' | 'beaconed'>(initialStrategy || 'eco');
  const [moduleTier, setModuleTier] = React.useState<number>(3);
  const [buildingId, setBuildingId] = React.useState<string>('');
  const [bp, setBp] = React.useState<BlueprintResult | null>(null);
  const [error, setError] = React.useState<string>('');
  const [loading, setLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [decodedJson, setDecodedJson] = React.useState<string>('');

  React.useEffect(() => {
    if (initialRecipe) setRecipeId(initialRecipe);
  }, [initialRecipe]);
  React.useEffect(() => {
    if (initialRate) setRate(Math.max(1, Math.round(initialRate)));
  }, [initialRate]);
  React.useEffect(() => {
    if (initialStrategy) setStrategy(initialStrategy);
  }, [initialStrategy]);

  const generate = React.useCallback(async () => {
    setLoading(true);
    setError('');
    setDecodedJson('');
    try {
      const res = await api.generateBlueprint({
        profile_id: profileId,
        recipe_id: recipeId.trim(),
        target_rate_per_min: rate,
        strategy,
        module_tier: moduleTier,
        building_id: buildingId || null,
      });
      setBp(res);
    } catch (e: any) {
      setError(e.message || 'Ошибка генерации чертежа');
      setBp(null);
    } finally {
      setLoading(false);
    }
  }, [profileId, recipeId, rate, strategy, moduleTier, buildingId]);

  React.useEffect(() => {
    const timer = setTimeout(generate, 120);
    return () => clearTimeout(timer);
  }, [generate]);

  const copyString = async () => {
    if (!bp) return;
    await navigator.clipboard.writeText(bp.blueprint_string);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadTxt = () => {
    if (!bp) return;
    const blob = new Blob([bp.blueprint_string], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fka-${bp.recipe_id}-${bp.strategy}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifyDecode = async () => {
    if (!bp) return;
    const decoded = await api.decodeBlueprint(bp.blueprint_string);
    setDecodedJson(JSON.stringify(decoded, null, 2));
  };

  return (
    <div className="space-y-4 max-w-[1380px]">
      <SectionHeader
        title={lang === 'ru' ? 'Чертежи Factorio' : 'Factorio Blueprints'}
        subtitle={
          lang === 'ru'
            ? 'Интерактивное Canvas-превью, умный поиск рецептов с иконками, генератор эффективности, избранное и апгрейд тиров'
            : 'Interactive Canvas preview, searchable recipe picker, efficiency generator, favorites, and tier upgrader'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex rounded-md border border-[#2a3547] bg-[#0f141b] p-0.5 flex-wrap">
              <button
                onClick={() => setMode('generator')}
                className={`px-3 py-1 rounded text-[12px] cursor-pointer ${mode === 'generator' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
              >
                {lang === 'ru' ? 'Генератор' : 'Generator'}
              </button>
              <button
                onClick={() => setMode('chain')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${mode === 'chain' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
              >
                <Layers className="w-3.5 h-3.5" />
                {lang === 'ru' ? 'Цепочка' : 'Full Chain'}
              </button>
              <button
                onClick={() => setMode('library')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${mode === 'library' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {lang === 'ru' ? 'Библиотека' : 'Library'}
              </button>
              <button
                onClick={() => setMode('custom')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] cursor-pointer ${mode === 'custom' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                {lang === 'ru' ? 'Свой / Апгрейд' : 'Import / Upgrade'}
              </button>
            </div>
            {mode === 'generator' && bp && (
              <>
                <Button variant="secondary" size="sm" onClick={verifyDecode}>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  JSON
                </Button>
                <Button variant="secondary" size="sm" onClick={downloadTxt}>
                  <Download className="w-3.5 h-3.5" />
                  .TXT
                </Button>
                <Button variant="primary" size="sm" onClick={copyString}>
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Скопировано!' : 'Копировать'}
                </Button>
              </>
            )}
          </div>
        }
      />

      {mode === 'library' ? (
        <OfflineBlueprintLibrary
          lang={lang}
          profileId={profileId}
          bookCart={bookCart}
          onAddToBook={addToBook}
          onRemoveFromBook={(key) => setBookCart((prev) => prev.filter((x) => x.key !== key))}
          onClearBook={() => setBookCart([])}
          onSendToUpgrade={(title, bpStr) => {
            setCustomSeedStr({ title, bp: bpStr });
            setMode('custom');
          }}
        />
      ) : mode === 'chain' ? (
        <ChainBlueprintPanel profileId={profileId} lang={lang} />
      ) : mode === 'custom' ? (
        <CustomBlueprintUpgraderPanel
          profileId={profileId}
          initialSeed={customSeedStr}
          onSaved={() => setMode('library')}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['eco', 'compact', 'beaconed'] as const).map((key) => {
              const meta = STRATEGY_META[key];
              const Icon = meta.Icon;
              const active = strategy === key;
              return (
                <button
                  key={key}
                  onClick={() => setStrategy(key)}
                  className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    active ? meta.border : 'border-[#232c3a] bg-[#12171f] hover:border-[#344256]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${meta.accent}`} />
                    <span className="text-[13px] font-semibold text-[#edf2f7]">{meta[lang]}</span>
                  </div>
                  <p className="text-[11.5px] text-[#8c9bb0] mt-1">
                    {lang === 'ru' ? meta.desc_ru : meta.desc_en}
                  </p>
                </button>
              );
            })}
          </div>

          <Card className="p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
                  {lang === 'ru' ? 'Рецепт (поиск RU/EN/ID)' : 'Recipe (search)'}
                </label>
                <RecipePicker
                  profileId={profileId}
                  lang={lang}
                  value={recipeId}
                  onChange={(id) => {
                    setRecipeId(id);
                    setBuildingId('');
                  }}
                  entityType="recipe"
                />
              </div>
              <div>
                <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
                  {lang === 'ru' ? 'Целевой темп (шт/мин)' : 'Target Rate (/min)'}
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
                  {lang === 'ru' ? 'Уровень модулей' : 'Module Tier'}
                </label>
                <select
                  value={moduleTier}
                  onChange={(e) => setModuleTier(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7] outline-none"
                >
                  <option value={1}>Tier 1</option>
                  <option value={2}>Tier 2</option>
                  <option value={3}>Tier 3</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
                  {lang === 'ru' ? 'Тип здания' : 'Building'}
                </label>
                <select
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7] outline-none"
                >
                  <option value="">{lang === 'ru' ? 'Автовыбор (оптимально)' : 'Auto (optimal)'}</option>
                  {bp?.compatible_buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name_ru} ({b.crafting_speed}×, {b.module_slots} мод.)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1e2633]">
              {PRESET_RECIPES.map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    setRecipeId(r);
                    setBuildingId('');
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono-tech border cursor-pointer ${
                    recipeId === r ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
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

          {loading && !bp && <div className="py-10 text-center text-[#7c8ca3]">Генерация чертежа...</div>}

          {bp && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <StatTile label="Оценка эффективности" value={`${bp.efficiency_score}/100`} accent="emerald" />
                <StatTile label="Выход (факт)" value={`${bp.achieved_rate_per_min}/м`} hint={`цель ${bp.target_rate_per_min}/м`} accent="amber" />
                <StatTile
                  label="Энергопотребление"
                  value={formatWatts(bp.power_watts)}
                  hint={`${bp.power_saved_pct >= 0 ? '−' : '+'}${Math.abs(bp.power_saved_pct)}% vs база`}
                  accent={bp.power_saved_pct >= 0 ? 'emerald' : 'amber'}
                />
                <StatTile label="Энергия на 1 шт" value={`${bp.energy_per_item_kj} кДж`} accent="cyan" />
                <StatTile label="Габариты" value={`${bp.footprint.width}×${bp.footprint.height}`} hint={`${bp.footprint.area} тайлов`} accent="violet" />
                <StatTile label="Объектов" value={bp.entity_count} hint={`${bp.machine_count} машин${bp.beacon_count ? ` · ${bp.beacon_count} маяк.` : ''}`} accent="slate" />
              </div>

              {(bp.capped_at_32 || bp.has_fluids) && (
                <div className="flex flex-wrap gap-2">
                  {bp.capped_at_32 && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-amber-500/35 bg-amber-500/10 text-[11.5px] text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      Размер блока ограничен 32 машинами — ставьте несколько копий чертежа параллельно.
                    </div>
                  )}
                  {bp.has_fluids && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-sky-500/35 bg-sky-500/10 text-[11.5px] text-sky-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-sky-400" />
                      Трубы (pipe / pipe-to-ground) проложены автоматически вдоль линии — подключите вход жидкости.
                    </div>
                  )}
                </div>
              )}

              <Card className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[#edf2f7]">
                    <Maximize2 className="w-4 h-4 text-[#e59a24]" />
                    {bp.blueprint_label}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono-tech text-[#8c9bb0]">
                    <LegendDot color="#38bdf8" label="Машины" />
                    <LegendDot color="#22d3ee" label="Маяки" />
                    <LegendDot color="#34d399" label="Ленты" />
                    <LegendDot color="#a78bfa" label="Манипуляторы" />
                    <LegendDot color="#facc15" label="Опоры ЛЭП" />
                  </div>
                </div>
                <BlueprintCanvasViewer
                  width={bp.footprint.width}
                  height={bp.footprint.height}
                  entities={bp.preview_entities}
                  className="h-[360px]"
                />
              </Card>

              <Card className="overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#232c3a] bg-[#0f141b] flex items-center gap-2 text-[12px] font-semibold text-[#edf2f7]">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  Сравнение стратегий (нажмите на строку для переключения)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#232c3a] text-[10.5px] uppercase tracking-wider text-[#6d7e95]">
                        <th className="py-2 px-4">Стратегия</th>
                        <th className="py-2 px-3">Здание</th>
                        <th className="py-2 px-3">Машин / Маяков</th>
                        <th className="py-2 px-3">Выход/мин</th>
                        <th className="py-2 px-3">Мощность</th>
                        <th className="py-2 px-3">кДж / шт</th>
                        <th className="py-2 px-3">Экономия vs база</th>
                        <th className="py-2 px-3">Продуктивность</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1b2330]">
                      {bp.strategy_comparison.map((row) => (
                        <tr
                          key={row.strategy}
                          onClick={() => setStrategy(row.strategy)}
                          className={`cursor-pointer transition-colors ${
                            row.strategy === bp.strategy ? 'bg-[#e59a24]/10' : 'hover:bg-[#161e2a]'
                          }`}
                        >
                          <td className="py-2 px-4 font-medium text-[#edf2f7]">
                            {STRATEGY_META[row.strategy][lang]}
                          </td>
                          <td className="py-2 px-3 text-[12px] text-[#cbd5e1]">{row.machine_name_ru}</td>
                          <td className="py-2 px-3 font-mono-tech text-[12px] text-amber-300">
                            {row.machine_count} / {row.beacon_count}
                          </td>
                          <td className="py-2 px-3 font-mono-tech text-[12px] text-[#e6edf5]">{row.achieved_rate_per_min}</td>
                          <td className="py-2 px-3 font-mono-tech text-[12px] text-[#cbd5e1]">{formatWatts(row.power_watts)}</td>
                          <td className="py-2 px-3 font-mono-tech text-[12px] text-sky-300">{row.energy_per_item_kj}</td>
                          <td className={`py-2 px-3 font-mono-tech text-[12px] ${row.power_saved_vs_base_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {row.power_saved_vs_base_pct >= 0 ? `−${row.power_saved_vs_base_pct}%` : `+${Math.abs(row.power_saved_vs_base_pct)}%`}
                          </td>
                          <td className="py-2 px-3 font-mono-tech text-[12px] text-violet-300">+{row.productivity_bonus_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                <Card className="p-4">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3] mb-2.5">
                    Необходимо для постройки (BOM)
                  </div>
                  <div className="space-y-1.5">
                    {Object.entries(bp.bom)
                      .sort((a, b) => b[1] - a[1])
                      .map(([item, count]) => (
                        <div key={item} className="flex items-center justify-between text-[12px] px-2 py-1 rounded bg-[#0f141b] border border-[#1f2937]">
                          <span className="font-mono-tech text-[#d5deea]">{item}</span>
                          <span className="font-mono-tech font-semibold text-amber-300">×{count}</span>
                        </div>
                      ))}
                  </div>
                </Card>

                <Card className="lg:col-span-2 p-4 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3]">
                      <FileCode2 className="w-3.5 h-3.5 text-[#e59a24]" />
                      Строка чертежа Factorio (Ctrl+V / Импорт)
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-mono-tech text-[#6c7d94]">
                        {bp.blueprint_string.length} симв.
                      </span>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => addToBook({ key: `gen:${bp.recipe_id}:${bp.strategy}`, title: bp.blueprint_label, blueprint_string: bp.blueprint_string })}
                      >
                        <Plus className="w-3 h-3 text-emerald-400" />
                        В книгу
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          setCustomSeedStr({ title: bp.blueprint_label, bp: bp.blueprint_string });
                          setMode('custom');
                        }}
                      >
                        <ArrowUpCircle className="w-3 h-3 text-amber-400" />
                        В апгрейд
                      </Button>
                    </div>
                  </div>
                  <textarea
                    readOnly
                    value={bp.blueprint_string}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-h-[140px] w-full p-3 rounded-md border border-[#2c384a] bg-[#0b0e13] font-mono-tech text-[11px] text-emerald-300/90 break-all outline-none resize-y"
                  />
                </Card>
              </div>

              {decodedJson && (
                <Card className="p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-emerald-300">
                      Декодированный JSON чертежа (проверка roundtrip пройдена)
                    </div>
                    <Button variant="ghost" size="xs" onClick={() => setDecodedJson('')}>Закрыть</Button>
                  </div>
                  <pre className="max-h-[300px] overflow-auto p-3 rounded bg-[#0b0e13] border border-[#232c3a] font-mono-tech text-[11px] text-[#cbd5e1]">
                    {decodedJson}
                  </pre>
                </Card>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function OfflineBlueprintLibrary({
  lang,
  profileId,
  bookCart,
  onAddToBook,
  onRemoveFromBook,
  onClearBook,
  onSendToUpgrade,
}: {
  lang: Lang;
  profileId: string;
  bookCart: Array<{ key: string; title: string; blueprint_string: string }>;
  onAddToBook: (entry: { key: string; title: string; blueprint_string: string }) => void;
  onRemoveFromBook: (key: string) => void;
  onClearBook: () => void;
  onSendToUpgrade: (title: string, bpString: string) => void;
}) {
  const [bookTitle, setBookTitle] = React.useState('Моя книга чертежей');
  const [bookMsg, setBookMsg] = React.useState('');
  const [items, setItems] = React.useState<any[]>([]);
  const [categories, setCategories] = React.useState<Array<{ category: string; count: number }>>([]);
  const [total, setTotal] = React.useState(0);
  const [q, setQ] = React.useState('');
  const [cat, setCat] = React.useState('all');
  const [parentBook, setParentBook] = React.useState<string>('');
  const [onlyBooks, setOnlyBooks] = React.useState(true);
  const [onlyFavs, setOnlyFavs] = React.useState(false);
  const [favs, setFavs] = React.useState<Set<string>>(() => loadFavorites());
  const [copiedId, setCopiedId] = React.useState('');
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [inspectJson, setInspectJson] = React.useState<{ title: string; json: string } | null>(null);

  const toggleFav = (id: string) => {
    setFavs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem(FAV_KEY, JSON.stringify([...next])); } catch {}
      return next;
    });
  };

  React.useEffect(() => {
    let cancelled = false;
    api
      .blueprintLibrary({
        q,
        category: cat,
        only_books: !parentBook && onlyBooks && !q && !onlyFavs,
        parent_book: parentBook,
      })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setCategories(res.categories);
          setTotal(res.total);
        }
      });
    return () => { cancelled = true; };
  }, [q, cat, parentBook, onlyBooks, onlyFavs]);

  const visibleItems = onlyFavs ? items.filter((i) => favs.has(i.id)) : items;

  const addLibToBook = async (id: string, title: string) => {
    const full = await api.blueprintLibraryItem(id);
    onAddToBook({ key: `lib:${id}`, title, blueprint_string: full.blueprint_string });
    setBookMsg(`Добавлено в книгу: «${title}»`);
    setTimeout(() => setBookMsg(''), 1800);
  };

  const handleBuildBook = async (saveToDb: boolean) => {
    setBookMsg('');
    try {
      const built = await api.buildBlueprintBook({
        title: bookTitle.trim() || 'Моя книга чертежей',
        items: bookCart.map((c) => ({ title: c.title, blueprint_string: c.blueprint_string })),
      });
      await navigator.clipboard.writeText(built.blueprint_string);
      if (saveToDb) {
        await api.saveCustomBlueprint({
          title: built.title,
          category: 'custom',
          description: `Собранная книга (${built.count} чертежей)`,
          blueprint_string: built.blueprint_string,
        });
        setBookMsg(`Книга «${built.title}» (${built.count} шт.) скопирована и сохранена в библиотеку!`);
      } else {
        setBookMsg(`Книга «${built.title}» (${built.count} шт.) скопирована в буфер обмена!`);
      }
    } catch (e: any) {
      setBookMsg(`Ошибка: ${e.message}`);
    }
  };

  const copyBp = async (id: string) => {
    const full = await api.blueprintLibraryItem(id);
    await navigator.clipboard.writeText(full.blueprint_string);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
  };

  const downloadBp = async (id: string) => {
    const full = await api.blueprintLibraryItem(id);
    const blob = new Blob([full.blueprint_string], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${full.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendUpgrade = async (id: string, title: string) => {
    const full = await api.blueprintLibraryItem(id);
    onSendToUpgrade(title, full.blueprint_string);
  };

  const inspectBp = async (id: string, title: string) => {
    const full = await api.blueprintLibraryItem(id);
    const decoded = await api.decodeBlueprint(full.blueprint_string);
    setInspectJson({ title, json: JSON.stringify(decoded, null, 2).slice(0, 24000) });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {parentBook && (
            <Button variant="secondary" size="sm" onClick={() => setParentBook('')}>
              <ArrowLeft className="w-3.5 h-3.5" />
              Книги
            </Button>
          )}
          <div className="flex items-center gap-2 flex-1 min-w-[220px] h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14]">
            <Search className="w-4 h-4 text-[#e59a24]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={lang === 'ru' ? `Поиск среди ${total} сохранённых оффлайн-чертежей...` : `Search ${total} offline blueprints...`}
              className="flex-1 bg-transparent text-[12.5px] text-[#edf2f7] outline-none placeholder-[#5f6f85]"
            />
          </div>
          <button
            onClick={() => setOnlyFavs((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-md border text-[12px] cursor-pointer ${
              onlyFavs ? 'bg-amber-500/18 border-amber-500/45 text-amber-300' : 'bg-[#161d27] border-[#253042] text-[#8e9fb6]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyFavs ? 'fill-amber-400 text-amber-400' : ''}`} />
            Избранное ({favs.size})
          </button>
          {!parentBook && !onlyFavs && (
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#9aa9be] cursor-pointer">
              <input type="checkbox" checked={onlyBooks} onChange={(e) => setOnlyBooks(e.target.checked)} className="accent-[#e59a24]" />
              Только книги
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => { setCat('all'); setParentBook(''); }}
            className={`px-2.5 py-1 rounded-md border text-[11.5px] cursor-pointer ${cat === 'all' ? 'bg-[#e59a24]/15 border-[#e59a24]/45 text-[#f5b951]' : 'bg-[#161d27] border-[#253042] text-[#8e9fb6]'}`}
          >
            Все ({total})
          </button>
          {categories.map((c) => (
            <button
              key={c.category}
              onClick={() => { setCat(c.category); setParentBook(''); }}
              className={`px-2.5 py-1 rounded-md border text-[11.5px] cursor-pointer ${cat === c.category ? 'bg-[#e59a24]/15 border-[#e59a24]/45 text-[#f5b951]' : 'bg-[#161d27] border-[#253042] text-[#8e9fb6]'}`}
            >
              {CAT_LABELS[c.category] || c.category} ({c.count})
            </button>
          ))}
        </div>
      </Card>

      {visibleItems.length === 0 && (
        <Card className="p-8 text-center text-[13px] text-[#7c8ca3]">
          {onlyFavs ? 'В избранном пока нет чертежей — нажмите ★ на любой карточке.' : 'Ничего не найдено.'}
        </Card>
      )}

      {/* #2 Blueprint Book Builder Bar */}
      {bookCart.length > 0 && (
        <Card className="p-3.5 border-emerald-500/40 bg-[#101a17] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-emerald-300">
              <BookOpen className="w-4 h-4" />
              Конструктор книги ({bookCart.length})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                className="h-7 px-2.5 rounded border border-[#2c443c] bg-[#0a100e] text-[12px] text-[#edf2f7] outline-none"
                placeholder="Название книги..."
              />
              <Button variant="secondary" size="xs" onClick={() => handleBuildBook(false)}>
                <Copy className="w-3 h-3" />
                Копировать книгу
              </Button>
              <Button variant="primary" size="xs" onClick={() => handleBuildBook(true)}>
                Сохранить книгу
              </Button>
              <Button variant="ghost" size="xs" onClick={onClearBook}>Очистить</Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {bookCart.map((c) => (
              <span key={c.key} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0c1411] border border-emerald-500/30 text-[11px] text-[#d8e8e2]">
                {c.title.slice(0, 28)}
                <button onClick={() => onRemoveFromBook(c.key)} className="text-[#7c948b] hover:text-rose-300 cursor-pointer">×</button>
              </span>
            ))}
          </div>
          {bookMsg && <div className="text-[11px] font-mono-tech text-emerald-300">{bookMsg}</div>}
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleItems.map((bp) => {
          const isFav = favs.has(bp.id);
          return (
            <Card key={bp.id} className="p-4 flex flex-col gap-2.5 hover:border-[#344256] transition-colors">
              <div className="flex items-start gap-3">
                <BlueprintMiniThumb libraryId={bp.id} profileId={profileId} onClick={() => setPreviewId(bp.id)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {bp.is_book ? <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                        <span className="text-[13px] font-semibold text-[#edf2f7] truncate">{bp.title}</span>
                      </div>
                      <div className="text-[10.5px] font-mono-tech text-[#6c7d94] mt-0.5 truncate">
                        {CAT_LABELS[bp.category] || bp.category} · {bp.author} · v{bp.factorio_version} · {bp.entity_count} об.
                      </div>
                    </div>
                    <button
                      onClick={() => toggleFav(bp.id)}
                      className="p-1 rounded hover:bg-[#1e2734] text-[#6c7d94] cursor-pointer shrink-0"
                      title={isFav ? 'Убрать из избранного' : 'В избранное'}
                    >
                      <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                  </div>
                  {bp.description && <p className="text-[11.5px] text-[#9aa9be] line-clamp-2 mt-1">{bp.description}</p>}
                </div>
              </div>

              {bp.top_entities?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {bp.top_entities.slice(0, 5).map((te: any) => (
                    <span key={te.name} className="px-1.5 py-0.5 rounded bg-[#0f141b] border border-[#1f2937] text-[10px] font-mono-tech text-[#b8c4d4]">
                      {te.name}×{te.count}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1e2734]">
                <span className="text-[10.5px] font-mono-tech text-[#64748b]">
                  {bp.is_book ? `${bp.inner_count} схем внутри` : `${(bp.string_length / 1024).toFixed(1)} КБ`}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button variant="secondary" size="xs" onClick={() => addLibToBook(bp.id, bp.title)}>
                    <Plus className="w-3 h-3 text-emerald-400" />
                    Книга
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => setPreviewId(bp.id)}>
                    <Eye className="w-3 h-3 text-sky-400" />
                    Превью
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => sendUpgrade(bp.id, bp.title)}>
                    <ArrowUpCircle className="w-3 h-3 text-amber-400" />
                    Тиры
                  </Button>
                  {bp.is_book && bp.inner_count > 0 && (
                    <Button variant="secondary" size="xs" onClick={() => setParentBook(bp.id)}>
                      <FolderOpen className="w-3 h-3" />
                      Открыть
                    </Button>
                  )}
                  <Button variant="secondary" size="xs" onClick={() => inspectBp(bp.id, bp.title)}>
                    JSON
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => downloadBp(bp.id)}>
                    <Download className="w-3 h-3" />
                  </Button>
                  <Button variant="primary" size="xs" onClick={() => copyBp(bp.id)}>
                    {copiedId === bp.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedId === bp.id ? 'Ок' : 'Копировать'}
                  </Button>
                  {bp.id.startsWith('custom-') && (
                    <Button
                      variant="danger"
                      size="xs"
                      onClick={async () => {
                        await api.deleteLibraryBlueprint(bp.id);
                        setItems((prev) => prev.filter((x) => x.id !== bp.id));
                        setTotal((t) => Math.max(0, t - 1));
                      }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {inspectJson && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-semibold text-emerald-300">Декодированный JSON: {inspectJson.title}</span>
            <Button variant="ghost" size="xs" onClick={() => setInspectJson(null)}>Закрыть</Button>
          </div>
          <pre className="max-h-[320px] overflow-auto p-3 rounded bg-[#0b0e13] border border-[#232c3a] font-mono-tech text-[11px] text-[#cbd5e1]">
            {inspectJson.json}
          </pre>
        </Card>
      )}

      <BlueprintPreviewModal libraryId={previewId} profileId={profileId} onClose={() => setPreviewId(null)} />
    </div>
  );
}

function ChainBlueprintPanel({ profileId, lang }: { profileId: string; lang: Lang }) {
  const [item, setItem] = React.useState('electronic-circuit');
  const [rate, setRate] = React.useState(120);
  const [stages, setStages] = React.useState(2);
  const [res, setRes] = React.useState<any>(null);
  const [copied, setCopied] = React.useState(false);
  const [err, setErr] = React.useState('');

  React.useEffect(() => {
    setErr('');
    api
      .chainBlueprint({ profile_id: profileId, target_item: item, target_rate_per_min: rate, max_stages: stages })
      .then(setRes)
      .catch((e) => { setErr(e.message); setRes(null); });
  }, [profileId, item, rate, stages]);

  return (
    <div className="space-y-4">
      <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Целевой предмет (поиск RU/EN/ID)</label>
          <RecipePicker profileId={profileId} lang={lang} value={item} onChange={setItem} entityType="item" />
        </div>
        <div>
          <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Темп (шт/мин)</label>
          <input type="number" min={10} max={2000} value={rate} onChange={(e) => setRate(Math.max(10, Number(e.target.value) || 60))} className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7]" />
        </div>
        <div>
          <label className="block text-[10.5px] uppercase text-[#6d7e95] mb-1">Глубина этапов ({stages})</label>
          <input type="range" min={1} max={3} value={stages} onChange={(e) => setStages(Number(e.target.value))} className="w-full mt-2 accent-[#e59a24]" />
        </div>
      </Card>
      {err && <div className="rounded-md border border-rose-500/40 bg-rose-500/12 p-3 text-[12px] text-rose-200">{err}</div>}
      {res && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13px] font-semibold text-[#edf2f7]">{res.label}</div>
            <Button variant="primary" size="sm" onClick={async () => { await navigator.clipboard.writeText(res.blueprint_string); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Скопировано!' : 'Копировать блок'}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {res.stages.map((s: any) => (
              <span key={s.recipe_id} className="px-2.5 py-1 rounded bg-[#0f141b] border border-[#232c3a] text-[11.5px] font-mono-tech text-amber-300">
                {s.count}× {s.machine_name_ru} ({s.recipe_name_ru}, {s.rate_per_min}/м)
              </span>
            ))}
          </div>
          <BlueprintCanvasViewer width={res.width} height={res.height} entities={res.preview_entities} className="h-[380px]" />
        </Card>
      )}
    </div>
  );
}

function CustomBlueprintUpgraderPanel({
  profileId,
  initialSeed,
  onSaved,
}: {
  profileId: string;
  initialSeed: { title: string; bp: string } | null;
  onSaved: () => void;
}) {
  const [bpString, setBpString] = React.useState(initialSeed?.bp || '');
  const [title, setTitle] = React.useState(initialSeed?.title || '');
  const [beltTier, setBeltTier] = React.useState('');
  const [asmTier, setAsmTier] = React.useState('');
  const [furnaceTier, setFurnaceTier] = React.useState('');
  const [inserterTier, setInserterTier] = React.useState('');
  const [result, setResult] = React.useState('');
  const [comparison, setComparison] = React.useState<any>(null);
  const [compat, setCompat] = React.useState<any>(null);
  const [plannerStr, setPlannerStr] = React.useState('');
  const [preview, setPreview] = React.useState<any>(null);
  const [msg, setMsg] = React.useState('');
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (initialSeed) {
      setTitle(initialSeed.title);
      setBpString(initialSeed.bp);
      setResult('');
      setComparison(null);
      setPlannerStr('');
    }
  }, [initialSeed]);

  // Live Canvas preview + #5 Offline Profile Compatibility check
  const activeStr = (result || bpString).trim();
  React.useEffect(() => {
    if (!activeStr.startsWith('0eN')) {
      setPreview(null);
      setCompat(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .previewBlueprintString(activeStr, profileId, 0)
        .then((res) => { if (!cancelled) setPreview(res); })
        .catch(() => { if (!cancelled) setPreview(null); });
      api
        .checkBlueprintCompatibility(activeStr, profileId)
        .then((res) => { if (!cancelled) setCompat(res); })
        .catch(() => { if (!cancelled) setCompat(null); });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeStr, profileId]);

  const handleUpgrade = async () => {
    setMsg('');
    try {
      const res = await api.upgradeBlueprint({
        profile_id: profileId,
        blueprint_string: bpString,
        belt_tier: beltTier || undefined,
        assembler_tier: asmTier || undefined,
        furnace_tier: furnaceTier || undefined,
        inserter_tier: inserterTier || undefined,
      });
      setResult(res.blueprint_string);
      setComparison(res.comparison || null);
      setMsg(`Заменено объектов: ${res.replaced_count}. Сравнение и превью обновлены ниже.`);
    } catch (e: any) {
      setMsg(`Ошибка: ${e.message}`);
    }
  };

  const handleGenerateUpgradePlanner = async () => {
    setMsg('');
    try {
      const res = await api.generateUpgradePlanner({
        belt_tier: beltTier || undefined,
        assembler_tier: asmTier || undefined,
        furnace_tier: furnaceTier || undefined,
        inserter_tier: inserterTier || undefined,
        label: title ? `[FKA] Апгрейд: ${title}` : '[FKA] Планировщик улучшений',
      });
      setPlannerStr(res.blueprint_string);
      await navigator.clipboard.writeText(res.blueprint_string);
      setMsg(`Сгенерирован upgrade-planner (${res.mapper_count} правил) и скопирован в буфер обмена!`);
    } catch (e: any) {
      setMsg(`Ошибка: ${e.message}`);
    }
  };

  const handleSave = async () => {
    const str = result || bpString;
    if (!str.trim()) return;
    try {
      const res = await api.saveCustomBlueprint({ title: title || 'Мой чертёж', blueprint_string: str, category: 'custom' });
      setMsg(`Чертёж сохранён в оффлайн-библиотеку (id: ${res.id}).`);
      setTimeout(onSaved, 700);
    } catch (e: any) {
      setMsg(`Ошибка: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3.5">
        <div className="text-[13px] font-semibold text-[#edf2f7]">
          Импорт, замена тиров, живое превью и сохранение чертежа (0eN...)
        </div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Название чертежа (для сохранения в библиотеку)"
          className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7]"
        />
        <textarea
          value={bpString}
          onChange={(e) => {
            setBpString(e.target.value);
            setResult('');
          }}
          placeholder="Вставьте строку чертежа Factorio (начинается с 0eN...) или нажмите «Тиры» на любой карточке в библиотеке..."
          className="w-full min-h-[96px] p-3 rounded-md border border-[#2c384a] bg-[#0b0e13] font-mono-tech text-[11px] text-emerald-300 outline-none"
        />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <select value={beltTier} onChange={(e) => setBeltTier(e.target.value)} className="h-9 px-2.5 rounded border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#edf2f7]">
            <option value="">Ленты: не менять</option>
            <option value="transport-belt">→ Жёлтые (15/с)</option>
            <option value="fast-transport-belt">→ Красные (30/с)</option>
            <option value="express-transport-belt">→ Синие (45/с)</option>
            <option value="turbo-transport-belt">→ Зелёные (60/с)</option>
          </select>
          <select value={asmTier} onChange={(e) => setAsmTier(e.target.value)} className="h-9 px-2.5 rounded border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#edf2f7]">
            <option value="">Автоматы: не менять</option>
            <option value="assembling-machine-1">→ Автомат 1</option>
            <option value="assembling-machine-2">→ Автомат 2</option>
            <option value="assembling-machine-3">→ Автомат 3</option>
          </select>
          <select value={furnaceTier} onChange={(e) => setFurnaceTier(e.target.value)} className="h-9 px-2.5 rounded border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#edf2f7]">
            <option value="">Печи: не менять</option>
            <option value="stone-furnace">→ Каменные</option>
            <option value="steel-furnace">→ Стальные</option>
            <option value="electric-furnace">→ Электрические</option>
          </select>
          <select value={inserterTier} onChange={(e) => setInserterTier(e.target.value)} className="h-9 px-2.5 rounded border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#edf2f7]">
            <option value="">Манипуляторы: не менять</option>
            <option value="inserter">→ Обычные</option>
            <option value="fast-inserter">→ Быстрые</option>
            <option value="bulk-inserter">→ Пакетные (Bulk)</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={handleUpgrade} disabled={!bpString.trim()}>
            <ArrowUpCircle className="w-3.5 h-3.5 text-amber-400" />
            Заменить тиры
          </Button>
          <Button variant="secondary" size="sm" onClick={handleGenerateUpgradePlanner}>
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            Upgrade Planner
          </Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={!bpString.trim() && !result}>
            Сохранить в библиотеку
          </Button>
          {(result || bpString) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(result || bpString);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Скопировано!' : 'Копировать'}
            </Button>
          )}
        </div>
        {msg && <div className="text-[12px] font-mono-tech text-emerald-300">{msg}</div>}
        {plannerStr && (
          <div className="space-y-1">
            <div className="text-[10.5px] uppercase tracking-wider text-sky-300">
              Строка Upgrade Planner для ботов Factorio (уже скопирована):
            </div>
            <textarea readOnly value={plannerStr} className="w-full min-h-[60px] p-2.5 rounded border border-sky-500/35 bg-[#0b0e13] font-mono-tech text-[11px] text-sky-300" />
          </div>
        )}
      </Card>

      {/* #4 Before / After Tier Comparison */}
      {comparison && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatTile
            label="Мощность (До → После)"
            value={`${formatWatts(comparison.before.total_watts)} → ${formatWatts(comparison.after.total_watts)}`}
            hint={`${comparison.power_delta_pct >= 0 ? '+' : ''}${comparison.power_delta_pct}%`}
            accent={comparison.power_delta_pct <= 0 ? 'emerald' : 'amber'}
          />
          <StatTile
            label="Ср. скорость машин"
            value={`${comparison.before.avg_machine_speed}× → ${comparison.after.avg_machine_speed}×`}
            hint={`${comparison.speed_delta_pct >= 0 ? '+' : ''}${comparison.speed_delta_pct}%`}
            accent="cyan"
          />
          <StatTile
            label="Макс. пропускн. лент"
            value={`${comparison.before.max_belt_rate_per_sec}/с → ${comparison.after.max_belt_rate_per_sec}/с`}
            accent="violet"
          />
        </div>
      )}

      {/* #5 Offline Profile Compatibility */}
      {compat && (
        <Card className={`p-3.5 border ${compat.compatible ? 'border-emerald-500/35 bg-emerald-500/8' : 'border-amber-500/40 bg-amber-500/8'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className={`font-semibold ${compat.compatible ? 'text-emerald-300' : 'text-amber-200'}`}>
              {compat.compatible
                ? `Совместимость с профилем «${compat.profile_id}»: 100% (все объекты и рецепты найдены)`
                : `Совместимость с профилем «${compat.profile_id}»: ${compat.compatibility_pct}%`}
            </span>
            <span className="font-mono-tech text-[11px] text-[#8c9bb0]">
              Проверено: {compat.checked_entities} об., {compat.checked_recipes} рец.
            </span>
          </div>
          {!compat.compatible && (
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-mono-tech">
              {compat.missing_entities.map((m: any) => (
                <span key={m.name} className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-200">
                  нет объекта: {m.name}×{m.count}
                </span>
              ))}
              {compat.missing_recipes.map((m: any) => (
                <span key={m.name} className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                  нет рецепта: {m.name}×{m.count}
                </span>
              ))}
            </div>
          )}
        </Card>
      )}

      {preview && (
        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-semibold text-[#edf2f7]">
              Живое превью: {preview.label}
            </span>
            <span className="font-mono-tech text-[11px] text-emerald-300">
              v{preview.factorio_version} · {preview.width}×{preview.height} · {preview.entity_count} об.
            </span>
          </div>
          <BlueprintCanvasViewer
            width={preview.width}
            height={preview.height}
            entities={preview.entities}
            tiles={preview.tiles}
            className="h-[360px]"
          />
        </Card>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}
