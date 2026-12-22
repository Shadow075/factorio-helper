import React from 'react';
import { Puzzle, RefreshCw, AlertTriangle, CheckCircle2, Globe, Upload, Package } from 'lucide-react';
import { api } from '../api/client';
import type { Lang, ModInfo } from '../types/knowledge';
import { formatBytes } from '../i18n';
import { Button, Card, SectionHeader } from '../components/ui';

export function ModManagerPage({
  profileId,
  lang,
  offlineMode,
  onResynced,
}: {
  profileId: string;
  lang: Lang;
  offlineMode: boolean;
  onResynced: () => void;
}) {
  const [mods, setMods] = React.useState<ModInfo[]>([]);
  const [portalQuery, setPortalQuery] = React.useState('');
  const [portalResult, setPortalResult] = React.useState<string>('');
  const [statusMsg, setStatusMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const [exporter, setExporter] = React.useState<any>(null);

  const load = React.useCallback(async () => {
    const [list, exp] = await Promise.all([api.mods(profileId), api.exporterStatus().catch(() => null)]);
    setMods(list);
    setExporter(exp);
  }, [profileId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleResync = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await api.reseed();
      setStatusMsg(`База синхронизирована (SQLite integrity: ${res.integrity})`);
      await load();
      onResynced();
    } catch (e: any) {
      setStatusMsg(`Ошибка: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePortalLookup = async () => {
    setPortalResult('');
    try {
      const data = await api.portalSearch(portalQuery || 'Krastorio2');
      setPortalResult(`Найдено на Mod Portal: ${(data.results || []).length} модов`);
    } catch (e: any) {
      setPortalResult(e.message);
    }
  };

  const handleJsonImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await api.importJson(profileId, file.name, parsed);
      setStatusMsg(`Успешно импортирован экспорт ${file.name}`);
      await load();
      onResynced();
    } catch (err: any) {
      setStatusMsg(`Ошибка импорта JSON: ${err.message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const issueCount = mods.reduce(
    (acc, m) => acc + m.missing_dependencies.length + m.version_conflicts.length + m.incompatible_mods.length,
    0
  );

  return (
    <div className="space-y-4 max-w-[1320px]">
      <SectionHeader
        title="Mod Manager"
        subtitle={`${mods.length} ${lang === 'ru' ? 'модификаций в профиле' : 'mods in profile'} · ${issueCount} ${lang === 'ru' ? 'предупреждений зависимостей' : 'dependency warnings'}`}
        actions={
          <>
            <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleJsonImport} />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Импорт fka-export.json' : 'Import JSON'}
            </Button>
            <Button variant="primary" size="sm" onClick={handleResync} disabled={busy}>
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              {lang === 'ru' ? 'Пересканировать моды' : 'Rescan Mods'}
            </Button>
          </>
        }
      />

      {statusMsg && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12px] text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* #10 Companion Mod fka-exporter One-Click Install & Auto-Import */}
      {exporter && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3 border-amber-500/30">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#edf2f7]">
              Вспомогательный мод Factorio: <span className="font-mono-tech text-amber-300">fka-exporter_1.0.0</span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tech border ${exporter.installed ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300' : 'bg-slate-500/15 border-slate-500/30 text-slate-300'}`}>
                {exporter.installed ? 'УСТАНОВЛЕН' : 'НЕ УСТАНОВЛЕН'}
              </span>
            </div>
            <div className="text-[11px] font-mono-tech text-[#7c8ca3] mt-0.5 truncate">
              {exporter.export_exists
                ? `Найден экспорт игры: script-output/fka-export.json (${new Date(exporter.export_mtime).toLocaleString('ru-RU')})`
                : 'Выполните /fka-export внутри Factorio, чтобы выгрузить финальное состояние всех модов.'}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !exporter.source_exists}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await api.installExporter();
                  setStatusMsg(`Мод fka-exporter установлен в ${res.installed_path}`);
                  await load();
                } catch (e: any) {
                  setStatusMsg(`Ошибка: ${e.message}`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {exporter.installed ? 'Обновить мод' : 'Установить в Factorio'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !exporter.export_exists}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.importExporterOutput(profileId);
                  setStatusMsg('Импортирован свежий снимок из script-output/fka-export.json!');
                  onResynced();
                } catch (e: any) {
                  setStatusMsg(`Ошибка: ${e.message}`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Импорт /fka-export
            </Button>
          </div>
        </Card>
      )}

      {/* Mod Portal Search (respects Offline mode) */}
      <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
        <Globe className={`w-4 h-4 ${offlineMode ? 'text-[#5b6c82]' : 'text-sky-400'}`} />
        <input
          value={portalQuery}
          onChange={(e) => setPortalQuery(e.target.value)}
          placeholder={offlineMode ? 'Factorio Mod Portal (отключён в режиме OFFLINE)' : 'Поиск на официальном Factorio Mod Portal...'}
          className="flex-1 min-w-[220px] h-8 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#e6edf5] outline-none"
        />
        <Button variant="secondary" size="sm" onClick={handlePortalLookup}>
          {lang === 'ru' ? 'Проверить Mod Portal' : 'Query Portal'}
        </Button>
        {portalResult && <span className="w-full text-[11.5px] font-mono-tech text-[#9aa9be]">{portalResult}</span>}
      </Card>

      {/* Mods List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {mods.map((m) => {
          const hasIssue =
            m.missing_dependencies.length > 0 || m.version_conflicts.length > 0 || m.incompatible_mods.length > 0;
          const totalExtracted = Object.values(m.extracted_counts || {}).reduce((a, b) => a + (b || 0), 0);
          return (
            <Card key={m.name} className="p-4 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Puzzle className={`w-4 h-4 shrink-0 ${m.enabled ? 'text-amber-400' : 'text-[#5b6c82]'}`} />
                    <span className="text-[13.5px] font-semibold text-[#edf2f7] truncate">{m.title}</span>
                    <span className="text-[10.5px] font-mono-tech text-[#7c8ca3]">v{m.version}</span>
                  </div>
                  <div className="text-[11px] font-mono-tech text-[#6c7d94] mt-0.5">
                    {m.name} · {m.author} · Factorio {m.factorio_version}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono-tech border ${
                    m.enabled
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : 'bg-slate-500/15 border-slate-500/30 text-slate-400'
                  }`}
                >
                  {m.enabled ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>

              {m.description && <p className="text-[12px] text-[#9aa9be] line-clamp-2">{m.description}</p>}

              <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tech text-[#7f90a7]">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#18202c]">
                  <Package className="w-3 h-3" />
                  {totalExtracted} объектов
                </span>
                {m.file_size > 0 && <span>{formatBytes(m.file_size)}</span>}
                {m.is_asset_pack && <span className="text-sky-300">asset-pack</span>}
                <span className="text-[#596a80]">sha256:{m.fingerprint.slice(0, 8)}</span>
              </div>

              {hasIssue ? (
                <div className="rounded border border-amber-500/35 bg-amber-500/10 p-2 space-y-0.5 text-[11px] text-amber-200">
                  {m.missing_dependencies.map((d) => (
                    <div key={d} className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                      Отсутствует: {d}
                    </div>
                  ))}
                  {m.version_conflicts.map((d) => (
                    <div key={d} className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                      Конфликт версии: {d}
                    </div>
                  ))}
                  {m.incompatible_mods.map((d) => (
                    <div key={d} className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                      Несовместим с: {d}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[11px] text-emerald-400/90">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Зависимости проверены
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
