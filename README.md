# Factorio Knowledge Assistant

Локальный интеллектуальный справочник, анализатор модификаций, интерактивный граф рецептов и калькулятор производственных цепочек для **Factorio 2.1+**.

## Возможности

- **Единая локальная база знаний (SQLite + FTS5)** с реальными данными **Factorio 2.1.28** (`base`) и установленных модификаций (**Krastorio 2**, **FluidMustFlow**, `cybersyn`, `alien-biomes` и др.) и реальными PNG-иконками из игры.
- **14 полноценных разделов UI** (Technical Minimalism / Dark Theme):
  1. Dashboard (KPI, профиль, целостность SQLite, история просмотров, логи импорта).
  2. Search & Reverse Search (FTS5, русско/английские синонимы, защита от опечаток, обратный поиск по ингредиентам, энергии, нефтенезависимым рецептам и модам).
  3. Items (каталог предметов, стек, топливо, свойства, рецепты получения и использования).
  4. Recipes (ингредиенты, продукты, вероятности `shared_probability` Factorio 2.1, время, категории, история перезаписей модами).
  5. Technologies (дерево предпосылок, научные пакеты, `research_trigger` 2.1, открываемые рецепты).
  6. Buildings (скорость, энергия, категории, слоты модулей, размеры).
  7. Fluids (цвета, температуры, теплоёмкость, баррелирование, переработка).
  8. Recipe Explorer (интерактивный SVG pan/zoom граф, upstream/downstream, глубина, альтернативные рецепты, подсветка модов, защита от циклов).
  9. Production Planner (расчёт зданий, энергии, сырья, побочных продуктов, бонусов скорости и продуктивности, сравнение вариантов).
  10. Mod Manager (автообнаружение Factorio, чтение `mod-list.json`/`info.json`, анализ зависимостей и конфликтов, импорт `fka-export.json`, интеграция с Mod Portal).
  11. Mod Profiles (изолированные профили сборок: Vanilla 2.1.28 vs Installed Modpack, создание/клонирование/удаление).
  12. Mod Comparison (структурный diff: новые/удалённые/изменённые предметы, рецепты, технологии и здания).
  13. AI Assistant (опциональный Ollama RAG, строго заземлённый в SQLite FTS5 + Planner; полностью работает оффлайн без Ollama).
  14. Settings & Update Manager (режим ONLINE/OFFLINE, язык RU/EN, снимки SQLite с SHA-256 и откат, проверка целостности).
- **Вспомогательный Lua-мод Factorio** (`factorio-mod/fka-exporter_1.0.0/`): экспорт итогового состояния `data.raw` после всех модов (`data-final-fixes.lua`) и команда `/fka-export` во время игры (`control.lua`).
- **Модульный Rust + Tauri 2 бэкенд** (`src-tauri/`) + **полностью рабочий локальный SQLite FTS5 сервер** (`server/` на Node 22 `node:sqlite`) с идентичной схемой и API.

## Быстрый старт (Windows)

```powershell
# 1. Запустить приложение (откроется http://127.0.0.1:47821)
.\launch-fka.bat
# или:
npm start
```

### Полезные команды

| Команда | Описание |
|---|---|
| `npm run extract` | Повторно извлечь данные из установленной Factorio и папки `mods` (только чтение, без запуска Lua) |
| `npm run seed` | Пересобрать `data/fka.sqlite` с профилями `vanilla-2-1` и `installed-modpack` |
| `npm run build` | Проверить типы TypeScript и собрать React-интерфейс в `dist/` |
| `npm run test:all` | Запустить все тесты (Vitest + интеграционные тесты SQLite FTS5) |
| `npm run dev:full` | Режим разработки (API + Vite HMR) |
| `npm run tauri:build` | Нативная сборка Windows NSIS/MSI (требуется MSVC Build Tools — см. `BUILD_GUIDE.md`) |

## Статус нативной сборки Tauri 2

Все исходные модули Rust/Tauri 2 в `src-tauri/` реализованы (SQLite/FTS5, миграции, снимки, безопасный Lua-лексер, графовый движок, планировщик, менеджер модов, сравнение, Ollama RAG).  
На текущей машине диск `C:\` имеет **~1 МБ свободного места**, а компилятор MSVC (`cl.exe`/`link.exe`) не установлен, поэтому нативный `.exe` не был скомпилирован в этом окружении. Приложение **полностью работоспособно и протестировано** через встроенный локальный сервер Node 22 (`node:sqlite` + FTS5) и собранный React UI. Подробная инструкция по сборке `.exe` находится в [`BUILD_GUIDE.md`](BUILD_GUIDE.md).

## Документация

- [`ARCHITECTURE.md`](ARCHITECTURE.md)
- [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md)
- [`MOD_IMPORT_GUIDE.md`](MOD_IMPORT_GUIDE.md)
- [`API.md`](API.md)
- [`BUILD_GUIDE.md`](BUILD_GUIDE.md)
- [`CHANGELOG.md`](CHANGELOG.md)
- [`ROADMAP.md`](ROADMAP.md)
