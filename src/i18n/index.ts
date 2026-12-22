import type { Lang, NavSection } from '../types/knowledge';

export const NAV_LABELS: Record<NavSection, Record<Lang, string>> = {
  dashboard: { ru: 'Обзор', en: 'Dashboard' },
  search: { ru: 'Поиск', en: 'Search' },
  items: { ru: 'Предметы', en: 'Items' },
  recipes: { ru: 'Рецепты', en: 'Recipes' },
  technologies: { ru: 'Технологии', en: 'Technologies' },
  buildings: { ru: 'Здания', en: 'Buildings' },
  fluids: { ru: 'Жидкости', en: 'Fluids' },
  explorer: { ru: 'Recipe Explorer', en: 'Recipe Explorer' },
  techtree: { ru: 'Дерево технологий', en: 'Tech Tree' },
  autofactory: { ru: 'Автозавод', en: 'Auto-Factory' },
  planner: { ru: 'Планировщик', en: 'Production Planner' },
  plans: { ru: 'Сохранённые планы', en: 'Saved Plans' },
  optimizer: { ru: 'Настройка ресурсов', en: 'Resource Optimizer' },
  poweroil: { ru: 'Энергия и нефть', en: 'Power & Oil' },
  blueprints: { ru: 'Чертежи', en: 'Blueprints' },
  mods: { ru: 'Моды', en: 'Mod Manager' },
  profiles: { ru: 'Профили', en: 'Mod Profiles' },
  compare: { ru: 'Сравнение', en: 'Comparison' },
  ai: { ru: 'ИИ Ассистент', en: 'AI Assistant' },
  settings: { ru: 'Настройки', en: 'Settings' },
};

export const TYPE_LABELS: Record<string, Record<Lang, string>> = {
  all: { ru: 'Все объекты', en: 'All' },
  item: { ru: 'Предметы', en: 'Items' },
  recipe: { ru: 'Рецепты', en: 'Recipes' },
  technology: { ru: 'Технологии', en: 'Technologies' },
  building: { ru: 'Здания', en: 'Buildings' },
  fluid: { ru: 'Жидкости', en: 'Fluids' },
  mod: { ru: 'Моды', en: 'Mods' },
};

export function pickName(item: { name_ru?: string; name_en?: string; label_ru?: string; label_en?: string; id?: string }, lang: Lang): string {
  if (lang === 'en') return item.name_en || item.label_en || item.name_ru || item.label_ru || item.id || '';
  return item.name_ru || item.label_ru || item.name_en || item.label_en || item.id || '';
}

export function formatWatts(watts: number): string {
  if (!watts || watts <= 0) return '0 Вт';
  if (watts >= 1e9) return `${(watts / 1e9).toFixed(2)} ГВт`;
  if (watts >= 1e6) return `${(watts / 1e6).toFixed(2)} МВт`;
  if (watts >= 1e3) return `${(watts / 1e3).toFixed(1)} кВт`;
  return `${Math.round(watts)} Вт`;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 Б';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${bytes} Б`;
}
