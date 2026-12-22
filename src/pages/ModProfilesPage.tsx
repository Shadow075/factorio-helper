import React from 'react';
import { Layers, Plus, Trash2, Check } from 'lucide-react';
import { api } from '../api/client';
import type { Lang, Profile } from '../types/knowledge';
import { Button, Card, SectionHeader } from '../components/ui';

export function ModProfilesPage({
  profiles,
  lang,
  onChanged,
}: {
  profiles: Profile[];
  lang: Lang;
  onChanged: (newActiveId?: string) => void;
}) {
  const [name, setName] = React.useState('');
  const [version, setVersion] = React.useState('2.1.28');
  const [description, setDescription] = React.useState('');
  const [cloneFrom, setCloneFrom] = React.useState(profiles[0]?.id || 'vanilla-2-1');
  const [msg, setMsg] = React.useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await api.createProfile({ name: name.trim(), factorio_version: version, description, clone_from: cloneFrom });
    setName('');
    setDescription('');
    setMsg(`Профиль создан: ${res.id}`);
    onChanged();
  };

  const handleSwitch = async (id: string) => {
    await api.switchProfile(id);
    onChanged(id);
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteProfile(id);
      onChanged();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-5 max-w-[1160px]">
      <SectionHeader
        title="Mod Profiles"
        subtitle={lang === 'ru' ? 'Изолированные профили сборок — переключение без смешивания предметов, рецептов и зависимостей' : 'Isolated modpack profiles — switch freely without mixing items, recipes, or relationships'}
      />

      {msg && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12px] text-emerald-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {profiles.map((p) => (
          <Card key={p.id} className={`p-4 flex flex-col gap-3 ${p.is_active ? 'border-[#e59a24]/50 bg-[#15181e]' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className={`w-4 h-4 ${p.is_active ? 'text-[#e59a24]' : 'text-[#6c7d94]'}`} />
                  <h3 className="text-[14.5px] font-semibold text-[#edf2f7]">{p.name}</h3>
                </div>
                <div className="text-[11px] font-mono-tech text-[#6d7e95] mt-0.5">
                  {p.id} · Factorio {p.factorio_version}
                </div>
              </div>
              {p.is_active && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e59a24]/15 border border-[#e59a24]/40 text-[10px] font-mono-tech text-[#f5b951]">
                  <Check className="w-3 h-3" />
                  ACTIVE
                </span>
              )}
            </div>

            {p.description && <p className="text-[12px] text-[#9aa9be]">{p.description}</p>}

            <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-tech">
              <Metric label="Предметы" value={p.item_count} />
              <Metric label="Рецепты" value={p.recipe_count} />
              <Metric label="Технологии" value={p.tech_count} />
              <Metric label="Здания" value={p.building_count} />
              <Metric label="Жидкости" value={p.fluid_count} />
              <Metric label="Моды" value={p.mod_count} />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#222b39]">
              <span className="text-[10.5px] text-[#66758a]">
                {p.last_import_at ? `Синхр.: ${new Date(p.last_import_at).toLocaleString('ru-RU')}` : 'Не синхронизирован'}
              </span>
              <div className="flex gap-1.5">
                {!p.is_active && (
                  <Button variant="primary" size="xs" onClick={() => handleSwitch(p.id)}>
                    {lang === 'ru' ? 'Активировать' : 'Switch'}
                  </Button>
                )}
                {profiles.length > 1 && (
                  <Button variant="danger" size="xs" onClick={() => handleDelete(p.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Create New Profile */}
      <Card className="p-4">
        <div className="text-[13px] font-semibold text-[#e6edf5] mb-3 flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#e59a24]" />
          {lang === 'ru' ? 'Создать новый профиль' : 'Create New Profile'}
        </div>
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={lang === 'ru' ? 'Название сборки...' : 'Profile name...'}
            className="h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
          />
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="2.1.28"
            className="h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] font-mono-tech text-[#e6edf5] outline-none"
          />
          <select
            value={cloneFrom}
            onChange={(e) => setCloneFrom(e.target.value)}
            className="h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
          >
            <option value="">{lang === 'ru' ? 'Пустой профиль' : 'Empty profile'}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {lang === 'ru' ? `Клонировать: ${p.name}` : `Clone: ${p.name}`}
              </option>
            ))}
          </select>
          <Button type="submit" variant="primary" size="md">
            <Plus className="w-4 h-4" />
            {lang === 'ru' ? 'Создать' : 'Create'}
          </Button>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={lang === 'ru' ? 'Описание профиля (необязательно)' : 'Description (optional)'}
            className="md:col-span-4 h-9 px-3 rounded-md border border-[#2c384a] bg-[#0c0f14] text-[12.5px] text-[#e6edf5] outline-none"
          />
        </form>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded bg-[#0f141b] border border-[#1f2937] px-2.5 py-1.5">
      <div className="text-[9.5px] uppercase text-[#66758a]">{label}</div>
      <div className="text-[13px] font-semibold text-[#e6edf5]">{value}</div>
    </div>
  );
}
