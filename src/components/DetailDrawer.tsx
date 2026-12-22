import React from 'react';
import { X, GitBranch, Calculator, ArrowRight, Cpu, Factory, AlertTriangle, SlidersHorizontal, Workflow } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from './EntityIcon';
import { Button, ModBadge, TypeBadge } from './ui';

export function DetailDrawer({
  target,
  profileId,
  lang,
  onClose,
  onOpenEntity,
  onOpenInExplorer,
  onOpenInPlanner,
  onOpenInOptimizer,
  onOpenInAutoFactory,
}: {
  target: { type: EntityType; id: string } | null;
  profileId: string;
  lang: Lang;
  onClose: () => void;
  onOpenEntity: (type: EntityType, id: string) => void;
  onOpenInExplorer: (id: string) => void;
  onOpenInPlanner: (id: string) => void;
  onOpenInOptimizer?: (id: string) => void;
  onOpenInAutoFactory?: (id: string) => void;
}) {
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!target || target.type === 'mod') return;
    let cancelled = false;
    setLoading(true);
    api
      .entity(profileId, target.type, target.id)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target, profileId]);

  if (!target) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-[440px] max-w-full border-l border-[#2a3547] bg-[#10151d] shadow-2xl flex flex-col">
      <div className="px-5 py-3.5 border-b border-[#232c3a] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <EntityIcon icon={data?.icon} type={target.type} size={38} alt={target.id} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <TypeBadge type={target.type} />
              {data?.source_mod && <ModBadge mod={data.source_mod} />}
            </div>
            <h2 className="text-[15px] font-semibold text-[#f0f4f8] truncate mt-0.5">
              {data ? pickName(data, lang) : target.id}
            </h2>
            <div className="text-[11px] font-mono-tech text-[#6c7d94] truncate">{target.id}</div>
          </div>
        </div>
        <button onClick={onClose} className="p-1.5 rounded hover:bg-[#1e2734] text-[#8c9bb0] cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {loading && <div className="text-[12px] text-[#7c8ca3]">Загрузка...</div>}
        {!loading && data && (
          <>
            {(data.description_ru || data.description_en) && (
              <p className="text-[12.5px] text-[#b8c4d4] leading-relaxed">
                {lang === 'ru' ? data.description_ru || data.description_en : data.description_en || data.description_ru}
              </p>
            )}

            {(target.type === 'item' || target.type === 'fluid') && (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => onOpenInExplorer(target.id)}>
                  <GitBranch className="w-3.5 h-3.5" />
                  {lang === 'ru' ? 'Граф' : 'Graph'}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onOpenInPlanner(target.id)}>
                  <Calculator className="w-3.5 h-3.5" />
                  {lang === 'ru' ? 'Расчёт' : 'Plan'}
                </Button>
                {onOpenInOptimizer && (
                  <Button variant="secondary" size="sm" onClick={() => onOpenInOptimizer(target.id)}>
                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                    {lang === 'ru' ? 'Как выгоднее?' : 'Optimize'}
                  </Button>
                )}
                {onOpenInAutoFactory && (
                  <Button variant="secondary" size="sm" onClick={() => onOpenInAutoFactory(target.id)}>
                    <Workflow className="w-3.5 h-3.5 text-sky-400" />
                    {lang === 'ru' ? 'Автозавод' : 'Auto-Build'}
                  </Button>
                )}
              </div>
            )}

            {/* Properties Grid */}
            <div className="grid grid-cols-2 gap-2">
              {data.stack_size !== undefined && (
                <PropBox label={lang === 'ru' ? 'Стек' : 'Stack'} value={data.stack_size} />
              )}
              {data.category && <PropBox label={lang === 'ru' ? 'Категория' : 'Category'} value={data.category} />}
              {data.energy_required !== undefined && (
                <PropBox label={lang === 'ru' ? 'Время крафта' : 'Craft Time'} value={`${data.energy_required}s`} />
              )}
              {data.fuel_value && <PropBox label={lang === 'ru' ? 'Топливо' : 'Fuel'} value={data.fuel_value} />}
              {data.crafting_speed !== undefined && (
                <PropBox label={lang === 'ru' ? 'Скорость' : 'Speed'} value={`${data.crafting_speed}×`} />
              )}
              {data.energy_usage && <PropBox label={lang === 'ru' ? 'Энергия' : 'Energy'} value={data.energy_usage} />}
              {data.module_slots > 0 && <PropBox label={lang === 'ru' ? 'Модули' : 'Modules'} value={data.module_slots} />}
              {data.default_temperature !== undefined && (
                <PropBox label={lang === 'ru' ? 'Температура' : 'Temp'} value={`${data.default_temperature}°–${data.max_temperature}°C`} />
              )}
              {data.heat_capacity && (
                <PropBox label={lang === 'ru' ? 'Теплоёмкость' : 'Heat Cap.'} value={data.heat_capacity} />
              )}
              {data.width && data.height && (
                <PropBox label={lang === 'ru' ? 'Размер' : 'Size'} value={`${data.width}×${data.height}`} />
              )}
            </div>

            {data.override_history?.length > 0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2 text-[12px] text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <div className="font-medium">Изменено модификацией</div>
                  <div className="text-amber-300/80 text-[11px] font-mono-tech mt-0.5">
                    Перезаписан модом {data.source_mod} (ранее: {data.override_history.join(', ')})
                  </div>
                </div>
              </div>
            )}

            {/* Recipe Ingredients & Results */}
            {target.type === 'recipe' && (
              <>
                <Section title={lang === 'ru' ? 'Ингредиенты' : 'Ingredients'}>
                  <div className="space-y-1.5">
                    {data.ingredients?.map((i: any) => (
                      <RowLink
                        key={i.name}
                        type={i.type === 'fluid' ? 'fluid' : 'item'}
                        id={i.name}
                        label={`${i.amount}× ${i.name}`}
                        onClick={() => onOpenEntity(i.type === 'fluid' ? 'fluid' : 'item', i.name)}
                      />
                    ))}
                  </div>
                </Section>
                <Section title={lang === 'ru' ? 'Результаты' : 'Results'}>
                  <div className="space-y-1.5">
                    {data.results?.map((r: any) => (
                      <RowLink
                        key={r.name}
                        type={r.type === 'fluid' ? 'fluid' : 'item'}
                        id={r.name}
                        label={`${r.amount ?? r.expected_amount}× ${r.name}${r.probability < 1 ? ` (${(r.probability * 100).toFixed(1)}%)` : ''}`}
                        onClick={() => onOpenEntity(r.type === 'fluid' ? 'fluid' : 'item', r.name)}
                      />
                    ))}
                  </div>
                </Section>
                {data.buildings?.length > 0 && (
                  <Section title={lang === 'ru' ? 'Производственные здания' : 'Crafted In'}>
                    <div className="space-y-1.5">
                      {data.buildings.map((b: any) => (
                        <RowLink
                          key={b.id}
                          type="building"
                          id={b.id}
                          icon={b.icon}
                          label={`${pickName(b, lang)} (${b.crafting_speed}×)`}
                          onClick={() => onOpenEntity('building', b.id)}
                        />
                      ))}
                    </div>
                  </Section>
                )}
                {data.unlocked_by?.length > 0 && (
                  <Section title={lang === 'ru' ? 'Открывается технологией' : 'Unlocked By'}>
                    <div className="space-y-1.5">
                      {data.unlocked_by.map((t: any) => (
                        <RowLink
                          key={t.id}
                          type="technology"
                          id={t.id}
                          icon={t.icon}
                          label={pickName(t, lang)}
                          onClick={() => onOpenEntity('technology', t.id)}
                        />
                      ))}
                    </div>
                  </Section>
                )}
              </>
            )}

            {/* Item / Fluid Produced By & Used In */}
            {data.obtained_by?.length > 0 && (
              <Section title={lang === 'ru' ? `Рецепты получения (${data.obtained_by.length})` : `Obtained From (${data.obtained_by.length})`}>
                <div className="space-y-1.5">
                  {data.obtained_by.map((r: any) => (
                    <RowLink
                      key={r.id}
                      type="recipe"
                      id={r.id}
                      icon={r.icon}
                      mod={r.source_mod}
                      label={`${pickName(r, lang)} · ${r.energy_required}s`}
                      onClick={() => onOpenEntity('recipe', r.id)}
                    />
                  ))}
                </div>
              </Section>
            )}

            {data.used_in?.length > 0 && (
              <Section title={lang === 'ru' ? `Используется в рецептах (${data.used_in.length})` : `Used In Recipes (${data.used_in.length})`}>
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                  {data.used_in.map((r: any) => (
                    <RowLink
                      key={r.id}
                      type="recipe"
                      id={r.id}
                      icon={r.icon}
                      mod={r.source_mod}
                      label={`${pickName(r, lang)} (${r.meta?.amount ?? ''}×)`}
                      onClick={() => onOpenEntity('recipe', r.id)}
                    />
                  ))}
                </div>
              </Section>
            )}

            {data.buildings?.length > 0 && target.type === 'item' && (
              <Section title={lang === 'ru' ? 'Производится в зданиях' : 'Produced In'}>
                <div className="flex flex-wrap gap-1.5">
                  {data.buildings.map((b: any) => (
                    <button
                      key={b.id}
                      onClick={() => onOpenEntity('building', b.id)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#2a3547] bg-[#161d27] hover:border-emerald-500/40 text-[11.5px] text-[#d5deea] cursor-pointer"
                    >
                      <Factory className="w-3 h-3 text-emerald-400" />
                      {pickName(b, lang)}
                    </button>
                  ))}
                </div>
              </Section>
            )}

            {data.technologies?.length > 0 && (
              <Section title={lang === 'ru' ? 'Связанные технологии' : 'Related Technologies'}>
                <div className="flex flex-wrap gap-1.5">
                  {data.technologies.map((t: any) => (
                    <button
                      key={t.id}
                      onClick={() => onOpenEntity('technology', t.id)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#2a3547] bg-[#161d27] hover:border-violet-500/40 text-[11.5px] text-[#d5deea] cursor-pointer"
                    >
                      <Cpu className="w-3 h-3 text-violet-400" />
                      {pickName(t, lang)}
                    </button>
                  ))}
                </div>
              </Section>
            )}

            {/* Technology Unlocks */}
            {target.type === 'technology' && (
              <>
                {data.prerequisites?.length > 0 && (
                  <Section title={lang === 'ru' ? 'Требуемые технологии' : 'Prerequisites'}>
                    <div className="space-y-1.5">
                      {data.prerequisites.map((p: string) => (
                        <RowLink key={p} type="technology" id={p} label={p} onClick={() => onOpenEntity('technology', p)} />
                      ))}
                    </div>
                  </Section>
                )}
                {data.unlocks_recipes?.length > 0 && (
                  <Section title={lang === 'ru' ? 'Открывает рецепты' : 'Unlocks Recipes'}>
                    <div className="space-y-1.5">
                      {data.unlocks_recipes.map((r: any) => (
                        <RowLink
                          key={r.id}
                          type="recipe"
                          id={r.id}
                          icon={r.icon}
                          mod={r.source_mod}
                          label={pickName(r, lang)}
                          onClick={() => onOpenEntity('recipe', r.id)}
                        />
                      ))}
                    </div>
                  </Section>
                )}
              </>
            )}

            {/* Building Capabilities */}
            {target.type === 'building' && data.crafting_categories?.length > 0 && (
              <Section title={lang === 'ru' ? 'Допустимые категории рецептов' : 'Crafting Categories'}>
                <div className="flex flex-wrap gap-1.5">
                  {data.crafting_categories.map((c: string) => (
                    <span key={c} className="px-2 py-0.5 rounded bg-[#18202c] border border-[#2a3547] text-[11px] font-mono-tech text-emerald-300">
                      {c}
                    </span>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function PropBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded border border-[#232c3a] bg-[#141a23] px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wider text-[#687990]">{label}</div>
      <div className="text-[12.5px] font-mono-tech text-[#e6edf5] mt-0.5 truncate">{String(value)}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3] mb-2">{title}</div>
      {children}
    </div>
  );
}

function RowLink({
  type,
  id,
  icon,
  mod,
  label,
  onClick,
}: {
  type: EntityType;
  id: string;
  icon?: string | null;
  mod?: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[#232c3a] bg-[#141a23] hover:border-[#3c4d66] hover:bg-[#1a222f] text-left transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2 min-w-0">
        <EntityIcon icon={icon} type={type} size={22} alt={id} />
        <span className="text-[12px] text-[#e2e8f0] truncate">{label}</span>
        {mod && mod !== 'base' && <ModBadge mod={mod} />}
      </div>
      <ArrowRight className="w-3.5 h-3.5 text-[#5b6c82] shrink-0" />
    </button>
  );
}
