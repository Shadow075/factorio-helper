import React from 'react';
import { ClipboardCheck, Trash2, Download, Calculator } from 'lucide-react';
import { api } from '../api/client';
import type { Lang } from '../types/knowledge';
import { formatWatts } from '../i18n';
import { exportPlanCsv, exportPlanMarkdown, exportJson } from '../utils/export';
import { Button, Card, SectionHeader } from '../components/ui';

export function SavedPlansPage({
  profileId,
  lang,
  onLoadInPlanner,
}: {
  profileId: string;
  lang: Lang;
  onLoadInPlanner: (item: string) => void;
}) {
  const [plans, setPlans] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setPlans(await api.listPlans(profileId));
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const toggleStep = async (planRow: any, stepId: string) => {
    const next = { ...(planRow.checklist || {}), [stepId]: !planRow.checklist?.[stepId] };
    await api.updatePlan(planRow.id, { checklist: next });
    setPlans((prev) => prev.map((p) => (p.id === planRow.id ? { ...p, checklist: next } : p)));
  };

  const removePlan = async (id: string) => {
    await api.deletePlan(id);
    setPlans((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-4 max-w-[1280px]">
      <SectionHeader
        title={lang === 'ru' ? 'Сохранённые планы и чеклист' : 'Saved Plans & Checklist'}
        subtitle={lang === 'ru' ? 'Отмечайте построенные этапы фабрики галочками и экспортируйте планы в Markdown, CSV или JSON' : 'Track built factory steps with persistent checklists and export as MD/CSV/JSON'}
      />

      {loading && <div className="py-10 text-center text-[#7c8ca3]">Загрузка...</div>}

      {!loading && plans.length === 0 && (
        <Card className="p-8 text-center space-y-2">
          <ClipboardCheck className="w-8 h-8 text-[#e59a24]/70 mx-auto" />
          <div className="text-[14px] font-medium text-[#edf2f7]">Пока нет сохранённых планов</div>
          <div className="text-[12px] text-[#7c8ca3]">
            Откройте <b>Планировщик</b> и нажмите <b>«Сохранить план»</b>, чтобы создать интерактивный чеклист постройки.
          </div>
        </Card>
      )}

      <div className="space-y-3.5">
        {plans.map((row) => {
          const steps = row.plan?.steps || [];
          const doneCount = steps.filter((s: any) => row.checklist?.[s.item_id]).length;
          const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
          return (
            <Card key={row.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[15px] font-semibold text-[#edf2f7]">{row.title}</div>
                  <div className="text-[11px] font-mono-tech text-[#7c8ca3] mt-0.5">
                    {row.target_item} · {row.target_rate_per_min}/мин · {row.plan?.total_buildings || 0} зданий · {formatWatts(row.plan?.total_power_watts || 0)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" size="xs" onClick={() => onLoadInPlanner(row.target_item)}>
                    <Calculator className="w-3 h-3" />
                    Открыть
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => exportPlanMarkdown(row.plan)}>
                    <Download className="w-3 h-3" />
                    MD
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => exportPlanCsv(row.plan)}>
                    CSV
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => exportJson(`plan-${row.target_item}.json`, row.plan)}>
                    JSON
                  </Button>
                  <Button variant="danger" size="xs" onClick={() => removePlan(row.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>

              {/* Progress bar */}
              <div>
                <div className="flex justify-between text-[11px] font-mono-tech text-[#9aa9be] mb-1">
                  <span>Прогресс постройки</span>
                  <span className="text-emerald-300">{doneCount}/{steps.length} ({pct}%)</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#1a222d] overflow-hidden">
                  <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>

              {/* Checklist items */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {steps.map((s: any) => {
                  const checked = Boolean(row.checklist?.[s.item_id]);
                  return (
                    <label
                      key={s.item_id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded border cursor-pointer text-[12px] ${
                        checked ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 line-through opacity-80' : 'border-[#232c3a] bg-[#0f141b] text-[#e6edf5]'
                      }`}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleStep(row, s.item_id)} className="accent-emerald-400" />
                      <span className="truncate flex-1">{s.name_ru}</span>
                      <span className="font-mono-tech text-[11px] text-amber-300 shrink-0">×{s.buildings_needed}</span>
                    </label>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
