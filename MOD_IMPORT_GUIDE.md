# MOD_IMPORT_GUIDE.md

## Способы импорта данных модификаций

### 1. Автоматический статический импорт установленных модов
```powershell
npm run extract
npm run seed
```
Скрипт `scripts/extract-factorio-data.mjs`:
- Автоматически ищет установленную Factorio (`M:/steam/steamapps/common/Factorio/data`, Steam, Program Files) и папку `mods` (`%APPDATA%\Factorio\mods`).
- Читает `mod-list.json` для определения активных и отключённых модов.
- Безопасно парсит `.zip`-архивы через pure-JS читатель central directory (`zlib.inflateRawSync`) с защитой от Zip Slip и ограничением максимального размера распаковки.
- Извлекает `info.json`, локализации `en`/`ru` (`.cfg`) и статические определения `data:extend(...)` из `prototypes/*.lua` **без исполнения Lua-кода**.
- Копирует реальные PNG-иконки ванильной игры в `public/factorio-icons/base/`.
- Вычисляет SHA-256 `fingerprint` каждого мода.

### 2. Точный экспорт через вспомогательный мод `fka-exporter`
Для модификаций со сложными динамическими процедурами `data-updates.lua` / `data-final-fixes.lua` используйте комплектный мод `factorio-mod/fka-exporter_1.0.0/`:

1. Скопируйте папку `factorio-mod/fka-exporter_1.0.0` в `%APPDATA%\Factorio\mods\`.
2. Включите мод **Factorio Knowledge Assistant Exporter** в игре.
3. Запустите сохранение и выполните команду в консоли:
   ```text
   /fka-export
   ```
   Игра создаст файл `%APPDATA%\Factorio\script-output\fka-export.json` с итоговым состоянием всех активных модов.
4. Также при загрузке игры этап `data-final-fixes.lua` записывает полный снимок в `factorio-current.log` между маркерами `<<<FKA_DATA_JSON_START>>>` и `<<<FKA_DATA_JSON_END>>>`.
5. Откройте раздел **Mod Manager** → **Импорт fka-export.json** и выберите файл. Приложение автоматически создаст снимок базы перед импортом и применит изменения в единой SQLite-транзакции.

### 3. Factorio Mod Portal (режим ONLINE)
В разделе **Mod Manager** можно искать моды на `https://mods.factorio.com/api/mods`. В режиме **OFFLINE** все внешние запросы строго блокируются.

## Безопасность
- Сторонний Lua-код не исполняется.
- Пути внутри ZIP с `..`, ведущим `/` или буквой диска отвергаются.
- Перед каждым повторным импортом создаётся автоматический snapshot для отката.
