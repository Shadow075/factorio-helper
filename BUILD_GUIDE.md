# BUILD_GUIDE.md

## Требования

- **Node.js 22+** (используется встроенный модуль `node:sqlite` с поддержкой FTS5)
- **Factorio** (установлена локально — для извлечения актуальных данных и иконок)
- Для нативной сборки **Tauri 2 Windows Installer** (`.exe` / `.msi`):
  - **Rust 1.80+** (`stable-x86_64-pc-windows-msvc`)
  - **Microsoft Visual Studio C++ Build Tools** (компонент `Desktop development with C++`, `cl.exe` / `link.exe`)
  - **WebView2 Runtime** (предустановлен в Windows 11)
  - Свободное место на диске `C:\` (или перенаправленный `CARGO_HOME` / `TEMP` на диск `M:\`).

## Запуск без компиляции Rust (работает прямо сейчас)

```powershell
# 1. Извлечь реальные данные из установленной Factorio и папки mods
npm run extract

# 2. Заполнить SQLite FTS5 базу (data/fka.sqlite)
npm run seed

# 3. Собрать React UI
npm run build

# 4. Запустить приложение
.\launch-fka.bat
```

## Сборка нативного установщика Tauri 2 (NSIS / MSI)

На текущей машине диск `C:\` почти заполнен (~1 МБ свободно), а `MSVC Build Tools` не установлены. После освобождения места и установки Visual Studio Build Tools выполните:

```powershell
# Используйте кэш сборки на диске M:
$env:CARGO_TARGET_DIR = "M:\download\factorio-mod\.build-cache\target"
npm run build
npm run tauri:build
```

Готовые установщики появятся в `.build-cache\target\release\bundle\nsis\` и `msi\`.

## Тестирование

```powershell
# Модульные тесты фронтенда (Vitest)
npm test

# Интеграционные тесты бэкенда на реальных данных Factorio 2.1.28 + SQLite FTS5
npm run test:server

# Все тесты сразу
npm run test:all
```

> Примечание: тесты используют `.build-cache/tmp` для временных баз и удаляют их после завершения, не загрязняя системный диск `C:\`.
