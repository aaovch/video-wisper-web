# video-wisper-web — агентам

Основной сайт и адрес публикации — https://hema-archive.com/. Интерфейс на SvelteKit (Svelte 5, adapter-static), поиск на MiniSearch. Каталог, права доступа и поисковые индексы обслуживает контейнер `hema-archive` в Yandex Cloud. Сведения о действующем домене и серверной сборке — в начале `docs/archive-pilot.md`.

Просьбы «публикуй» и «проверь на сайте» относятся к hema-archive.com. Для выпуска интерфейса брать исходники действующей серверной версии, включать серверный режим сборки и проверять результат на основном домене. GitHub Pages (`aaovch.github.io/video-wisper-web`) обслуживает только перенаправления со старых ссылок на основной домен. Её workflow и push в `main` не разворачивают основной сайт.

Для локальной подготовки записей используй навык `~/.codex/skills/video-wisper-site-report/SKILL.md`. Он описывает текущую установку Whisper и расположение инструментов.

## UI SDK

Для работы с UI SDK используй проектный навык `.agents/skills/ui-sdk/SKILL.md`.

## Команды проекта

```powershell
npm run check              # svelte-check; данные/индекс не изменяет
npm test                   # vitest
npm run test:search-lab     # сравнительный поиск: 114 запросов, 330 сценариев; артефакты в .codex/search-lab
npm run test:search-fencing # парное сравнение обогащения: 32 фехтовальных запроса + опечатки, реальные коллекции и UI-расширение
npm run test:search-ranking # четыре варианта: текущий, полные главы, покрытие индексированных полей, сочетание
npm run test:search-lab -- --neural # дополнительно локальные E5 + RRF + reranker (Python ONNX; см. docs/search-quality/deep-study.md)
npm run build              # индекс + prod-сборка в build/
npm run build-search-index # MiniSearch-индекс + report-meta.json
npm run verify-search-index -- <slug>  # проверка нового отчёта в индексе
npm run validate-site -- <slug>        # отчёт, sidecar, source, коллекции/sections
node scripts/audit-exercise-cues.mjs <slug> --json # подсказки для ручной сверки практических заданий
npm run qa-report -- <slug>            # полный gate: index + data + check + tests + build
npm run qa-report                      # тот же gate для всех отчётов (режим CI)
npm run inject-transcripts # legacy: sidecar-транскрипты из output/ (не нужен после build-report CLI)
```

## Данные

- Содержание и краткость страницы записи: `docs/report-content.md`. «Кратко о видео» — один абзац о содержании записи по общим правилам локальной и облачной обработки.

### Смысловое ревью материалов

- Для ревью существующих записей и коллекций использовать навык `hema-report-review`: `~/.codex/skills/hema-report-review/SKILL.md`.
- Единый источник правил подготовки и проверки сервера и обоих навыков — `server/submissions/report-format.json` (`rules` и `material_policy`). Читать актуальные инструкции через `node server/submissions/report-format.mjs instructions <prepare|review|reader|revision>`; не поддерживать отдельные копии критериев в навыках. Версия и SHA-256 правил сохраняются вместе с результатом проверки.
- Проверка включает соответствие источнику и отдельный проход с позиции читателя: существенные темы, условия, роли, реальные задания и начало инструктажа по таймкоду. Фиксировать проверенную версию и фактический объём чтения/проверки медиа.
- Успешный технический QA не доказывает смысловую корректность; старое ревью без связи с текущей версией не переносится автоматически. Полное ревью коллекции требует учёта каждой входящей записи.

### Обогащение поискового индекса при подготовке записи

- Проверенные связи источников: `docs/search-quality/source-links.md`. Сборка проверяет хеши обеих глав; при изменении источника пересмотреть связь. Ссылки сохраняют область поиска и оцениваются отдельно от Hit@5.

- Текущий workflow карточек, JSON-аудит и восстановление: `docs/search-quality/workflow.md`. Для полной подготовки записи: `node scripts/qa-report.mjs <slug> --require-search-cards` (прямой Node сохраняет флаг на Windows). Обычный QA проверяет все имеющиеся карточки; отсутствие допускается только без `search_cards_required`. Все фехтовальные коллекции требуют полного покрытия через постоянный тест.
- При подготовке через Python `build-report --require-search-cards` сохраняет в отчёте `search_cards_required: true`. Аудит и сборка индекса проверяют покрытие каждой главы. Постоянная проверка покрытия коллекций входит в `npm test`.
- Диагностика составных вопросов: `docs/search-quality/multi-source.md`. `VITE_SEARCH_CANDIDATE_LIMIT` — только офлайн-эксперимент, по умолчанию не задавать.

