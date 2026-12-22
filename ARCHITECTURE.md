# ARCHITECTURE.md

## Общая схема

**Factorio Knowledge Assistant** построен по модульной многослойной архитектуре с жёстким разделением ответственности между UI, API, базой знаний, парсерами, аналитическими движками и игровым экспортером.

```mermaid
flowchart TD
    UI["React + TypeScript + Tailwind UI (src/)"] --> API["API Client (src/api/client.ts)"]
    API --> LocalSrv["Standalone Local Server (server/*.mjs, node:sqlite + FTS5)"]
    API -.-> Tauri["Tauri 2 IPC (src-tauri/src/commands)"]
    LocalSrv --> DB["SQLite + FTS5 (data/fka.sqlite)"]
    Tauri --> DB
    Extractor["Safe Static Lua & ZIP Extractor (scripts/)"] --> Seed["data/*.json + public/factorio-icons/"]
    Seed --> DB
    LuaMod["Factorio Lua Exporter (factorio-mod/fka-exporter_1.0.0)"] -->|"fka-export.json"| Importer["JSON Importer"]
    Importer --> DB
    LocalSrv --> Ollama["Optional Local Ollama (127.0.0.1:11434)"]
    LocalSrv --> Portal["Optional Factorio Mod Portal (ONLINE mode only)"]
```

## Слои и модули

| Каталог | Назначение |
|---|---|
| `src/` | React 19 + TypeScript + Tailwind CSS v4 интерфейс (14 разделов, `Ctrl+K` палитра, `DetailDrawer`, SVG `ProductionGraph`) |
| `src-tauri/src/` | Модульный Rust бэкенд для Tauri 2 (`db`, `search`, `graph`, `planner`, `lua_parser`, `importer`, `mod_manager`, `compare`, `ai`, `commands`) |
| `server/` | Полноценный локальный runtime-сервер на Node 22 `node:sqlite` + FTS5 с идентичной схемой и бизнес-логикой |
| `scripts/` | Безопасный статический парсер Lua-прототипов (`lua-parser.mjs`), извлекатель данных Factorio 2.1 + ZIP-архивов (`extract-factorio-data.mjs`), генератор иконок |
| `factorio-mod/fka-exporter_1.0.0/` | Вспомогательный Lua-мод для Factorio 2.1 (`data-final-fixes.lua` + `/fka-export`) |
| `tests/` & `src/__tests__/` | Автоматические интеграционные и модульные тесты на реальных данных Factorio 2.1.28 |

## Принципы проектирования

1. **Безопасность данных**: Lua-код сторонних модов никогда не исполняется; ZIP-чтение защищено от Zip Slip (`..`, абсолютные пути, буквы дисков) и бомб распаковки (лимит на запись и на архив).
2. **Транзакционность**: Любой импорт выполняется внутри `BEGIN IMMEDIATE ... COMMIT` с автоматическим `ROLLBACK` при ошибке и предварительным снимком базы.
3. **Изоляция профилей**: Все таблицы сущностей и связей имеют составной ключ `(profile_id, id)` с `ON DELETE CASCADE`.
4. **Offline-first**: Поиск (FTS5), графы, калькулятор, сравнение профилей и fallback-ответы ИИ работают без доступа к интернету.
5. **Точность данных Factorio 2.1**: Учтены изменения Factorio 2.1 — множественное поле `categories = { ... }`, `shared_probability = { min, max }`, `research_trigger`, и `ignored_by_productivity`.
