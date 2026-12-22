# DATABASE_SCHEMA.md

Схема SQLite (`schema_version = 1`) одинакова для Rust (`rusqlite`) и локального Node 22 runtime (`node:sqlite`). Используются `PRAGMA foreign_keys = ON` и `PRAGMA journal_mode = WAL`.

## Основные таблицы

### `profiles`
Изолированные профили сборок:
- `id TEXT PRIMARY KEY`
- `name`, `factorio_version`, `description`
- `is_active INTEGER`
- `last_import_at`, `created_at`

### `mods`
Метаданные и хеши модов внутри профиля:
- PK: `(profile_id, name)`
- `version`, `title`, `author`, `description`, `factorio_version`, `homepage`
- `dependencies_json`, `enabled`, `installed`, `imported`
- `archive_path`, `file_size`, `fingerprint` (SHA-256), `is_asset_pack`, `extracted_counts_json`

### `items`
- PK: `(profile_id, id)`
- `item_type`, `name_en`, `name_ru`, `description_en`, `description_ru`, `icon`, `category`, `order_str`, `source_mod`
- `stack_size`, `fuel_value`, `fuel_category`, `place_result`, `weight`, `hidden`, `properties_json`

### `fluids`
- PK: `(profile_id, id)`
- `name_en`, `name_ru`, `description_en`, `description_ru`, `icon`, `subgroup`, `source_mod`
- `default_temperature`, `max_temperature`, `heat_capacity`, `fuel_value`, `base_color`, `flow_color`, `auto_barrel`, `hidden`

### `recipes`
- PK: `(profile_id, id)`
- `name_en`, `name_ru`, `description_en`, `description_ru`, `icon`, `category`, `categories_json`, `subgroup`
- `energy_required`, `enabled_default`, `allow_productivity`, `main_product`
- `ingredients_json`, `results_json` (включает `probability`, `expected_amount`, `amount_min`, `amount_max`, `ignored_by_productivity`)
- `source_mod`, `override_history_json` (история перезаписей модами), `hidden`

### `technologies`
- PK: `(profile_id, id)`
- `name_en`, `name_ru`, `description_en`, `description_ru`, `icon`
- `prerequisites_json`, `effects_json`, `unit_json`, `research_trigger_json`, `source_mod`, `order_str`, `hidden`

### `buildings`
- PK: `(profile_id, id)`
- `building_type`, `name_en`, `name_ru`, `description_en`, `description_ru`, `icon`
- `crafting_speed`, `energy_usage`, `energy_usage_watts`, `energy_source_type`
- `crafting_categories_json`, `module_slots`, `allowed_effects_json`, `width`, `height`, `belt_speed`, `source_mod`, `hidden`

### `relationships`
Нормализованный граф связей:
- `profile_id`, `source_type`, `source_id`, `relation`, `target_type`, `target_id`, `metadata_json`
- Типы связей: `used_in`, `produces`, `crafted_in`, `unlocks`, `requires`, `added_by`.
- Индексы: `idx_rel_source`, `idx_rel_target`, `idx_rel_relation`.

### `search_fts` (SQLite FTS5)
Виртуальная таблица полнотекстового поиска:
- `tokenize = 'unicode61 remove_diacritics 2'`
- Поля: `profile_id (UNINDEXED)`, `entity_type (UNINDEXED)`, `entity_id`, `name_en`, `name_ru`, `description_en`, `description_ru`, `category`, `source_mod`, `extra_tokens`.

### Служебные таблицы
- `snapshots` — снимки SQLite с SHA-256 и путём к backup-файлу.
- `recent_views` — история просмотров пользователя в рамках профиля.
- `settings` — настройки (`offline_mode`, `language`, `ollama_url`, `ollama_model`, пути к Factorio).
- `import_logs` — журнал всех операций импорта.
- `schema_meta` — версия схемы для будущих миграций.
