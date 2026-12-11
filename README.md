# AI Контент Студия PRO

VK Mini App для генерации SMM-контента: рекламные тексты, посты, контент-план,
сценарии, конструктор постов. Бэкенд — serverless-функции (Netlify или Vercel) +
прокси к KodikRouter, опциональный серверный учёт бонусов в Supabase.

## Стек

- Фронтенд: статический `public/index.html` + `public/styles.css` + `public/app.js`, VK Bridge.
- API: `api/generate.js` (генерация), `api/user/*` (бонусы), `api/_lib/*` (общие модули).
- Netlify: обёртки в `netlify/functions/*` + редиректы в `netlify.toml`.
- Локальная разработка: `server.js` (Express).
- Деплой: Netlify (основной) или Vercel (`vercel.json`).

## Быстрый старт

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
npm run dev              # http://localhost:3000
```

Обязательный минимум в `.env` — `KODIK_API_KEY`. Проверить, что всё поднялось:
`GET /api/health`.

```bash
npm run check            # синтаксис всех JS-файлов
```

## Переменные окружения

| Переменная | Обязательна | Назначение |
|---|---|---|
| `KODIK_API_KEY` | да | Ключ KodikRouter. Только на сервере. |
| `KODIK_BASE_URL` | нет | Эндпоинт API (по умолчанию `https://api.kodikrouter.ru/v1/chat/completions`). |
| `KODIK_MODELS` | нет | Список моделей через запятую, перебираются по порядку. |
| `AI_TIMEOUT_MS` | нет | Таймаут одной модели (по умолчанию 6500 мс). |
| `AI_TOTAL_BUDGET_MS` | нет | Общий бюджет генерации (по умолчанию 9000 мс — под лимит Netlify 10 с). |
| `AI_MAX_TOKENS` | нет | Максимум токенов ответа (по умолчанию 500). |
| `VK_APP_SECRET` | рекомендуется | Секрет VK-приложения. Включает проверку подписи launch-параметров. |
| `SUPABASE_URL` | нет | Включает серверный учёт бонусов. |
| `SUPABASE_SERVICE_ROLE_KEY` | нет | Service-role ключ (только сервер!). |
| `ALLOWED_ORIGINS` | нет | Дополнительные Origin через запятую. |
| `PORT` | нет | Порт локального сервера. |

## Бонусы

- **Без Supabase**: бонусы хранятся в VK Storage / localStorage (клиентский учёт).
  Работает сразу, но пользователь может изменить значение вручную.
- **С Supabase**: выполните `supabase/schema.sql` в SQL Editor, задайте
  `SUPABASE_URL` и `SUPABASE_SERVICE_ROLE_KEY`, а также `VK_APP_SECRET`.
  Тогда `/api/generate` атомарно списывает бонус на сервере, а `/api/user/bonus`
  и `/api/user/add-bonus` работают с БД.

> Просмотр рекламы нельзя подтвердить на сервере: VK не присылает серверный
> callback. Начисление после рекламы ограничено rate-limit, но остаётся
> клиентским триггером.

## Безопасность

> ⚠️ Секреты из этого репозитория ранее попадали в историю git. Порядок
> ротации ключей и очистки истории — в [SECURITY.md](SECURITY.md).

- Секреты никогда не коммитятся: `.env` в `.gitignore`, в репозитории только
  `.env.example`.
- `/api/generate` валидирует вход, ограничивает длину промпта и rate-limit
  (30 запросов / 5 минут на пользователя или IP).
- CORS разрешает только VK-домены и localhost.
- Подпись launch-параметров VK проверяется через HMAC-SHA256
  (`api/_lib/vk.js`) — включается при заданном `VK_APP_SECRET`.
  Клиент получает параметры из URL или через `VKWebAppGetLaunchParams`.
- Для локальной разработки запросы с `localhost` разрешены без подписи,
  а `VK_SIGNATURE_REQUIRED=false` отключает проверку и для туннеля.
- Секреты не попадают в ответы клиенту; детали ошибок AI пишутся только в логи.

## Деплой

### Netlify (основной)

Сайт привязан к GitHub: любой push в `main` запускает сборку. Настройки уже
описаны в `netlify.toml`:

- `publish = "public"` — раздаётся только статика (исходники API не публикуются);
- `functions = "netlify/functions"` — serverless-обёртки;
- редиректы `/api/*` → `/.netlify/functions/*`.

Переменные окружения задаются в Site configuration → Environment variables
или через CLI: `netlify env:set KODIK_API_KEY "..." --site <site>`.

### Vercel (альтернатива)

1. Импортируйте репозиторий.
2. Добавьте переменные окружения (Project → Settings → Environment Variables).
3. Deploy. `vercel.json` задаёт `outputDirectory: public`, `cleanUrls` и лимит
   времени функций.

## Структура

```
public/index.html          разметка
public/styles.css          стили
public/app.js              клиентская логика
public/payment-close.html  экран возврата после оплаты
public/vk-bridge.min.js    VK Bridge 3.1.0 (локальная копия, без внешнего CDN)
public/robot.png           локальная иконка робота
server.js                  локальный Express-сервер
api/generate.js            генерация текста
api/health.js              состояние сервера (без секретов)
api/user/bonus.js          чтение баланса
api/user/add-bonus.js      начисление бонусов
api/_lib/                  конфиг, HTTP, VK, Supabase, AI, бонусы, Netlify-адаптер
netlify/functions/         обёртки функций для Netlify
netlify.toml               сборка, редиректы и заголовки Netlify
supabase/schema.sql        таблица и функции бонусов
scripts/check.mjs          проверка синтаксиса
```

## Диспетчер VK (GitHub Pages)

ВК Mini App может передавать launch-параметры в hash (например `#vk_user_id=...&...&sign=...`). Текущий клиент читает параметры и из query, и из hash, но если приложение открывается по старой сборке Netlify, добавлена страница-редиректор `docs/index.html` (GitHub Pages, source `/docs`):

- она берёт параметры из query или hash;
- переносит их в query;
- открывает основное приложение на Netlify.

Для работы в ВК укажите в настройках VK Mini App URL `https://vova-polyakov123.github.io/ai-studio-netlify/` (GitHub Pages). Без этого VK по-прежнему откроет Netlify, и параметры в hash не будут прочитаны старой сборкой. При развёртывании новой сборки (Netlify/Vercel) страницы-редиректор не нужен — новый клиент сам читает hash.
