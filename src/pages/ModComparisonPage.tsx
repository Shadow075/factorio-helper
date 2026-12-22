import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang, Profile, ProfileDiff } from '../types/knowledge';
import { Card, SectionHeader, StatTile } from '../components/ui';

export function ModComparisonPage({
  profiles,
  lang,
  onOpenEntity,
}: {
  profiles: Profile[];
  lang: Lang;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [leftId, setLeftId] = React.useState(profiles[0]?.id || 'vanilla-2-1');
  const [rightId, setRightId] = React.useState(profiles[1]?.id || profiles[0]?.id || 'installed-modpack');
  const [diff, setDiff] = React.useState<ProfileDiff | null>(null);

  React.useEffect(() => {
    if (!leftId || !rightId) return;
    api.compare(leftId, rightId).then(setDiff).catch(() => setDiff(null));
  }, [leftId, rightId]);

  return (
    <div className="space-y-4 max-w-[1320px]">
      <SectionHeader
        title="Mod Comparison"
        subtitle={lang === 'ru' ? 'Структурное сравнение двух профилей сборок: новые, удалённые и изменённые объекты' : 'Structural diff between two mod profiles: added, removed, and modified entities'}
      />

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <select
          value={leftId}
          onChange={(e) => setLeftId(e.target.value)}
          className="h-9 flex-1 min-w-[220px] px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <ArrowLeftRight className="w-4 h-4 text-[#e59a24]" />
        <select
          value={rightId}
          onChange={(e) => setRightId(e.target.value)}
          className="h-9 flex-1 min-w-[220px] px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </Card>

      {diff && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatTile label="Новые предметы" value={`+${diff.added_items.length}`} accent="emerald" />
            <StatTile label="Удалено предм." value={`-${diff.removed_items.length}`} accent="slate" />
            <StatTile label="Новые рецепты" value={`+${diff.added_recipes.length}`} accent="amber" />
            <StatTile label="Измен. рецепты" value={diff.changed_recipes.length} accent="amber" />
            <StatTile label="Новые технологии" value={`+${diff.added_techs.length}`} accent="violet" />
            <StatTile label="Новые здания" value={`+${diff.added_buildings.length}`} accent="cyan" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <DiffBucket title={`Новые предметы (+${diff.added_items.length})`} items={diff.added_items} color="text-emerald-300" onClick={(id) => onOpenEntity('item', id)} />
            <DiffBucket title={`Новые рецепты (+${diff.added_recipes.length})`} items={diff.added_recipes} color="text-amber-300" onClick={(id) => onOpenEntity('recipe', id)} />
            <DiffBucket title={`Новые технологии (+${diff.added_techs.length})`} items={diff.added_techs} color="text-violet-300" onClick={(id) => onOpenEntity('technology', id)} />
            <DiffBucket title={`Новые здания (+${diff.added_buildings.length})`} items={diff.added_buildings} color="text-sky-300" onClick={(id) => onOpenEntity('building', id)} />
          </div>

          {diff.changed_recipes.length > 0 && (
            <Card className="p-4">
              <div className="text-[12px] font-semibold text-amber-300 mb-3">
                Изменённые рецепты ({diff.changed_recipes.length})
              </div>
              <div className="space-y-2">
                {diff.changed_recipes.slice(0, 20).map((cr) => (
                  <div key={cr.id} className="rounded border border-amber-500/25 bg-[#0f141b] p-3 text-[11.5px] font-mono-tech">
                    <div className="text-[#edf2f7] font-semibold">{cr.id} ({cr.left_source} → {cr.right_source})</div>
                    <div className="text-rose-300/90 mt-1">
                      - {cr.left_energy}s: {cr.left_ingredients.map((i) => `${i.amount}×${i.name}`).join(' + ')}
                    </div>
                    <div className="text-emerald-300/90">
                      + {cr.right_energy}s: {cr.right_ingredients.map((i) => `${i.amount}×${i.name}`).join(' + ')}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {diff.mod_changes.length > 0 && (
            <Card className="p-4">
              <div className="text-[12px] font-semibold text-[#e6edf5] mb-2.5">Изменения состава модов</div>
              <div className="flex flex-wrap gap-2">
                {diff.mod_changes.map((mc) => (
                  <span key={mc.name} className="px-2 py-1 rounded border border-[#2c384a] bg-[#0f141b] text-[11px] font-mono-tech text-[#cbd5e1]">
                    <span className={mc.change === 'added' ? 'text-emerald-400' : mc.change === 'removed' ? 'text-rose-400' : 'text-amber-400'}>
                      [{mc.change}]
                    </span>{' '}
                    {mc.name} {mc.right_version || mc.left_version}
                  </span>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function DiffBucket({
  title,
  items,
  color,
  onClick,
}: {
  title: string;
  items: string[];
  color: string;
  onClick: (id: string) => void;
}) {
  return (
    <Card className="p-4">
      <div className={`text-[12px] font-semibold mb-2 ${color}`}>{title}</div>
      {items.length === 0 ? (
        <div className="text-[12px] text-[#66758a]">Нет различий</div>
      ) : (
        <div className="flex flex-wrap gap-1.5 max-h-[220px] overflow-y-auto pr-1">
          {items.slice(0, 120).map((id) => (
            <button
              key={id}
              onClick={() => onClick(id)}
              className="px-2 py-0.5 rounded bg-[#0f141b] border border-[#232c3a] hover:border-[#3e506a] text-[11px] font-mono-tech text-[#d5deea] cursor-pointer"
            >
              {id}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
