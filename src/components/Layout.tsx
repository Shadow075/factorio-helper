import React from 'react';
import {
  LayoutDashboard, Search, Package, FlaskConical, Cpu, Factory, Droplets,
  GitBranch, Calculator, Puzzle, Layers, ArrowLeftRight, Sparkles, Settings,
  Wifi, WifiOff, Command, Database, FileCode2, SlidersHorizontal, Network, Zap, ClipboardCheck, Workflow,
} from 'lucide-react';
import type { Lang, NavSection, Profile } from '../types/knowledge';
import { NAV_LABELS } from '../i18n';

const NAV_GROUPS: Array<{ title: Record<Lang, string>; items: Array<{ id: NavSection; icon: React.ComponentType<{ className?: string }> }> }> = [
  {
    title: { ru: 'ОБЗОР', en: 'OVERVIEW' },
    items: [
      { id: 'dashboard', icon: LayoutDashboard },
      { id: 'search', icon: Search },
    ],
  },
  {
    title: { ru: 'БАЗА ЗНАНИЙ', en: 'KNOWLEDGE BASE' },
    items: [
      { id: 'items', icon: Package },
      { id: 'recipes', icon: FlaskConical },
      { id: 'technologies', icon: Cpu },
      { id: 'buildings', icon: Factory },
      { id: 'fluids', icon: Droplets },
    ],
  },
  {
    title: { ru: 'АНАЛИЗ', en: 'ANALYSIS' },
    items: [
      { id: 'autofactory', icon: Workflow },
      { id: 'explorer', icon: GitBranch },
      { id: 'techtree', icon: Network },
      { id: 'planner', icon: Calculator },
      { id: 'plans', icon: ClipboardCheck },
      { id: 'optimizer', icon: SlidersHorizontal },
      { id: 'poweroil', icon: Zap },
      { id: 'blueprints', icon: FileCode2 },
      { id: 'ai', icon: Sparkles },
    ],
  },
  {
    title: { ru: 'МОДЫ И СИСТЕМА', en: 'MODS & SYSTEM' },
    items: [
      { id: 'mods', icon: Puzzle },
      { id: 'profiles', icon: Layers },
      { id: 'compare', icon: ArrowLeftRight },
      { id: 'settings', icon: Settings },
    ],
  },
];

export function Layout({
  activeSection,
  onNavigate,
  activeProfile,
  offlineMode,
  onToggleOffline,
  lang,
  onToggleLang,
  onOpenCommandPalette,
  children,
}: {
  activeSection: NavSection;
  onNavigate: (s: NavSection) => void;
  activeProfile: Profile | null;
  offlineMode: boolean;
  onToggleOffline: () => void;
  lang: Lang;
  onToggleLang: () => void;
  onOpenCommandPalette: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0c0f14] text-[#e6edf5]">
      {/* Left Navigation Rail */}
      <aside className="w-[224px] shrink-0 border-r border-[#232c3a] bg-[#0f131a] flex flex-col">
        <div className="h-[52px] px-4 flex items-center gap-2.5 border-b border-[#232c3a]">
          <div className="w-7 h-7 rounded bg-[#e59a24]/15 border border-[#e59a24]/40 flex items-center justify-center">
            <Database className="w-4 h-4 text-[#e59a24]" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold tracking-tight text-[#f0f4f8] leading-tight truncate">
              Factorio Knowledge
            </div>
            <div className="text-[10px] font-mono-tech text-[#6c7d94] leading-tight">
              ASSISTANT · v1.0
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.title.en}>
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-widest text-[#56667c]">
                {grp.title[lang]}
              </div>
              <div className="space-y-0.5">
                {grp.items.map(({ id, icon: Icon }) => {
                  const active = activeSection === id;
                  return (
                    <button
                      key={id}
                      onClick={() => onNavigate(id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[12.5px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#e59a24]/14 text-[#f5b951] border border-[#e59a24]/30 font-medium'
                          : 'text-[#9aa9be] hover:bg-[#18202c] hover:text-[#e6edf5] border border-transparent'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#e59a24]' : 'text-[#6c7d94]'}`} />
                      <span className="truncate">{NAV_LABELS[id][lang]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Active Profile Compact Status */}
        <div className="p-3 border-t border-[#232c3a] bg-[#0c1016]">
          <button
            onClick={() => onNavigate('profiles')}
            className="w-full text-left rounded-md border border-[#232c3a] bg-[#12171f] hover:border-[#344256] p-2 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[#6d7e95]">
                {lang === 'ru' ? 'Профиль' : 'Profile'}
              </span>
              <span className="text-[10px] font-mono-tech text-emerald-400">
                v{activeProfile?.factorio_version || '2.1'}
              </span>
            </div>
            <div className="text-[12px] font-medium text-[#e6edf5] truncate mt-0.5">
              {activeProfile?.name || 'Loading...'}
            </div>
            <div className="text-[10.5px] font-mono-tech text-[#6c7d94] mt-0.5">
              {activeProfile ? `${activeProfile.item_count} предм · ${activeProfile.recipe_count} рец` : '—'}
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="h-[52px] shrink-0 border-b border-[#232c3a] bg-[#0f131a]/95 px-5 flex items-center justify-between gap-4">
          <button
            onClick={onOpenCommandPalette}
            className="flex items-center gap-2.5 w-full max-w-[400px] h-8 px-3 rounded-md border border-[#263142] bg-[#0c0f14] hover:border-[#3a4a62] text-[#78889e] text-[12px] transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="flex-1 text-left truncate">
              {lang === 'ru' ? 'Быстрый поиск предметов, рецептов, технологий...' : 'Quick search items, recipes, technologies...'}
            </span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#18202c] border border-[#2b3749] text-[10px] font-mono-tech text-[#9aa9be]">
              <Command className="w-2.5 h-2.5" />K
            </kbd>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onToggleOffline}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-[11px] font-mono-tech cursor-pointer transition-colors ${
                offlineMode
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-sky-500/10 border-sky-500/35 text-sky-300'
              }`}
              title={offlineMode ? 'Offline mode active (no external network requests)' : 'Online mode active'}
            >
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineMode ? 'OFFLINE' : 'ONLINE'}
            </button>

            <button
              onClick={onToggleLang}
              className="inline-flex items-center h-7 px-2.5 rounded-md border border-[#2b3749] bg-[#161d27] hover:bg-[#1e2734] text-[11px] font-mono-tech text-[#cbd5e1] cursor-pointer"
            >
              {lang.toUpperCase()}
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto px-6 py-5">{children}</main>
      </div>
    </div>
  );
}
