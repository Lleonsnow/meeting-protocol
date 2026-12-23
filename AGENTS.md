# Meeting Summarizer: веб-приложение, которое превращает расшифровку встречи в краткое резюме и список задач

Тестовое задание (исходное ТЗ: `tz.log`). План работ по этапам: `docs/PLAN.md`. Работай строго в рамках текущего этапа.

## Стек
- Next.js (App Router, последняя стабильная) + TypeScript `strict`
- Tailwind CSS + shadcn/ui (компоненты копируются в `src/components/ui/`)
- Zod: валидация входа, ответа LLM, env
- LLM: OpenRouter (OpenAI-совместимый API) через официальный пакет `openai` с `baseURL` из env. Без Vercel AI SDK и LangChain. Модель по умолчанию `deepseek/deepseek-v4.1-flash-1214`.
- Vitest + React Testing Library: юнит-тесты; Playwright: e2e
- ESLint (конфиг Next) + Prettier
- Менеджер пакетов: `npm`
- Деплой: Netlify

## Команды
- `npm run dev`: dev-сервер
- `npm run build`: production-сборка
- `npm run lint`: ESLint
- `npm run typecheck`: `tsc --noEmit`
- `npm run format`: Prettier `--write`
- `npm test`: Vitest (один файл: `npx vitest run path/to/file.test.ts`)
- `npm run e2e`: Playwright

Перед сдачей этапа должны проходить `lint`, `typecheck`, `test` и `build`.

## Архитектура
```
src/
  app/
    page.tsx                  # страница, серверный компонент
    api/summarize/route.ts    # POST: парсинг, валидация, маппинг ошибок в HTTP
  components/
    meeting-form.tsx          # client component: ввод, отправка, состояния
    summary-result.tsx        # разделы «Резюме встречи» и «Задачи»
    task-list.tsx
    ui/                       # shadcn/ui
  lib/
    schemas.ts                # Zod-схемы запроса, ответа LLM и ответа API; общие для клиента и сервера
    errors.ts                 # коды ошибок и их тексты для пользователя
    env.ts                    # валидация process.env через Zod (только сервер)
    llm/
      client.ts               # единственный экземпляр OpenAI-клиента, настроенный на OpenRouter
      prompt.ts               # системный промпт
      summarize.ts            # вызов модели, возвращает данные по MeetingSummarySchema или бросает типизированную ошибку
```
Правила:
- Route handler не знает про SDK: он вызывает `summarize()` и переводит ошибки в HTTP.
- В `lib/llm/` нет React и нет HTTP-ответов.
- `lib/env.ts` и `lib/llm/*` импортируются только на сервере (`import "server-only"`).
- Типы выводи из Zod (`z.infer`), не дублируй их интерфейсами.
- Server Actions для отправки не использовать: нужен явный `POST /api/summarize`.

## Контракт API
`POST /api/summarize`, тело `{ "transcript": string }`.
- 200: `{ "summary": string[], "tasks": Task[] }`
- ошибка: `{ "error": { "code": ErrorCode, "message": string } }`, где `message` на русском и показывается пользователю как есть

`Task = { title: string, assignee: string | null, dueDate: string | null, sources: string[] }`

В ответе API `MeetingSummarySchema` допускает от 0 до 3 проверенных цитат на задачу. Если ни одна цитата не прошла проверку, верни `sources: []`.

| code | HTTP | когда |
|---|---|---|
| `EMPTY_TRANSCRIPT` | 400 | пусто или одни пробелы (страховка: клиент такое не отправляет) |
| `TRANSCRIPT_TOO_LONG` | 413 | больше `MAX_TRANSCRIPT_CHARS` |
| `INVALID_REQUEST` | 400 | невалидный JSON или тело |
| `LLM_RATE_LIMITED` | 503 | `OpenAI.RateLimitError` (429) |
| `LLM_UNAVAILABLE` | 504 | Истёк общий дедлайн, `APIConnectionError`, `APIConnectionTimeoutError`, 402 (нет средств на OpenRouter), 5xx |
| `LLM_BAD_OUTPUT` | 502 | `finish_reason` равен `length`, `content_filter` или `error`; пустой `content`; JSON не проходит `LlmOutputSchema` после повторной попытки или на неё осталось меньше 5 с |
| `INTERNAL` | 500 | всё остальное, в том числе 401/403 (неверный ключ: это ошибка конфигурации) |

