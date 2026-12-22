import { describe, it, expect } from 'vitest';
import { formatWatts, formatBytes, pickName, NAV_LABELS, TYPE_LABELS } from '../i18n';

describe('UI formatting & i18n helpers', () => {
  it('formats power draw cleanly across units', () => {
    expect(formatWatts(0)).toBe('0 Вт');
    expect(formatWatts(450)).toBe('450 Вт');
    expect(formatWatts(180000)).toBe('180.0 кВт');
    expect(formatWatts(2500000)).toBe('2.50 МВт');
    expect(formatWatts(1200000000)).toBe('1.20 ГВт');
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(2048)).toBe('2 КБ');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 МБ');
  });

  it('picks localized RU or EN names with fallback', () => {
    const entity = { id: 'iron-plate', name_en: 'Iron plate', name_ru: 'Железная плита' };
    expect(pickName(entity, 'ru')).toBe('Железная плита');
    expect(pickName(entity, 'en')).toBe('Iron plate');
    expect(pickName({ id: 'custom-item' }, 'ru')).toBe('custom-item');
  });

  it('contains all 14 required navigation sections', () => {
    const required = [
      'dashboard', 'search', 'items', 'recipes', 'technologies', 'buildings', 'fluids',
      'explorer', 'planner', 'mods', 'profiles', 'compare', 'ai', 'settings',
    ];
    for (const sec of required) {
      expect(NAV_LABELS[sec as keyof typeof NAV_LABELS].ru.length).toBeGreaterThan(0);
      expect(NAV_LABELS[sec as keyof typeof NAV_LABELS].en.length).toBeGreaterThan(0);
    }
    expect(TYPE_LABELS.all.ru).toBe('Все объекты');
  });
});
