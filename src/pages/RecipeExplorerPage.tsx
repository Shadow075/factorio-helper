import React from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang, ProductionGraph as GraphData } from '../types/knowledge';
import { ProductionGraph } from '../components/ProductionGraph';
import { Button, Card, SectionHeader } from '../components/ui';

const QUICK_ROOTS = [
  'electronic-circuit',
  'advanced-circuit',
  'processing-unit',
  'battery',
  'rocket-part',
  'automation-science-pack',
  'petroleum-gas',
  'iron-plate',
];

export function RecipeExplorerPage({
  profileId,
  lang,
  initialRoot,
  onOpenEntity,
}: {
  profileId: string;
  lang: Lang;
  initialRoot: string;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [rootId, setRootId] = React.useState(initialRoot || 'processing-unit');
  const [direction, setDirection] = React.useState<'upstream' | 'downstream'>('upstream');
  const [depth, setDepth] = React.useState(4);
  const [highlightMod, setHighlightMod] = React.useState('');
  const [overrides, setOverrides] = React.useState<Record<string, string>>({});
  const [graph, setGraph] = React.useState<GraphData | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (initialRoot) setRootId(initialRoot);
  }, [initialRoot]);

  const loadGraph = React.useCallback(async () => {
    setLoading(true);
    try {
      const g = await api.graph({
        profile_id: profileId,
        root_id: rootId,
        direction,
        max_depth: depth,
        recipe_overrides: overrides,
      });
      setGraph(g);
    } finally {
      setLoading(false);
    }
  }, [profileId, rootId, direction, depth, overrides]);

  React.useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  const modsInGraph = React.useMemo(() => {
    if (!graph) return [];
    return [...new Set(graph.nodes.map((n) => n.source_mod))].sort();
  }, [graph]);

  return (
    <div className="space-y-4 max-w-[1400px]">
      <SectionHeader
        title="Recipe Explorer"
        subtitle={lang === 'ru' ? 'Интерактивный граф производственных цепочек с поддержкой циклов и альтернативных рецептов' : 'Interactive production dependency DAG with cycle protection and alternate recipes'}
        actions={
          <Button variant="secondary" size="sm" onClick={loadGraph} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ru' ? 'Обновить' : 'Refresh'}
          </Button>
        }
      />

      <Card className="p-3.5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[#6d7e95]">{lang === 'ru' ? 'Объект' : 'Root'}:</span>
          <input
            value={rootId}
            onChange={(e) => setRootId(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadGraph()}
            className="h-8 w-[190px] px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#edf2f7] outline-none"
          />
        </div>

        <div className="flex rounded-md border border-[#2a3547] bg-[#0c0f14] p-0.5">
          <button
            onClick={() => setDirection('upstream')}
            className={`px-2.5 py-1 rounded text-[11.5px] cursor-pointer ${direction === 'upstream' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
          >
            {lang === 'ru' ? 'Из чего (Upstream)' : 'Upstream'}
          </button>
          <button
            onClick={() => setDirection('downstream')}
            className={`px-2.5 py-1 rounded text-[11.5px] cursor-pointer ${direction === 'downstream' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
          >
            {lang === 'ru' ? 'Где нужен (Downstream)' : 'Downstream'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[#6d7e95]">{lang === 'ru' ? 'Глубина' : 'Depth'}:</span>
          <input type="range" min={1} max={6} value={depth} onChange={(e) => setDepth(Number(e.target.value))} className="accent-[#e59a24]" />
          <span className="font-mono-tech text-[12px] text-[#e6edf5]">{depth}</span>
        </div>

        <select
          value={highlightMod}
          onChange={(e) => setHighlightMod(e.target.value)}
          className="h-8 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#e6edf5] outline-none"
        >
          <option value="">{lang === 'ru' ? 'Подсветка мода: все' : 'Highlight mod: all'}</option>
          {modsInGraph.map((m) => (
            <option key={m} value={m}>
              {m === 'base' ? 'vanilla (base)' : m}
            </option>
          ))}
        </select>

        <div className="w-full flex flex-wrap gap-1.5 pt-2 border-t border-[#1e2633]">
          {QUICK_ROOTS.map((r) => (
            <button
              key={r}
              onClick={() => setRootId(r)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono-tech border cursor-pointer ${
                rootId === r ? 'border-[#e59a24]/50 bg-[#e59a24]/15 text-[#f5b951]' : 'border-[#253042] bg-[#141a23] text-[#8c9bb0] hover:text-[#e6edf5]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </Card>

      {graph && (
        <ProductionGraph
          graph={graph}
          lang={lang}
          highlightMod={highlightMod}
          onNodeClick={onOpenEntity}
        />
      )}

      {/* Alternative Recipe Selectors */}
      {graph && Object.keys(graph.alternative_recipes).length > 0 && (
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-[#7a8ba3] mb-2.5">
            {lang === 'ru' ? 'Альтернативные рецепты в графе' : 'Alternative Recipes in Graph'}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Object.entries(graph.alternative_recipes).slice(0, 9).map(([itemId, recs]) => (
              <div key={itemId} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-[#232c3a] bg-[#0f141b]">
                <span className="text-[11.5px] font-mono-tech text-[#cbd5e1] truncate">{itemId}</span>
                <select
                  value={overrides[itemId] || recs[0]?.id}
                  onChange={(e) => setOverrides((prev) => ({ ...prev, [itemId]: e.target.value }))}
                  className="h-7 px-2 rounded border border-[#2c384a] bg-[#141a23] text-[11px] text-[#e6edf5] outline-none max-w-[160px]"
                >
                  {recs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} ({r.source_mod === 'base' ? 'vanilla' : r.source_mod})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