## Работа с LLM (OpenRouter)
- Модель по умолчанию — `deepseek/deepseek-v4.1-flash-1214`. Переопределяется через `LLM_MODEL`.
- Клиент: `new OpenAI({ baseURL: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY, maxRetries: 2, defaultHeaders: { "X-Title": "Meeting Summarizer" } })`. Ретраи делает SDK, свой цикл ретраев сетевых ошибок не пиши.
- Один `AbortSignal.timeout(env.LLM_DEADLINE_MS)` на весь `summarize()`, включая сетевые повторы SDK и повтор при ошибке формата. Передавай оставшийся бюджет в `timeout` каждой попытки. Браузер ждёт на 10 с дольше.
- При истечении дедлайна в основном проходе верни `LLM_UNAVAILABLE` (504) с сообщением «Модель не ответила вовремя. Попробуйте ещё раз или сократите текст». Запиши `deadlineExceeded: true`, `code` и общую длительность `ms` без текста встречи.
- Вызов: `client.chat.completions.create(body, { signal, timeout: remaining })`, без стриминга. В `body`:
  - `model: env.LLM_MODEL`, `temperature: env.LLM_TEMPERATURE` при заданном числовом значении, `max_tokens: env.LLM_MAX_TOKENS`;
  - `messages`: `system` с промптом и `user` с расшифровкой внутри `<transcript>…</transcript>`;
  - `response_format: { type: "json_schema", json_schema: { name: "meeting_summary", strict: true, schema } }`. Функция `toStrictJsonSchema` строит схему из `LlmOutputSchema` через `z.toJSONSchema` с `io: "input"`. У каждого объекта все свойства обязательны и стоит `additionalProperties: false`. Поле `$schema` удаляется.
  - поля OpenRouter: `reasoning: { effort: env.LLM_REASONING }`, `provider: { data_collection: "deny", require_parameters: true }` (выбор провайдеров с поддержкой параметров запроса и запретом сбора данных), `usage: { include: true }`.
