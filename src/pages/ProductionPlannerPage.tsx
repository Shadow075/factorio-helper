import React from 'react';
import { Calculator, Zap, Factory, Cpu, AlertTriangle, Plus, FileCode2, Save, Download } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang, PlannerResult } from '../types/knowledge';
import { formatWatts, pickName } from '../i18n';
import { exportPlanCsv, exportPlanMarkdown, exportJson } from '../utils/export';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, StatTile } from '../components/ui';

const PRESETS = ['electronic-circuit', 'advanced-circuit', 'processing-unit', 'battery', 'rocket-part', 'automation-science-pack'];

export function ProductionPlannerPage({
  profileId,
  lang,
  initialItem,
  onOpenEntity,
  onOpenBlueprint,
  onOpenPowerGrid,
  onPlanSaved,
}: {
  profileId: string;
  lang: Lang;
  initialItem: string;
  onOpenEntity: (type: EntityType, id: string) => void;
  onOpenBlueprint?: (recipeId: string, ratePerMin: number) => void;
  onOpenPowerGrid?: (mw: number) => void;
  onPlanSaved?: () => void;
}) {
  const [targetItem, setTargetItem] = React.useState(initialItem || 'processing-unit');
  const [saveMsg, setSaveMsg] = React.useState('');
  const [rate, setRate] = React.useState(30);
  const [speedBonus, setSpeedBonus] = React.useState(0);
  const [prodBonus, setProdBonus] = React.useState(0);
  const [recipeOverrides, setRecipeOverrides] = React.useState<Record<string, string>>({});
  const [buildingOverrides, setBuildingOverrides] = React.useState<Record<string, string>>({});
  const [plan, setPlan] = React.useState<PlannerResult | null>(null);
  const [variants, setVariants] = React.useState<Array<{ label: string; buildings: number; power: number; rawTotal: number }>>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (initialItem) setTargetItem(initialItem);
  }, [initialItem]);

  const calculate = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.plan({
        profile_id: profileId,
        target_item: targetItem,
        target_rate_per_min: rate,
        recipe_overrides: recipeOverrides,
        building_overrides: buildingOverrides,
        speed_bonus: speedBonus / 100,
        productivity_bonus: prodBonus / 100,
      });
      setPlan(res);
    } finally {
      setLoading(false);
    }
  }, [profileId, targetItem, rate, recipeOverrides, buildingOverrides, speedBonus, prodBonus]);

  React.useEffect(() => {
    calculate();
  }, [calculate]);

  const saveVariant = () => {
    if (!plan) return;
    const rawTotal = plan.raw_resources.reduce((acc, r) => acc + r.amount, 0);
    setVariants((prev) => [
      ...prev.slice(-3),
      {
        label: `${plan.target_item} ${plan.target_rate_per_min}/m (SPD +${speedBonus}%, PROD +${prodBonus}%)`,
        buildings: plan.total_buildings,
        power: plan.total_power_watts,
        rawTotal: Number(rawTotal.toFixed(1)),
      },
    ]);
  };

  return (
    <div className="space-y-4 max-w-[1380px]">
      <SectionHeader
        title="Production Planner"
        subtitle={lang === 'ru' ? 'Точный расчёт производственной цепочки, зданий, энергопотребления, бонусов и побочных продуктов' : 'Production chain calculator with speed/productivity bonuses, byproducts, and variant comparison'}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {plan && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={async () => {
                    await api.savePlan({
                      profile_id: profileId,
                      title: `${plan.target_item_name_ru} (${plan.target_rate_per_min}/мин)`,
                      target_item: plan.target_item,
                      target_rate_per_min: plan.target_rate_per_min,
                      plan,
                    });
                    setSaveMsg('План сохранён в раздел «Сохранённые планы».');
                    setTimeout(() => setSaveMsg(''), 3000);
                    onPlanSaved?.();
                  }}
                >
                  <Save className="w-3.5 h-3.5" />
                  Сохранить план
                </Button>
                {onOpenPowerGrid && (
                  <Button variant="secondary" size="sm" onClick={() => onOpenPowerGrid(Math.max(1, plan.total_power_watts / 1e6))}>
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    Запитать ({(plan.total_power_watts / 1e6).toFixed(1)} МВт)
                  </Button>
                )}
                <Button variant="secondary" size="xs" onClick={() => exportPlanMarkdown(plan)}>
                  <Download className="w-3 h-3" />MD
                </Button>
                <Button variant="secondary" size="xs" onClick={() => exportPlanCsv(plan)}>CSV</Button>
                <Button variant="secondary" size="xs" onClick={() => exportJson(`plan-${plan.target_item}.json`, plan)}>JSON</Button>
              </>
            )}
            <Button variant="secondary" size="sm" onClick={saveVariant} disabled={!plan}>
              <Plus className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Вариант' : 'Variant'}
            </Button>
          </div>
        }
      />

      {saveMsg && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12px] text-emerald-200">
          {saveMsg}
        </div>
      )}

      {/* Controls */}
      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Целевой предмет' : 'Target Item'}
            </label>
            <input
              value={targetItem}
              onChange={(e) => setTargetItem(e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#edf2f7] outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? 'Скорость (шт/мин)' : 'Rate (items/min)'}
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
              {lang === 'ru' ? `Бонус скорости (+${speedBonus}%)` : `Speed Bonus (+${speedBonus}%)`}
            </label>
            <input type="range" min={0} max={300} step={10} value={speedBonus} onChange={(e) => setSpeedBonus(Number(e.target.value))} className="w-full mt-2 accent-amber-400" />
          </div>
          <div>
            <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">
              {lang === 'ru' ? `Продуктивность (+${prodBonus}%)` : `Productivity (+${prodBonus}%)`}
            </label>
            <input type="range" min={0} max={100} step={5} value={prodBonus} onChange={(e) => setProdBonus(Number(e.target.value))} className="w-full mt-2 accent-emerald-400" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1e2633]">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => setTargetItem(p)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono-tech border cursor-pointer ${
                targetItem === p ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </Card>

      {loading && !plan && <div className="py-10 text-center text-[#7a8ba3]">Расчёт...</div>}

      {plan && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatTile label={lang === 'ru' ? 'Всего зданий' : 'Total Buildings'} value={plan.total_buildings} accent="emerald" />
            <StatTile label={lang === 'ru' ? 'Потребление энергии' : 'Power Draw'} value={formatWatts(plan.total_power_watts)} accent="amber" />
            <StatTile label={lang === 'ru' ? 'Видов сырья' : 'Raw Inputs'} value={plan.raw_resources.length} accent="cyan" />
            <StatTile label={lang === 'ru' ? 'Требуется технологий' : 'Techs Needed'} value={plan.required_technologies.length} accent="violet" />
          </div>

          {plan.cycles_detected.length > 0 && (
            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 flex items-center gap-2 text-[12px] text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              Циклические зависимости ограничены автоматически: {plan.cycles_detected.join(', ')}
            </div>
          )}

          {/* Steps Table */}
          <Card className="overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#232c3a] bg-[#0f141b] flex items-center gap-2 text-[12px] font-semibold text-[#e6edf5]">
              <Calculator className="w-4 h-4 text-[#e59a24]" />
              {lang === 'ru' ? 'Производственные шаги' : 'Production Steps'} — {plan.target_item_name_ru} ({plan.target_rate_per_min}/мин)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#232c3a] text-[10.5px] uppercase tracking-wider text-[#6d7e95]">
                    <th className="py-2 px-4">{lang === 'ru' ? 'Продукт' : 'Product'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Темп/мин' : 'Rate/m'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Здание' : 'Building'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Кол-во машин' : 'Machines'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Логистика (лента / ман.)' : 'Logistics'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Энергия' : 'Power'}</th>
                    <th className="py-2 px-3">{lang === 'ru' ? 'Рецепт' : 'Recipe'}</th>
                    {onOpenBlueprint && <th className="py-2 px-3 text-right">{lang === 'ru' ? 'Чертёж' : 'BP'}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1b2330]">
                  {plan.steps.map((s) => (
                    <tr key={s.item_id} className="hover:bg-[#161e2a]">
                      <td className="py-2 px-4">
                        <button
                          onClick={() => onOpenEntity('item', s.item_id)}
                          className="flex items-center gap-2 text-left cursor-pointer hover:text-amber-300"
                        >
                          <EntityIcon icon={s.icon} type="item" size={24} alt={s.item_id} />
                          <div>
                            <div className="text-[12.5px] font-medium text-[#e6edf5]">{pickName(s, lang)}</div>
                            <div className="text-[10px] font-mono-tech text-[#6c7d94]">{s.item_id}</div>
                          </div>
                        </button>
                      </td>
                      <td className="py-2 px-3 font-mono-tech text-[12px] text-amber-300">{s.rate_per_min}</td>
                      <td className="py-2 px-3">
                        {s.compatible_buildings.length > 1 ? (
                          <select
                            value={buildingOverrides[s.recipe_id] || s.building_id || ''}
                            onChange={(e) => setBuildingOverrides((prev) => ({ ...prev, [s.recipe_id]: e.target.value }))}
                            className="h-7 px-2 rounded border border-[#2c384a] bg-[#0c0f14] text-[11.5px] text-[#e6edf5] outline-none"
                          >
                            {s.compatible_buildings.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name_ru} ({b.crafting_speed}×)
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[12px] text-[#cbd5e1] flex items-center gap-1.5">
                            <Factory className="w-3.5 h-3.5 text-emerald-400" />
                            {s.building_name_ru}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono-tech text-[12.5px] font-semibold text-emerald-300">
                        {s.buildings_needed}
                      </td>
                      <td className="py-2 px-3 font-mono-tech text-[11px] text-[#cbd5e1]">
                        {(s as any).logistics ? (
                          <div>
                            <div className="text-sky-300">
                              {(s as any).logistics.recommended_belt_count}× {(s as any).logistics.recommended_belt_label}
                            </div>
                            <div className="text-[10px] text-[#7c8ca3]">
                              {(s as any).logistics.inserters_per_machine} ман./машину
                            </div>
                          </div>
                        ) : '—'}
                      </td>
                      <td className="py-2 px-3 font-mono-tech text-[11.5px] text-[#cbd5e1]">
                        <span className="inline-flex items-center gap-1">
                          <Zap className="w-3 h-3 text-amber-400" />
                          {formatWatts(s.power_watts)}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <ModBadge mod={s.source_mod} />
                          {plan.alternative_recipes[s.item_id]?.length > 1 ? (
                            <select
                              value={recipeOverrides[s.item_id] || s.recipe_id}
                              onChange={(e) => setRecipeOverrides((prev) => ({ ...prev, [s.item_id]: e.target.value }))}
                              className="h-7 px-2 rounded border border-[#2c384a] bg-[#0c0f14] text-[11px] font-mono-tech text-[#e6edf5] outline-none"
                            >
                              {plan.alternative_recipes[s.item_id].map((ar) => (
                                <option key={ar.id} value={ar.id}>{ar.id}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-mono-tech text-[11px] text-[#7c8ca3]">{s.recipe_id}</span>
                          )}
                        </div>
                      </td>
                      {onOpenBlueprint && (
                        <td className="py-2 px-3 text-right">
                          <Button variant="ghost" size="xs" onClick={() => onOpenBlueprint(s.recipe_id, Math.ceil(s.rate_per_min))}>
                            <FileCode2 className="w-3.5 h-3.5 text-amber-400" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Raw Resources & Techs & Byproducts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-sky-300 mb-2.5">
                {lang === 'ru' ? 'Необходимое сырьё' : 'Raw Resources'}
              </div>
              <div className="space-y-1.5">
                {plan.raw_resources.map((r) => (
                  <button
                    key={r.name}
                    onClick={() => onOpenEntity(r.type === 'fluid' ? 'fluid' : 'item', r.name)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#0f141b] border border-[#1f2937] hover:border-sky-500/40 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <EntityIcon icon={r.icon} type={r.type === 'fluid' ? 'fluid' : 'item'} size={20} alt={r.name} />
                      <span className="text-[12px] text-[#e2e8f0] truncate">{r.name_ru || r.name}</span>
                    </div>
                    <span className="font-mono-tech text-[12px] text-sky-300">{r.amount}/мин</span>
                  </button>
                ))}
              </div>
            </Card>

            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-amber-300 mb-2.5">
                {lang === 'ru' ? 'Побочные продукты' : 'Byproducts'}
              </div>
              {plan.byproducts.length === 0 ? (
                <div className="text-[12px] text-[#6d7e95]">{lang === 'ru' ? 'Побочных продуктов нет' : 'No byproducts'}</div>
              ) : (
                <div className="space-y-1.5">
                  {plan.byproducts.map((b) => (
                    <div key={b.name} className="flex items-center justify-between px-2 py-1.5 rounded bg-[#0f141b] border border-[#1f2937]">
                      <span className="text-[12px] text-[#e2e8f0]">{b.name_ru || b.name}</span>
                      <span className="font-mono-tech text-[12px] text-amber-300">+{b.amount}/мин</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-violet-300 mb-2.5">
                {lang === 'ru' ? 'Требуемые технологии' : 'Required Technologies'}
              </div>
              {plan.required_technologies.length === 0 ? (
                <div className="text-[12px] text-emerald-300">{lang === 'ru' ? 'Доступно со старта игры' : 'Available from start'}</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {plan.required_technologies.map((t) => (
                    <button
                      key={t}
                      onClick={() => onOpenEntity('technology', t)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#161c28] border border-violet-500/30 text-[11px] font-mono-tech text-violet-200 hover:bg-violet-500/15 cursor-pointer"
                    >
                      <Cpu className="w-3 h-3" />
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Saved Comparison Variants */}
          {variants.length > 0 && (
            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3] mb-2.5">
                {lang === 'ru' ? 'Сравнение сохранённых вариантов' : 'Saved Variant Comparison'}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {variants.map((v, idx) => (
                  <div key={idx} className="rounded border border-[#2a3547] bg-[#0f141b] p-3 space-y-1">
                    <div className="text-[11px] font-mono-tech text-[#e6edf5]">{v.label}</div>
                    <div className="text-[12px] text-emerald-300 font-mono-tech">Зданий: {v.buildings}</div>
                    <div className="text-[12px] text-amber-300 font-mono-tech">Энергия: {formatWatts(v.power)}</div>
                    <div className="text-[12px] text-sky-300 font-mono-tech">Сырьё: {v.rawTotal}/мин</div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
