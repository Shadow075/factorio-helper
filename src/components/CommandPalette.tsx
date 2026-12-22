import React from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../api/client';
import type { EntityType, Lang, SearchHit } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from './EntityIcon';
import { ModBadge, TypeBadge } from './ui';

export function CommandPalette({
  open,
  onClose,
  profileId,
  lang,
  onSelectEntity,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  lang: Lang;
  onSelectEntity: (type: EntityType, id: string) => void;
}) {
  const [query, setQuery] = React.useState('');
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  React.useEffect(() => {
    if (!open || !profileId) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(profileId, query, 'all', 24);
        if (!cancelled) setHits(res);
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, profileId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/70 backdrop-blur-[2px] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] rounded-xl border border-[#324054] bg-[#12171f] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-[#232c3a]">
          <Search className="w-4 h-4 text-[#e59a24] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === 'ru' ? 'Поиск по базе Factorio (FTS5, синонимы, опечатки)...' : 'Search Factorio KB (FTS5, synonyms, typos)...'}
            className="flex-1 bg-transparent text-[14px] text-[#edf2f7] placeholder-[#617187] outline-none"
          />
          <button onClick={onClose} className="text-[#6c7d94] hover:text-[#e6edf5] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-2">
          {loading && (
            <div className="px-3 py-6 text-center text-[12px] text-[#6d7e95]">
              {lang === 'ru' ? 'Поиск...' : 'Searching...'}
            </div>
          )}
          {!loading && hits.length === 0 && (
            <div className="px-3 py-6 text-center text-[12px] text-[#6d7e95]">
              {lang === 'ru' ? 'Ничего не найдено' : 'No results found'}
            </div>
          )}
          {!loading &&
            hits.map((h) => (
              <button
                key={`${h.entity_type}:${h.id}`}
                onClick={() => {
                  onSelectEntity(h.entity_type, h.id);
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-[#1b2432] text-left transition-colors cursor-pointer"
              >
                <EntityIcon icon={h.icon} type={h.entity_type} size={30} alt={h.id} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-[#edf2f7] truncate">
                      {pickName(h, lang)}
                    </span>
                    <TypeBadge type={h.entity_type} />
                    <ModBadge mod={h.source_mod} />
                  </div>
                  <div className="text-[11px] font-mono-tech text-[#6c7d94] truncate">
                    {h.id} · {h.match_reason}
                  </div>
                </div>
              </button>
            ))}
        </div>

        <div className="px-4 py-2 border-t border-[#232c3a] bg-[#0e1218] flex items-center justify-between text-[11px] text-[#64748b]">
          <span>SQLite FTS5 · Offline Ready</span>
          <span>ESC {lang === 'ru' ? 'закрыть' : 'close'}</span>
        </div>
      </div>
    </div>
  );
}
