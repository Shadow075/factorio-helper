import React from 'react';
import { Save, ShieldCheck, History, RotateCcw, Plus } from 'lucide-react';
import { api } from '../api/client';
import type { Lang, SnapshotRecord } from '../types/knowledge';
import { formatBytes } from '../i18n';
import { Button, Card, SectionHeader } from '../components/ui';

export function SettingsPage({
  profileId,
  lang,
  onSettingsSaved,
}: {
  profileId: string;
  lang: Lang;
  onSettingsSaved: () => void;
}) {
  const [settings, setSettings] = React.useState<Record<string, string>>({});
  const [snapshots, setSnapshots] = React.useState<SnapshotRecord[]>([]);
  const [integrity, setIntegrity] = React.useState<{ status: string; db_path: string; size_bytes: number } | null>(null);
  const [snapLabel, setSnapLabel] = React.useState('');
  const [msg, setMsg] = React.useState('');

  const loadAll = React.useCallback(async () => {
    const [s, sn, ig] = await Promise.all([api.settings(), api.snapshots(), api.integrity()]);
    setSettings(s);
    setSnapshots(sn);
    setIntegrity(ig);
  }, []);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    await api.saveSettings(settings);
    setMsg('Настройки сохранены в SQLite.');
    onSettingsSaved();
  };

  const handleCreateSnapshot = async () => {
    const label = snapLabel.trim() || `Manual backup ${new Date().toLocaleTimeString('ru-RU')}`;
    await api.createSnapshot(profileId, label, 'manual');
    setSnapLabel('');
    setMsg(`Создан снимок базы: ${label}`);
    await loadAll();
  };

  const handleRollback = async (id: string) => {
    const res = await api.rollbackSnapshot(id);
    setMsg(`База восстановлена из "${res.restored}" (integrity: ${res.integrity})`);
    await loadAll();
    onSettingsSaved();
  };

  return (
    <div className="space-y-5 max-w-[1040px]">
      <SectionHeader
        title={lang === 'ru' ? 'Настройки и Update Manager' : 'Settings & Update Manager'}
        subtitle={lang === 'ru' ? 'Режим работы, пути Factorio, локальная Ollama, снимки и восстановление SQLite' : 'Network mode, Factorio paths, local Ollama, SQLite snapshots, and rollback'}
        actions={
          <Button variant="primary" size="sm" onClick={handleSave}>
            <Save className="w-3.5 h-3.5" />
            {lang === 'ru' ? 'Сохранить' : 'Save Settings'}
          </Button>
        }
      />

      {msg && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12px] text-emerald-200">
          {msg}
        </div>
      )}

      {/* App Settings */}
      <Card className="p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label={lang === 'ru' ? 'Сетевой режим' : 'Network Mode'}>
            <select
              value={settings.offline_mode || 'true'}
              onChange={(e) => setSettings({ ...settings, offline_mode: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
            >
              <option value="true">OFFLINE (100% автономно)</option>
              <option value="false">ONLINE (Mod Portal + Ollama)</option>
            </select>
          </Field>

          <Field label={lang === 'ru' ? 'Язык интерфейса' : 'UI Language'}>
            <select
              value={settings.language || 'ru'}
              onChange={(e) => setSettings({ ...settings, language: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
            >
              <option value="ru">Русский (RU)</option>
              <option value="en">English (EN)</option>
            </select>
          </Field>

          <Field label="Ollama URL">
            <input
              value={settings.ollama_url || 'http://127.0.0.1:11434'}
              onChange={(e) => setSettings({ ...settings, ollama_url: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#e6edf5] outline-none"
            />
          </Field>

          <Field label="Ollama Model">
            <input
              value={settings.ollama_model || 'llama3.2'}
              onChange={(e) => setSettings({ ...settings, ollama_model: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#e6edf5] outline-none"
            />
          </Field>

          <Field label="Factorio Data Path">
            <input
              value={settings.factorio_data_path || ''}
              onChange={(e) => setSettings({ ...settings, factorio_data_path: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#e6edf5] outline-none"
            />
          </Field>

          <Field label="Factorio Mods Path">
            <input
              value={settings.factorio_mods_path || ''}
              onChange={(e) => setSettings({ ...settings, factorio_mods_path: e.target.value })}
              className="w-full h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] font-mono-tech text-[#e6edf5] outline-none"
            />
          </Field>
        </div>
      </Card>

      {/* Integrity Status */}
      {integrity && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-[13px] font-semibold text-[#edf2f7]">
                SQLite Integrity Check: <span className="text-emerald-300 font-mono-tech">{integrity.status.toUpperCase()}</span>
              </div>
              <div className="text-[11px] font-mono-tech text-[#6d7e95] mt-0.5">
                {integrity.db_path} · {formatBytes(integrity.size_bytes)}
              </div>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={loadAll}>
            Проверить целостность
          </Button>
        </Card>
      )}

      {/* Update Manager Snapshots & Rollback */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#edf2f7]">
            <History className="w-4 h-4 text-[#e59a24]" />
            {lang === 'ru' ? 'Снимки и откат базы знаний' : 'Knowledge Base Snapshots & Rollback'}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={snapLabel}
              onChange={(e) => setSnapLabel(e.target.value)}
              placeholder={lang === 'ru' ? 'Метка снимка...' : 'Snapshot label...'}
              className="h-8 px-2.5 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12px] text-[#e6edf5] outline-none"
            />
            <Button variant="secondary" size="sm" onClick={handleCreateSnapshot}>
              <Plus className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Создать снимок' : 'Create Snapshot'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          {snapshots.map((sn) => (
            <div
              key={sn.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#232c3a] bg-[#0f141b]"
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#e6edf5]">{sn.label}</div>
                <div className="text-[10.5px] font-mono-tech text-[#6c7d94]">
                  {new Date(sn.created_at).toLocaleString('ru-RU')} · {sn.reason} · sha256:{sn.checksum.slice(0, 12)}
                </div>
              </div>
              <Button variant="secondary" size="xs" onClick={() => handleRollback(sn.id)}>
                <RotateCcw className="w-3 h-3" />
                {lang === 'ru' ? 'Откатить' : 'Rollback'}
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10.5px] uppercase tracking-wider text-[#6d7e95] mb-1">{label}</label>
      {children}
    </div>
  );
}
