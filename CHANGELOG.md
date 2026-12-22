# CHANGELOG.md

## [1.0.0] — 2026-12-21

### Добавлено
- Полная модульная архитектура **Factorio Knowledge Assistant** (Tauri 2 + Rust + React/TypeScript/Tailwind + SQLite FTS5 + Node 22 standalone runtime).
- Безопасный статический парсер Lua-прототипов и ZIP-архивов (Zip Slip & decompression bomb protection, без исполнения Lua).
- Поддержка формата **Factorio 2.1.28**: множественные `categories`, вероятностные результаты `shared_probability`, `research_trigger`, `ignored_by_productivity`.
- Автоматическое извлечение реальных данных **Factorio 2.1.28 (`base`)** и 15 установленных модов (**Krastorio 2**, **FluidMustFlow**, `cybersyn`, `alien-biomes`, `ArmouredBiters` и др.), включая копирование реальных PNG-иконок и русскую/английскую локализацию.
- Полноценная база **SQLite + FTS5** с двумя изолированными профилями: `vanilla-2-1` (2138 связей) и `installed-modpack` (5283 связи).
- Все 14 разделов интерфейса в стиле Technical Minimalism (Dark Theme), палитра `Ctrl+K`, переключение RU/EN и ONLINE/OFFLINE, `DetailDrawer`.
- Интерактивный **Recipe Explorer** (SVG pan/zoom, upstream/downstream, альтернативные рецепты, подсветка модов, защита от циклов).
- **Production Planner** с бонусами скорости/продуктивности, выбором зданий и рецептов, побочными продуктами, необходимыми технологиями и сравнением вариантов.
- **Mod Manager**, **Mod Profiles**, **Mod Comparison** (реальный diff между Vanilla 2.1.28 и Krastorio 2: +207 предметов, +228 рецептов, 6 изменённых рецептов).
- **Update Manager** со снимками SQLite, контрольными суммами SHA-256, откатом и проверкой целостности `PRAGMA integrity_check`.
- **AI Assistant** с поддержкой локальной Ollama и строгим RAG-заземлением в SQLite FTS5 (работает оффлайн без галлюцинаций).
- Вспомогательный Lua-мод Factorio `factorio-mod/fka-exporter_1.0.0/`.
- Полный набор автоматических тестов (12/12 пройдено) и документация.