- Контракт и результаты пилота: `docs/search-quality/enrichment.md`.
- Полное фехтовальное покрытие и различие ситуационных/буквальных карточек: `docs/search-quality/all-fencing.md`. `cards-cli.mjs prepare-context` создаёт буквальный кандидат, не заменяя рабочие карточки; импорт и QA обязательны.
- Предметные карточки включены по умолчанию; историческая ревизия 113 глав: `docs/search-quality/expanded-pilot.md`. Первый эксперимент сохранён в `docs/search-quality/situation-pilot.md`. Для сравнительной сборки без карточек используй `SEARCH_CARDS=0`. Не использовать раскрытые контрольные вопросы как новый holdout и не выдавать частичное покрытие за обработку всех глав.
- `prepare` прикладывает терминологические подсказки из снимка канонического HEMA-словаря; обновление и ограничения: `docs/search-quality/hema-dictionary.md`. Подсказки не заменяют цитаты главы; не выводить именованный пресет из совпавших свойств.
- Поиск альтернативных названий использует только проверенные пресеты из `search-techniques.ts`; не включать весь словарь автоматически (например, «окно» неоднозначно). Контракт и парный тест: `docs/search-quality/technique-aliases.md`.
- Числовые токены запроса нельзя fuzzy-исправлять или игнорировать; проверка слабых совпадений и отклонённые пороги: `docs/search-quality/no-answer.md`.
- После финальной правки глав: `node scripts/search-enrichment/cli.mjs prepare <slug> --dry-run`, затем без `--dry-run`. JSON-пакет источника сохраняется в `.codex/search-enrichment/`.
- Агент читает пакет и составляет контекст и 1–5 вопросов к каждой главе, строго с цитатами-основаниями. Не читать поисковые тесты для составления вопросов. Генерация выполняется агентом при подготовке отчёта, не браузером и не сборщиком.
- Кандидат импортировать через `node scripts/search-enrichment/cli.mjs import <slug> <candidate.json> --dry-run`, затем тот же вызов без `--dry-run`; проверять exit code и JSON `ok`.
- Версионируемый sidecar: `src/lib/data/search-enrichment/<slug>.json`. Изменение исходной главы делает его устаревшим; обновить sidecar перед сборкой. Для сравнения без дополнений: `$env:SEARCH_ENRICHMENT='0'`; после эксперимента удалить эту переменную.
- Отсутствующий sidecar допустим; публикация не зависит от доступности LLM. Новые дополнения проверять на независимых от генерации вопросах и отрицательных примерах. Наличие точной цитаты не доказывает смысловую корректность автоматически.

- `src/lib/data/reports/<slug>.json` — «худой» отчёт: без `segments`/`transcript`, с `has_transcript` и `source_stem`.
- `src/lib/data/transcripts/<slug>.json` — sidecar с сегментами; читают только билд-скрипты.
- `static/search/` и `static/transcripts/` — генерируются, в git не добавлять.
- Данные коллекций: `src/lib/data/collections.json`; типы и функции доступа: `src/lib/data/collections.ts`; реестр отчётов: `src/lib/data/index.ts`.
- При ручном добавлении записи в коллекцию обновляй её `lastAddedAt` по дате добавления в архив. Если известен только день, используй YYYY-MM-DD. Редактирование текста или обложки дату пополнения не меняет.
- Для новой ручной публикации сохрани дату первого появления записи в `src/lib/data/report-added-at.json`. Правки записи и добавление в другую коллекцию сохраняют исходную дату. Для заявок через сайт время публикации берётся из журнала подтверждений.

## Локальный просмотр

`npm run preview` на Windows может не пробросить флаги в Vite (ищет `dist`). Запускать напрямую:

```powershell
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4174 --outDir build
```

Проверку кириллицы в HTML делать с явным UTF-8 — `Invoke-WebRequest.Content` может ломать матчинг:

```powershell
$response = Invoke-WebRequest -Uri 'http://localhost:4174/reports/<slug>/' -UseBasicParsing
$ms = New-Object System.IO.MemoryStream
$response.RawContentStream.CopyTo($ms)
$html = [System.Text.Encoding]::UTF8.GetString($ms.ToArray())
```

## Git и push

- Git root — **эта папка**.
- Commit/push — **только по явной просьбе пользователя**.
- Основная ветка — `main`. Если пользователь говорит «в мастер» — пушить в `main` и сказать об этом.
- Перед коммитом: `git status --short --branch`, `git diff --stat`. Стадить только намеренные файлы; не цеплять чужие отчёты, preview-логи, line-ending-шум, сгенерированные артефакты.
- Пути с квадратными скобками — literal pathspec:

```powershell
git add -- ':(literal)src/routes/reports/[slug]/+page.svelte'
```

- Перед push: `npm run qa-report -- <slug>` успешен, staged diff содержит только ожидаемое.
- `.codex/`, `.claude/` — рабочие артефакты агентов, в git не добавлять.
