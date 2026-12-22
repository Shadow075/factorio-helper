import React from 'react';
import { Cpu, Clock, FlaskConical, Search, X } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, StatTile } from '../components/ui';

export function TechTreePage({
  profileId,
  lang,
  onOpenEntity,
}: {
  profileId: string;
  lang: Lang;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [target, setTarget] = React.useState('');
  const [science, setScience] = React.useState('');
  const [searchText, setSearchText] = React.useState('');
  const [tree, setTree] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .techTree(profileId, target, science)
      .then((res) => {
        if (!cancelled) setTree(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, target, science]);

  const byDepth = React.useMemo(() => {
    const map = new Map<number, any[]>();
    const q = searchText.trim().toLowerCase();
    for (const n of tree?.nodes || []) {
      if (q && !n.id.toLowerCase().includes(q) && !n.name_ru.toLowerCase().includes(q) && !n.name_en.toLowerCase().includes(q)) continue;
      const list = map.get(n.depth) || [];
      list.push(n);
      map.set(n.depth, list);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [tree, searchText]);

  return (
    <div className="space-y-4 max-w-[1380px]">
      <SectionHeader
        title={lang === 'ru' ? 'Дерево технологий и путь исследования' : 'Technology Tree & Path'}
        subtitle={
          lang === 'ru'
            ? 'Выберите целевую технологию, чтобы увидеть минимальный путь, суммарные научные пакеты и время'
            : 'Pick a target technology to compute the minimal prerequisite path, science packs, and research time'
        }
        actions={
          target && (
            <Button variant="secondary" size="sm" onClick={() => setTarget('')}>
              <X className="w-3.5 h-3.5" />
              Сбросить путь
            </Button>
          )
        }
      />

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#e59a24]" />
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={lang === 'ru' ? 'Фильтр технологий...' : 'Filter technologies...'}
            className="flex-1 bg-transparent text-[12.5px] text-[#edf2f7] outline-none"
          />
        </div>
        <select
          value={science}
          onChange={(e) => { setScience(e.target.value); setTarget(''); }}
          className="h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#edf2f7] outline-none"
        >
          <option value="">{lang === 'ru' ? 'Все научные пакеты' : 'All science packs'}</option>
          {(tree?.science_packs || []).map((sp: string) => (
            <option key={sp} value={sp}>{sp}</option>
          ))}
        </select>
        {['rocket-silo', 'nuclear-power', 'advanced-oil-processing', 'logistic-system', 'kovarex-enrichment-process'].map((preset) => (
          <button
            key={preset}
            onClick={() => setTarget(preset)}
            className={`px-2 py-1 rounded text-[11px] font-mono-tech border cursor-pointer ${
              target === preset ? 'border-violet-500/50 bg-violet-500/15 text-violet-200' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
            }`}
          >
            {preset}
          </button>
        ))}
      </Card>

      {tree?.path_summary && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <StatTile label="Цель исследования" value={tree.path_summary.target_name_ru} hint={tree.path_summary.target_tech} accent="violet" />
            <StatTile label="Технологий на пути" value={tree.path_summary.techs_required} accent="amber" />
            <StatTile
              label="Суммарное время (1 лаб.)"
              value={`${(tree.path_summary.total_time_sec / 60).toFixed(1)} мин`}
              hint={`${tree.path_summary.total_time_sec} с`}
              accent="cyan"
            />
          </div>
          <Card className="p-3.5 flex flex-wrap items-center gap-2">
            <FlaskConical className="w-4 h-4 text-sky-400 mr-1" />
            <span className="text-[11.5px] text-[#8c9bb0] mr-1">Всего колб:</span>
            {Object.entries(tree.path_summary.total_science_packs).map(([pack, amt]) => (
              <span key={pack} className="px-2 py-0.5 rounded bg-[#0f141b] border border-[#232c3a] text-[11.5px] font-mono-tech text-sky-300">
                {pack}: <b>{String(amt)}</b>
              </span>
            ))}
          </Card>
        </div>
      )}

      {loading && <div className="py-10 text-center text-[#7c8ca3]">Построение дерева...</div>}

      {/* Layered Tech Tiers */}
      <div className="space-y-3">
        {byDepth.map(([depth, nodes]) => (
          <Card key={depth} className="p-3.5">
            <div className="text-[10.5px] font-mono-tech uppercase tracking-wider text-[#6d7e95] mb-2.5">
              Уровень {depth} · {nodes.length} технологий
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {nodes.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start gap-2.5 p-2 rounded-md border transition-colors ${
                    n.id === target
                      ? 'border-violet-500/60 bg-violet-500/12'
                      : 'border-[#232c3a] bg-[#0f141b] hover:border-[#3b4c63]'
                  }`}
                >
                  <button onClick={() => onOpenEntity('technology', n.id)} className="shrink-0 cursor-pointer">
                    <EntityIcon icon={n.icon} type="technology" size={30} alt={n.id} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => onOpenEntity('technology', n.id)}
                      className="text-[12px] font-medium text-[#edf2f7] truncate block text-left w-full hover:text-amber-300 cursor-pointer"
                    >
                      {pickName(n, lang)}
                    </button>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <ModBadge mod={n.source_mod} />
                      {n.unit?.count && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-tech text-violet-300">
                          <Clock className="w-2.5 h-2.5" />
                          {n.unit.count}×{n.unit.time}s
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => setTarget(n.id)}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono-tech text-[#e59a24] hover:underline cursor-pointer"
                    >
                      <Cpu className="w-2.5 h-2.5" />
                      Путь до сюда
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
