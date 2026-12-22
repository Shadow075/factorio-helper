# API.md

## Local HTTP API (`http://127.0.0.1:47821/api`)

Большинство `GET`-запросов принимают необязательный параметр `?profile_id=<id>`.

| Метод | Эндпоинт | Описание |
|---|---|---|
| `GET` | `/api/dashboard` | Сводка активного профиля, счётчики, логи, недавно просмотренные, статус `PRAGMA integrity_check` |
| `GET` | `/api/profiles` | Список всех профилей со статистикой |
| `POST` | `/api/profiles` | Создать или клонировать профиль `{ name, factorio_version, description, clone_from? }` |
| `POST` | `/api/profiles/switch` | Переключить активный профиль `{ profile_id }` |
| `DELETE` | `/api/profiles/:id` | Удалить профиль (если он не единственный) |
| `GET` | `/api/search?q=&type=all&limit=60` | Универсальный оффлайн-поиск SQLite FTS5 + синонимы + fuzzy fallback |
| `GET` | `/api/reverse-search?mode=&value=` | Обратный поиск: `uses_ingredient`, `produces_item`, `buildings_by_energy`, `without_oil`, `unlocked_by_tech`, `by_mod` |
| `GET` | `/api/catalog?type=&q=&mod=` | Каталог сущностей (`item`, `recipe`, `technology`, `building`, `fluid`) |
| `GET` | `/api/entity/:type/:id` | Полная карточка объекта со всеми связями (автоматически пишет в `recent_views`) |
| `POST` | `/api/graph` | Построение графа `{ profile_id, root_id, direction, max_depth, recipe_overrides }` |
| `POST` | `/api/planner` | Расчёт производства `{ profile_id, target_item, target_rate_per_min, recipe_overrides, building_overrides, speed_bonus, productivity_bonus }` |
| `GET` | `/api/mods` | Список модов профиля с анализом зависимостей, конфликтов версий и несовместимостей |
| `GET` | `/api/mods/portal/search?q=` | Поиск по Factorio Mod Portal (блокируется в режиме `OFFLINE`) |
| `GET` | `/api/mods/portal/info?name=` | Полные метаданные мода с Mod Portal |
| `POST` | `/api/mods/import-json` | Транзакционный импорт `fka-export.json` (с автоснимком) |
| `POST` | `/api/mods/reseed` | Повторная синхронизация базы из `data/*-seed.json` |
| `GET` | `/api/compare?left=&right=` | Структурный diff двух профилей |
| `GET` | `/api/snapshots` | Список резервных снимков SQLite |
| `POST` | `/api/snapshots` | Создать ручной снимок `{ profile_id, label, reason }` |
| `POST` | `/api/snapshots/rollback` | Откатить базу к выбранному снимку `{ snapshot_id }` |
| `GET` | `/api/integrity` | Проверка целостности `PRAGMA integrity_check` и размер БД |
| `GET` | `/api/ai/status` | Статус локальной Ollama (учитывает `OFFLINE`) |
| `POST` | `/api/ai/ask` | Вопрос ИИ с обязательным RAG-заземлением в SQLite FTS5 и Planner |
| `GET` | `/api/settings` | Получить настройки |
| `POST` | `/api/settings` | Сохранить настройки |

## Tauri 2 Rust IPC Commands (`src-tauri/src/commands/mod.rs`)

Экспортируются эквивалентные команды:
`get_profiles`, `switch_profile`, `search_entities`, `reverse_search_cmd`, `get_production_graph`, `plan_production`, `compare_mod_profiles`, `detect_factorio_cmd`, `mod_portal_lookup`, `create_db_snapshot`, `list_db_snapshots`, `rollback_db_snapshot`, `check_db_integrity`, `ask_ai`.