- Полей OpenRouter нет в типах `openai`. Собери `body` в переменную с типом `ChatCompletionCreateParamsNonStreaming & OpenRouterExtras` (свой тип в `client.ts`) и передай её. `@ts-ignore` и `as any` не используй.
- Разбор ответа: проверь `finish_reason`, возьми `choices[0].message.content`, сними обёртку ```json, если она есть, затем `JSON.parse` и `LlmOutputSchema.safeParse`. Если JSON невалиден или не проходит схему, повтори исходный запрос один раз, только если осталось не меньше 5 с. Если времени меньше или повтор не удался из-за формата, верни `LLM_BAD_OUTPUT`.
- Модель возвращает 1–3 дословных фрагмента на задачу. После Zod-проверки вызови `verifySources`. Она проверяет вхождение нормализованных фрагментов в расшифровку и возвращает `{ result, dropped }`. Неподтверждённые фрагменты удаляются без повтора запроса. Задачи основного прохода остаются.
- От `LLM_SCAN_MIN_CHARS` символов запускай параллельно с основным запросом четыре запроса `unowned_tasks` с общим сигналом и бюджетом. Дели текст на четыре части по строкам с перекрытием по 6 строк с обеих сторон. Если строк меньше 24, дели по символам с перекрытием по 500 символов.
- Оставляй задачи с `assignee === null` и цитатой `ownerOpenQuote`, которая после `normalize` длиннее 8 символов и входит в полную расшифровку. Удали это поле перед проверкой источников. Ошибка одного фрагмента не влияет на остальные. После готовности основного результата жди не более 5 с в пределах дедлайна. Отменяй незавершённые запросы при выходе, в том числе при ошибке основного запроса.
- Логируй `scan` с полями `chunks`, `failed`, `candidates`, `added`, `ms`, `usage`. Учитывай стоимость поиска через `onAttempt` с `sourcesDropped: 0`.
- Проверь дополнительные задачи через `verifySources`. Добавь в конец до пяти задач с подтверждёнными цитатами. Исключи дубли по совпадению нормализованных заголовков или вхождению одной нормализованной цитаты в другую. Резюме не меняй.
- Ошибки ловишь через `instanceof` по классам `openai` (`RateLimitError`, `APIUserAbortError`, `APIConnectionTimeoutError`, `APIConnectionError`, `APIError` со `status`), от частного к общему. Строки сообщений не сравнивай.
- Логируй `finishReason`, длительность и `usage` каждой попытки, включая `completion_tokens_details.reasoning_tokens` и `cost`, если OpenRouter их вернул. Число отброшенных цитат записывай в `sourcesDropped`.
- В `route.ts`: `export const maxDuration = 60`.

## Требования к результату (из ТЗ, обязательны)
- Ответственного и срок указывай только если их явно назвали на встрече. Иначе `null`; ничего не выдумывай.
- Срок общего события не переносится на отдельные задачи. Пример из ТЗ: «выпустить в пятницу» — это срок релиза, а не задач Ани и Бориса.
- Если задач нет, `tasks: []`, и UI прямо пишет, что задачи на встрече не обсуждались.
- Резюме и задачи пишутся на языке расшифровки.
- Пустой ввод или одни пробелы: сообщение пользователю, запрос на сервер не уходит.
- Во время запроса виден индикатор загрузки, повторная отправка заблокирована.
- При ошибке показываются понятное сообщение и кнопка «Повторить», введённый текст сохраняется.

## Конвенции
- Тексты интерфейса на русском, идентификаторы и комментарии на английском. Комментариев минимум.
- Имена файлов в kebab-case, компоненты в PascalCase, именованные экспорты (кроме `page.tsx`, `layout.tsx` и `route.ts`).
- Никаких `any`, `// @ts-ignore` и `eslint-disable` без веской причины.
- Новые зависимости только если без них не обойтись. Не добавляй state-менеджеры, axios, react-query: хватает `fetch` и `useState`/`useReducer`.
- Состояние формы описывай как discriminated union: `idle | loading | success | error`.
- Доступность: у полей есть `label`, у ошибок `role="alert"`, у загрузки `aria-busy`, фокус виден, интерфейс работает с клавиатуры.

## Окружение
`.env.example` (коммитится) и `.env.local` (не коммитится):
- `LLM_API_KEY`: ключ OpenRouter, обязателен
- `LLM_BASE_URL`: по умолчанию `https://openrouter.ai/api/v1`
- `LLM_MODEL`: по умолчанию `deepseek/deepseek-v4.1-flash-1214`
- `LLM_TEMPERATURE`: по умолчанию `0.2`, при пустой строке исключай `temperature` из всех запросов
- `LLM_REASONING`: по умолчанию `none`
- `LLM_MAX_TOKENS`: целое число от `1000` до `32000`, по умолчанию `8000`
- `LLM_SCAN_MIN_CHARS`: минимальная длина расшифровки для поиска по фрагментам, целое число от `0`, по умолчанию `15000`. При `0` подходит любая длина.
- `LLM_DEADLINE_MS`: общий бюджет всех попыток в миллисекундах, целое число от `5000` до `55000`, по умолчанию `25000`
- `MAX_TRANSCRIPT_CHARS`: по умолчанию `50000`

Без ключа сервер падает при первом запросе с понятной ошибкой в логе, а клиент получает `INTERNAL`.

## Запреты
- Не коммить и не пушь: коммиты делает человек.
- Не логируй текст расшифровки и ключи. Логировать можно число отброшенных цитат, длину текста, код ошибки, `usage` и время ответа.
- Тесты не ходят в реальный API: LLM-клиент всегда мокается.
- Ключ API никогда не попадает в клиентский бандл, переменные `NEXT_PUBLIC_*` для него не используются.
