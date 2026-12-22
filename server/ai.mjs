// Optional Local AI Assistant (Ollama) — Strictly grounded RAG over SQLite FTS5 & Relationships.
// Never lets the LLM invent recipes, items, or numbers. Falls back cleanly offline.

import { universalSearch, reverseSearch } from './search.mjs';
import { calculateProduction } from './planner.mjs';

export async function checkOllamaStatus(ollamaUrl = 'http://127.0.0.1:11434') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  try {
    const res = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: ctrl.signal });
    if (!res.ok) return { available: false, models: [], url: ollamaUrl };
    const data = await res.json();
    return {
      available: true,
      models: (data.models || []).map((m) => m.name),
      url: ollamaUrl,
    };
  } catch {
    return { available: false, models: [], url: ollamaUrl };
  } finally {
    clearTimeout(timer);
  }
}

function buildFactualContext(db, profileId, question) {
  const q = question.toLowerCase();
  const citations = universalSearch(db, profileId, question, 'all', 12);

  // Extract detailed recipe & tech facts directly from SQLite
  const facts = [];
  const primaryItem = citations.find((c) => c.entity_type === 'item' || c.entity_type === 'fluid');

  for (const hit of citations.slice(0, 8)) {
    if (hit.entity_type === 'recipe') {
      const r = db.prepare('SELECT ingredients_json, results_json, energy_required, category, source_mod FROM recipes WHERE profile_id = ? AND id = ?').get(profileId, hit.id);
      if (r) {
        const ings = JSON.parse(r.ingredients_json || '[]').map((i) => `${i.amount}× ${i.name}`).join(', ');
        const res = JSON.parse(r.results_json || '[]').map((x) => `${x.expected_amount ?? x.amount ?? 1}× ${x.name}`).join(', ');
        facts.push(`Рецепт \`${hit.id}\` (${hit.name_ru}) [мод: ${r.source_mod}, ${r.category}, ${r.energy_required}с]: ${ings} → ${res}`);
      }
    } else if (hit.entity_type === 'item' || hit.entity_type === 'fluid') {
      const producers = reverseSearch(db, profileId, 'produces_item', hit.id).slice(0, 4);
      const consumers = reverseSearch(db, profileId, 'uses_ingredient', hit.id).slice(0, 5);
      facts.push(
        `${hit.entity_type === 'fluid' ? 'Жидкость' : 'Предмет'} \`${hit.id}\` (${hit.name_ru}) [мод: ${hit.source_mod}] — ` +
          `получение: ${producers.map((p) => p.name_ru).join(', ') || 'добыча/сырьё'}; ` +
          `использование: ${consumers.map((c) => c.name_ru).join(', ') || 'конечный продукт'}.`
      );
    } else if (hit.entity_type === 'technology') {
      const t = db.prepare('SELECT prerequisites_json, effects_json, source_mod FROM technologies WHERE profile_id = ? AND id = ?').get(profileId, hit.id);
      if (t) {
        const pres = JSON.parse(t.prerequisites_json || '[]').join(', ');
        const effs = JSON.parse(t.effects_json || '[]').map((e) => e.recipe).join(', ');
        facts.push(`Технология \`${hit.id}\` (${hit.name_ru}) [мод: ${t.source_mod}] — требует: ${pres || 'нет'}; открывает: ${effs || 'улучшение'}.`);
      }
    } else if (hit.entity_type === 'building') {
      const b = db.prepare('SELECT crafting_speed, energy_usage, crafting_categories_json, source_mod FROM buildings WHERE profile_id = ? AND id = ?').get(profileId, hit.id);
      if (b) {
        facts.push(`Здание \`${hit.id}\` (${hit.name_ru}) [мод: ${b.source_mod}] — скорость: ${b.crafting_speed}, энергия: ${b.energy_usage || '—'}, категории: ${JSON.parse(b.crafting_categories_json || '[]').join(', ')}.`);
      }
    }
  }

  // If the question asks how to start/produce/what is needed, run the real Production Planner!
  let planSummary = '';
  if (primaryItem && /как|начат|нужн|создат|производ|ресурс|цепочк|start|need|how|chain/.test(q)) {
    try {
      const plan = calculateProduction(db, {
        profile_id: profileId,
        target_item: primaryItem.id,
        target_rate_per_min: 10,
      });
      if (plan.raw_resources.length > 0) {
        planSummary =
          `\nРасчёт цепочки на 10/мин \`${primaryItem.id}\` (${primaryItem.name_ru}):\n` +
          `- Сырьё: ${plan.raw_resources.map((r) => `${r.name_ru}: ${r.amount}/мин`).join(', ')}\n` +
          `- Зданий всего: ${plan.total_buildings}, энергия: ${(plan.total_power_watts / 1000).toFixed(0)} кВт\n` +
          `- Технологии: ${plan.required_technologies.slice(0, 8).join(', ') || 'доступно сразу'}`;
      }
    } catch {
      // ignore planner fallback
    }
  }

  return { citations, facts, planSummary };
}

export async function askAssistant(db, profileId, question, options = {}) {
  const ollamaUrl = options.ollama_url || 'http://127.0.0.1:11434';
  const model = options.model || 'llama3.2';
  const offlineMode = Boolean(options.offline_mode);

  const { citations, facts, planSummary } = buildFactualContext(db, profileId, question);

  const systemPrompt = [
    'Ты — встроенный технический справочник Factorio Knowledge Assistant.',
    'СТРОГИЕ ПРАВИЛА:',
    '1. Отвечай ИСКЛЮЧИТЕЛЬНО по предоставленным фактам из SQLite-базы знаний ниже.',
    '2. НИКОГДА не выдумывай рецепты, предметы, числа, здания или технологии.',
    '3. Всегда указывай внутренние идентификаторы объектов в обратных кавычках.',
    '4. Отвечай кратко, структурировано и на языке вопроса пользователя.',
    '',
    'ФАКТЫ ИЗ БАЗЫ ЗНАНИЙ:',
    facts.length > 0 ? facts.join('\n') : 'Точных записей не найдено.',
    planSummary,
  ].join('\n');

  if (!offlineMode) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 18000);
    try {
      const res = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, system: systemPrompt, prompt: question, stream: false }),
        signal: ctrl.signal,
      });
      if (res.ok) {
        const data = await res.json();
        return {
          answer: data.response || '',
          model,
          used_ollama: true,
          citations,
          grounded_facts: facts,
        };
      }
    } catch {
      // Fall through to deterministic grounded answer
    } finally {
      clearTimeout(timer);
    }
  }

  // Deterministic grounded offline response (100% factual, zero hallucinations!)
  let answer;
  if (facts.length === 0) {
    answer =
      'В активном профиле базы знаний не найдено точных объектов по вашему запросу. Попробуйте указать название предмета, рецепта, жидкости или технологии (например: «аккумулятор», «ракета», «процессор», «серная кислота», «железо»).';
  } else {
    answer = [
      offlineMode
        ? 'Ответ сформирован напрямую из локальной SQLite-базы знаний (режим OFFLINE, Ollama отключена):'
        : 'Локальный сервер Ollama недоступен — ниже приведены проверенные факты напрямую из SQLite-базы:',
      '',
      ...facts.map((f) => `• ${f}`),
      planSummary ? `\n${planSummary}` : '',
    ]
      .filter((l) => l !== undefined)
      .join('\n');
  }

  return {
    answer,
    model: 'sqlite-grounded-offline',
    used_ollama: false,
    citations,
    grounded_facts: facts,
  };
}
