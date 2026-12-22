import React from 'react';
import {
  Search, GitBranch, Calculator, Puzzle, ArrowRight, CheckCircle2, Clock, Database,
} from 'lucide-react';
import type { DashboardPayload, EntityType, Lang, NavSection } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, StatTile, TypeBadge } from '../components/ui';

export function DashboardPage({
  data,
  lang,
  onNavigate,
  onOpenCommandPalette,
  onOpenEntity,
}: {
  data: DashboardPayload;
  lang: Lang;
  onNavigate: (s: NavSection) => void;
  onOpenCommandPalette: () => void;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const p = data.active_profile;
  const lastSync = p.last_import_at ? new Date(p.last_import_at).toLocaleString('ru-RU') : '—';

  return (
    <div className="space-y-6 max-w-[1320px]">
      <SectionHeader
        title={lang === 'ru' ? 'Factorio Knowledge Assistant' : 'Factorio Knowledge Assistant'}
        subtitle={
          lang === 'ru'
            ? `Активный профиль: ${p.name} · Factorio ${p.factorio_version} · Локальная SQLite FTS5 база`
            : `Active profile: ${p.name} · Factorio ${p.factorio_version} · Local SQLite FTS5 database`
        }
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-mono-tech text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              SQLite: {data.integrity}
            </span>
            <Button variant="primary" size="sm" onClick={onOpenCommandPalette}>
              <Search className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Быстрый поиск' : 'Quick Search'}
            </Button>
          </>
        }
      />

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatTile label={lang === 'ru' ? 'Предметы' : 'Items'} value={p.item_count} accent="amber" />
        <StatTile label={lang === 'ru' ? 'Рецепты' : 'Recipes'} value={p.recipe_count} accent="amber" />
        <StatTile label={lang === 'ru' ? 'Технологии' : 'Techs'} value={p.tech_count} accent="violet" />
        <StatTile label={lang === 'ru' ? 'Здания' : 'Buildings'} value={p.building_count} accent="emerald" />
        <StatTile label={lang === 'ru' ? 'Жидкости' : 'Fluids'} value={p.fluid_count} accent="cyan" />
        <StatTile
          label={lang === 'ru' ? 'Активные моды' : 'Active Mods'}
          value={p.active_mod_count ?? p.mod_count}
          hint={`${p.relationship_count ?? 0} ${lang === 'ru' ? 'связей' : 'links'}`}
          accent="slate"
        />
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <ActionCard
          icon={GitBranch}
          title={lang === 'ru' ? 'Recipe Explorer' : 'Recipe Explorer'}
          desc={lang === 'ru' ? 'Интерактивный граф зависимостей, альтернативные рецепты и защита от циклов.' : 'Interactive dependency DAG with alternative recipes and cycle protection.'}
          onClick={() => onNavigate('explorer')}
          color="text-amber-400"
        />
        <ActionCard
          icon={Calculator}
          title={lang === 'ru' ? 'Production Planner' : 'Production Planner'}
          desc={lang === 'ru' ? 'Расчёт зданий, энергии, сырья, бонусов скорости и продуктивности.' : 'Calculate buildings, power, raw inputs, speed and productivity bonuses.'}
          onClick={() => onNavigate('planner')}
          color="text-emerald-400"
        />
        <ActionCard
          icon={Puzzle}
          title={lang === 'ru' ? 'Mod Manager & Compare' : 'Mod Manager & Compare'}
          desc={lang === 'ru' ? 'Анализ зависимостей, переключение профилей и сравнение сборок.' : 'Dependency analysis, isolated profiles, and structural mod comparison.'}
          onClick={() => onNavigate('mods')}
          color="text-sky-400"
        />
      </div>

      {/* Bottom Split */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Recently Viewed */}
        <Card className="lg:col-span-3 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-semibold text-[#e6edf5] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#e59a24]" />
              {lang === 'ru' ? 'Недавно просмотренные' : 'Recently Viewed'}
            </h2>
            <Button variant="ghost" size="xs" onClick={() => onNavigate('items')}>
              {lang === 'ru' ? 'Все предметы' : 'Browse items'}
              <ArrowRight className="w-3 h-3" />
            </Button>
          </div>
          {data.recent_views.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[#6d7e95]">
              {lang === 'ru'
                ? 'Откройте любой предмет, рецепт или технологию через поиск (Ctrl+K) — история появится здесь.'
                : 'Open any item, recipe, or technology via search (Ctrl+K) to build your history.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {data.recent_views.map((rv) => (
                <button
                  key={`${rv.entity_type}:${rv.entity_id}`}
                  onClick={() => onOpenEntity(rv.entity_type, rv.entity_id)}
                  className="flex items-center gap-2.5 p-2 rounded-md border border-[#232c3a] bg-[#0f141b] hover:border-[#3b4c63] text-left transition-colors cursor-pointer"
                >
                  <EntityIcon icon={rv.icon} type={rv.entity_type} size={28} alt={rv.entity_id} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] text-[#e6edf5] truncate">{pickName(rv, lang)}</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <TypeBadge type={rv.entity_type} />
                      <ModBadge mod={rv.source_mod} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* System Status & Import Logs */}
        <Card className="lg:col-span-2 p-4">
          <h2 className="text-[13px] font-semibold text-[#e6edf5] flex items-center gap-2 mb-3">
            <Database className="w-4 h-4 text-sky-400" />
            {lang === 'ru' ? 'Синхронизация базы' : 'Knowledge Sync'}
          </h2>
          <div className="space-y-2 text-[12px]">
            <MetaRow label={lang === 'ru' ? 'Версия Factorio' : 'Factorio Version'} value={p.factorio_version} />
            <MetaRow label={lang === 'ru' ? 'Последний импорт' : 'Last Sync'} value={lastSync} />
            <MetaRow label={lang === 'ru' ? 'Всего профилей' : 'Profiles'} value={String(data.profiles.length)} />
            <MetaRow label={lang === 'ru' ? 'Режим работы' : 'Network Mode'} value={data.settings.offline_mode === 'true' ? 'OFFLINE' : 'ONLINE'} />
          </div>

          <div className="mt-4 pt-3 border-t border-[#232c3a]">
            <div className="text-[10.5px] uppercase tracking-wider text-[#66758a] mb-2">
              {lang === 'ru' ? 'Журнал импорта' : 'Import Log'}
            </div>
            <div className="space-y-1.5">
              {data.import_logs.slice(0, 4).map((log) => (
                <div key={log.id} className="text-[11px] flex items-center justify-between gap-2 text-[#9aa9be]">
                  <span className="truncate font-mono-tech">{log.summary}</span>
                  <span className="text-emerald-400 font-mono-tech shrink-0">{log.status.toUpperCase()}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ActionCard({
  icon: Icon,
  title,
  desc,
  onClick,
  color,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  desc: string;
  onClick: () => void;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      className="text-left rounded-lg border border-[#232c3a] bg-[#12171f] hover:border-[#39495f] hover:bg-[#161d27] p-4 transition-colors cursor-pointer group"
    >
      <div className="flex items-center justify-between">
        <Icon className={`w-5 h-5 ${color}`} />
        <ArrowRight className="w-4 h-4 text-[#526278] group-hover:text-[#e6edf5] transition-colors" />
      </div>
      <div className="text-[14px] font-semibold text-[#edf2f7] mt-2.5">{title}</div>
      <p className="text-[12px] text-[#8394aa] mt-1 leading-relaxed">{desc}</p>
    </button>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-[#1c2430] last:border-0">
      <span className="text-[#7c8ca3]">{label}</span>
      <span className="font-mono-tech text-[#e2e8f0] text-[11.5px]">{value}</span>
    </div>
  );
}
