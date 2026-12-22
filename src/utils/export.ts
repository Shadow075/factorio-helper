// #9 Client-side Export Utilities (Markdown / CSV / JSON)

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportJson(filename: string, data: unknown) {
  triggerDownload(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}

export function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  triggerDownload(filename, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}

export function exportPlanMarkdown(plan: any) {
  const lines = [
    `# Производственный план: ${plan.target_item_name_ru || plan.target_item} (${plan.target_rate_per_min}/мин)`,
    '',
    `- **Всего зданий:** ${plan.total_buildings}`,
    `- **Потребление энергии:** ${(plan.total_power_watts / 1000).toFixed(1)} кВт`,
    `- **Технологий требуется:** ${plan.required_technologies?.length || 0}`,
    '',
    '## Шаги производства',
    '| Продукт | Темп/мин | Здание | Машин | Лента | Мощность (кВт) |',
    '|---|---:|---|---:|---|---:|',
  ];
  for (const s of plan.steps || []) {
    const belt = s.logistics?.recommended_belt_label ? `${s.logistics.recommended_belt_count}× ${s.logistics.recommended_belt_label}` : '—';
    lines.push(`| ${s.name_ru} (\`${s.item_id}\`) | ${s.rate_per_min} | ${s.building_name_ru} | ${s.buildings_needed} | ${belt} | ${(s.power_watts / 1000).toFixed(0)} |`);
  }
  lines.push('', '## Сырьё');
  for (const r of plan.raw_resources || []) {
    lines.push(`- ${r.name_ru || r.name}: **${r.amount}/мин**`);
  }
  triggerDownload(`plan-${plan.target_item}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}

export function exportPlanCsv(plan: any) {
  exportCsv(
    `plan-${plan.target_item}.csv`,
    ['item_id', 'name_ru', 'rate_per_min', 'building_id', 'machines_needed', 'power_watts', 'belt', 'belt_count', 'inserters_per_machine'],
    (plan.steps || []).map((s: any) => [
      s.item_id, s.name_ru, s.rate_per_min, s.building_id || '', s.buildings_needed, s.power_watts,
      s.logistics?.recommended_belt || '', s.logistics?.recommended_belt_count || 0, s.logistics?.inserters_per_machine || 0,
    ])
  );
}
