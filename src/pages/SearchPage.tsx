import React from 'react';
import { Search, Filter, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang, SearchHit } from '../types/knowledge';
import { TYPE_LABELS, pickName } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, TypeBadge } from '../components/ui';

const REVERSE_PRESETS = [
  { mode: 'uses_ingredient', value: 'iron-plate', ru: 'Что можно сделать из железа?', en: 'Made from iron plate?' },
  { mode: 'uses_ingredient', value: 'copper-plate', ru: 'Где используется медь?', en: 'Where is copper used?' },
  { mode: 'produces_item', value: 'plastic-bar', ru: 'Рецепты пластика', en: 'Recipes producing plastic' },
  { mode: 'uses_ingredient', value: 'sulfuric-acid', ru: 'Требуют серную кислоту', en: 'Require sulfuric acid' },
  { mode: 'buildings_by_energy', value: 'electric', ru: 'Здания на электричестве', en: 'Electric buildings' },
  { mode: 'without_oil', value: '', ru: 'Без нефтепереработки', en: 'Without oil processing' },
];

export function SearchPage({
  profileId,
  lang,
  onOpenEntity,
}: {
  profileId: string;
  lang: Lang;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [tab, setTab] = React.useState<'fts' | 'reverse'>('fts');
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [revMode, setRevMode] = React.useState('uses_ingredient');
  const [revValue, setRevValue] = React.useState('iron-plate');
  const [results, setResults] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);

  const runFts = React.useCallback(async () => {
    setLoading(true);
    try {
      const hits = await api.search(profileId, query, filter, 80);
      setResults(hits);
    } finally {
      setLoading(false);
    }
  }, [profileId, query, filter]);

  const runReverse = React.useCallback(async (mode = revMode, value = revValue) => {
    setLoading(true);
    try {
      const hits = await api.reverseSearch(profileId, mode, value);
      setResults(hits);
    } finally {
      setLoading(false);
    }
  }, [profileId, revMode, revValue]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (tab === 'fts') runFts();
      else runReverse();
    }, 120);
    return () => clearTimeout(timer);
  }, [tab, query, filter, revMode, revValue, profileId, runFts, runReverse]);

  return (
    <div className="space-y-4 max-w-[1280px]">
      <SectionHeader
        title={lang === 'ru' ? 'Поиск и Reverse Search' : 'Search & Reverse Search'}
        subtitle={lang === 'ru' ? 'Оффлайн-поиск SQLite FTS5 с синонимами, опечатками и обратными связями' : 'Offline SQLite FTS5 search with synonyms, typo tolerance, and reverse queries'}
        actions={
          <div className="flex rounded-md border border-[#2a3547] bg-[#0f141b] p-0.5">
            <button
              onClick={() => setTab('fts')}
              className={`px-3 py-1 rounded text-[12px] cursor-pointer ${tab === 'fts' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
            >
              {lang === 'ru' ? 'Универсальный поиск' : 'Universal Search'}
            </button>
            <button
              onClick={() => setTab('reverse')}
              className={`px-3 py-1 rounded text-[12px] cursor-pointer ${tab === 'reverse' ? 'bg-[#e59a24]/18 text-[#f5b951]' : 'text-[#8c9bb0]'}`}
            >
              Reverse Search
            </button>
          </div>
        }
      />

      {tab === 'fts' ? (
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2.5 h-10 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] focus-within:border-[#e59a24]/60">
            <Search className="w-4 h-4 text-[#e59a24]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'ru' ? 'Например: зелёная схема, battery, processing-unit, серная кислота, опечатки...' : 'e.g. green circuit, battery, sulfuric acid, IDs...'}
              className="flex-1 bg-transparent text-[13.5px] text-[#edf2f7] outline-none placeholder-[#607087]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#687990] mr-1" />
            {['all', 'item', 'recipe', 'technology', 'building', 'fluid', 'mod'].map((t) => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                className={`px-2.5 py-1 rounded-md border text-[11.5px] cursor-pointer transition-colors ${
                  filter === t
                    ? 'bg-[#e59a24]/15 border-[#e59a24]/45 text-[#f5b951]'
                    : 'bg-[#161d27] border-[#253042] text-[#8e9fb6] hover:text-[#e6edf5]'
                }`}
              >
                {TYPE_LABELS[t][lang]}
              </button>
            ))}
          </div>
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {REVERSE_PRESETS.map((p) => (
              <button
                key={`${p.mode}:${p.value}`}
                onClick={() => {
                  setRevMode(p.mode);
                  setRevValue(p.value);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2b3749] bg-[#161d27] hover:border-amber-500/40 text-[11.5px] text-[#d5dfec] cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                {p[lang]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={revMode}
              onChange={(e) => setRevMode(e.target.value)}
              className="h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
            >
              <option value="uses_ingredient">{lang === 'ru' ? 'Рецепты, использующие ингредиент' : 'Recipes using ingredient'}</option>
              <option value="produces_item">{lang === 'ru' ? 'Рецепты, производящие предмет' : 'Recipes producing item'}</option>
              <option value="buildings_by_energy">{lang === 'ru' ? 'Здания по типу энергии' : 'Buildings by energy source'}</option>
              <option value="without_oil">{lang === 'ru' ? 'Производство без нефти' : 'Oil-free recipes'}</option>
              <option value="unlocked_by_tech">{lang === 'ru' ? 'Открывается технологией' : 'Unlocked by technology'}</option>
              <option value="by_mod">{lang === 'ru' ? 'Объекты конкретного мода' : 'Entities from mod'}</option>
            </select>
            {revMode !== 'without_oil' && (
              <input
                value={revValue}
                onChange={(e) => setRevValue(e.target.value)}
                placeholder="iron-plate / electric / Krastorio2..."
                className="h-9 flex-1 min-w-[200px] px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#e6edf5] outline-none"
              />
            )}
            <Button variant="primary" size="sm" onClick={() => runReverse()}>
              {lang === 'ru' ? 'Выполнить' : 'Run Query'}
            </Button>
          </div>
        </Card>
      )}

      {/* Results */}
      <div className="text-[11.5px] text-[#7a8ba3] font-mono-tech">
        {loading ? (lang === 'ru' ? 'Выполняется поиск...' : 'Searching...') : `${results.length} ${lang === 'ru' ? 'результатов' : 'results'}`}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {results.map((hit) => (
          <button
            key={`${hit.entity_type}:${hit.id}`}
            onClick={() => onOpenEntity(hit.entity_type, hit.id)}
            className="flex items-start gap-3 p-3 rounded-lg border border-[#232c3a] bg-[#12171f] hover:border-[#3c4d66] hover:bg-[#161d27] text-left transition-colors cursor-pointer"
          >
            <EntityIcon icon={hit.icon} type={hit.entity_type} size={34} alt={hit.id} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] font-medium text-[#edf2f7] truncate">{pickName(hit, lang)}</span>
                <TypeBadge type={hit.entity_type} />
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10.5px] font-mono-tech text-[#6c7d94] truncate">{hit.id}</span>
                <ModBadge mod={hit.source_mod} />
              </div>
              <div className="text-[11px] text-[#8c9bb0] mt-1 truncate">{hit.match_reason}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
