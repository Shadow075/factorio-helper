import React from 'react';
import { Search } from 'lucide-react';
import { api } from '../api/client';
import type { Lang, SearchHit } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from './EntityIcon';
import { ModBadge } from './ui';

/**
 * Searchable Factorio recipe/item picker with real icons & Russian/English FTS5 autocomplete.
 */
export function RecipePicker({
  profileId,
  lang,
  value,
  onChange,
  entityType = 'recipe',
  placeholder,
}: {
  profileId: string;
  lang: Lang;
  value: string;
  onChange: (id: string) => void;
  entityType?: 'recipe' | 'item';
  placeholder?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState(value);
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setQuery(value);
  }, [value]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(() => {
      api.search(profileId, query, entityType, 18).then((res) => {
        if (!cancelled) setHits(res);
      });
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, query, profileId, entityType]);

  React.useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className="relative" ref={wrapRef}>
      <div className="flex items-center gap-2 h-9 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] focus-within:border-[#e59a24]/60">
        <Search className="w-3.5 h-3.5 text-[#e59a24] shrink-0" />
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim()) {
              onChange(query.trim());
              setOpen(false);
            }
          }}
          placeholder={placeholder || (lang === 'ru' ? 'Поиск рецепта (RU/EN/ID)...' : 'Search recipe...')}
          className="flex-1 min-w-0 bg-transparent text-[12.5px] font-mono-tech text-[#edf2f7] outline-none placeholder-[#5f6f85]"
        />
      </div>

      {open && hits.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 max-h-[260px] overflow-y-auto rounded-lg border border-[#324054] bg-[#12171f] shadow-2xl p-1">
          {hits.map((h) => (
            <button
              key={`${h.entity_type}:${h.id}`}
              type="button"
              onClick={() => {
                setQuery(h.id);
                onChange(h.id);
                setOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-[#1b2432] text-left cursor-pointer"
            >
              <EntityIcon icon={h.icon} type={h.entity_type} size={22} alt={h.id} />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] text-[#edf2f7] truncate">{pickName(h, lang)}</div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[#6c7d94]">
                  <span className="truncate">{h.id}</span>
                  <ModBadge mod={h.source_mod} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
