import React from 'react';
import { Search } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang } from '../types/knowledge';
import { TYPE_LABELS, pickName } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Card, ModBadge, SectionHeader } from '../components/ui';

export function CatalogPage({
  type,
  profileId,
  lang,
  onOpenEntity,
}: {
  type: EntityType;
  profileId: string;
  lang: Lang;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [items, setItems] = React.useState<any[]>([]);
  const [mods, setMods] = React.useState<string[]>([]);
  const [q, setQ] = React.useState('');
  const [modFilter, setModFilter] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .catalog(profileId, type, q, modFilter)
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setMods(res.mods);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, type, q, modFilter]);

  return (
    <div className="space-y-4 max-w-[1360px]">
      <SectionHeader
        title={TYPE_LABELS[type][lang]}
        subtitle={`${items.length} ${lang === 'ru' ? 'записей в активном профиле' : 'entries in active profile'}`}
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 h-8 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14]">
              <Search className="w-3.5 h-3.5 text-[#7a8ba3]" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={lang === 'ru' ? 'Фильтр...' : 'Filter...'}
                className="w-[180px] bg-transparent text-[12px] text-[#e6edf5] outline-none placeholder-[#5f6f85]"
              />
            </div>
            <select
              value={modFilter}
              onChange={(e) => setModFilter(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#e6edf5] outline-none"
            >
              <option value="">{lang === 'ru' ? 'Все моды' : 'All mods'}</option>
              {mods.map((m) => (
                <option key={m} value={m}>
                  {m === 'base' ? 'vanilla (base)' : m}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {loading ? (
        <div className="py-12 text-center text-[#7a8ba3]">{lang === 'ru' ? 'Загрузка каталога...' : 'Loading catalog...'}</div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232c3a] bg-[#0f141b] text-[10.5px] uppercase tracking-wider text-[#6d7e95]">
                  <th className="py-2.5 px-4">{lang === 'ru' ? 'Объект' : 'Entity'}</th>
                  <th className="py-2.5 px-3">{lang === 'ru' ? 'ID' : 'ID'}</th>
                  {type === 'item' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Стек' : 'Stack'}</th>}
                  {type === 'item' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Категория' : 'Category'}</th>}
                  {type === 'recipe' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Ингредиенты → Результат' : 'Ingredients → Output'}</th>}
                  {type === 'recipe' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Время' : 'Time'}</th>}
                  {type === 'technology' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Открывает' : 'Unlocks'}</th>}
                  {type === 'technology' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Стоимость' : 'Cost'}</th>}
                  {type === 'building' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Скорость' : 'Speed'}</th>}
                  {type === 'building' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Энергия' : 'Power'}</th>}
                  {type === 'building' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Категории' : 'Categories'}</th>}
                  {type === 'fluid' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Цвет / Темп.' : 'Color / Temp'}</th>}
                  {type === 'fluid' && <th className="py-2.5 px-3">{lang === 'ru' ? 'Теплоёмкость' : 'Heat Cap.'}</th>}
                  <th className="py-2.5 px-4 text-right">{lang === 'ru' ? 'Источник' : 'Source'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b2330]">
                {items.map((it) => (
                  <tr
                    key={it.id}
                    onClick={() => onOpenEntity(type, it.id)}
                    className="hover:bg-[#17202c] cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-4">
                      <div className="flex items-center gap-2.5">
                        <EntityIcon icon={it.icon} type={type} size={28} alt={it.id} />
                        <span className="text-[12.5px] font-medium text-[#e6edf5]">{pickName(it, lang)}</span>
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono-tech text-[11px] text-[#7c8ca3]">{it.id}</td>
                    {type === 'item' && <td className="py-2 px-3 font-mono-tech text-[12px] text-[#cbd5e1]">{it.stack_size}</td>}
                    {type === 'item' && <td className="py-2 px-3 text-[11.5px] text-[#8c9bb0]">{it.category}</td>}
                    {type === 'recipe' && (
                      <td className="py-2 px-3 font-mono-tech text-[11px] text-[#b8c4d4] max-w-[380px] truncate">
                        {(it.ingredients || []).map((i: any) => `${i.amount}×${i.name}`).join(' + ')} → {(it.results || []).map((r: any) => `${r.amount ?? r.expected_amount}×${r.name}`).join(' + ')}
                      </td>
                    )}
                    {type === 'recipe' && <td className="py-2 px-3 font-mono-tech text-[12px] text-amber-300">{it.energy_required}s</td>}
                    {type === 'technology' && (
                      <td className="py-2 px-3 text-[11.5px] text-[#9aa9be] font-mono-tech">
                        {(it.effects || []).length} {lang === 'ru' ? 'рец.' : 'rec.'}
                      </td>
                    )}
                    {type === 'technology' && (
                      <td className="py-2 px-3 text-[11.5px] text-violet-300 font-mono-tech">
                        {it.unit?.count ? `${it.unit.count}×${it.unit.time}s` : it.research_trigger ? 'Trigger' : '—'}
                      </td>
                    )}
                    {type === 'building' && <td className="py-2 px-3 font-mono-tech text-[12px] text-emerald-300">{it.crafting_speed}×</td>}
                    {type === 'building' && <td className="py-2 px-3 font-mono-tech text-[11.5px] text-[#cbd5e1]">{it.energy_usage || '—'}</td>}
                    <td className="py-2 px-3 text-[11px] text-[#8c9bb0] font-mono-tech truncate max-w-[200px]" hidden={type !== 'building'}>
                      {(it.crafting_categories || []).join(', ') || it.building_type}
                    </td>
                    {type === 'fluid' && (
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2 text-[11.5px] font-mono-tech text-[#b8c4d4]">
                          <span className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0" style={{ backgroundColor: it.base_color || '#38bdf8' }} />
                          {it.default_temperature}°–{it.max_temperature}°C
                        </div>
                      </td>
                    )}
                    {type === 'fluid' && <td className="py-2 px-3 font-mono-tech text-[11.5px] text-sky-300">{it.heat_capacity || '—'}</td>}
                    <td className="py-2 px-4 text-right">
                      <ModBadge mod={it.source_mod} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
