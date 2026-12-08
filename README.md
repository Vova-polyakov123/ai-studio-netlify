# AI Контент Студия PRO

VK Mini App для генерации SMM-контента: рекламные тексты, посты, контент-план,
сценарии, конструктор постов. Бэкенд — serverless-функции (Vercel) + прокси к
KodikRouter, опциональный серверный учёт бонусов в Supabase.

## Стек

- Фронтенд: статический `index.html` + `styles.css` + `app.js`, VK Bridge.
- API: `api/generate.js` (генерация), `api/user/*` (бонусы), `api/_lib/*` (общие модули).
- Локальная разработка: `server.js` (Express).
- Деплой: Vercel (`vercel.json`).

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
| `KODIK_BASE_URL` | нет | Эндпоинт API (по умолчанию `https://kodikrouter.ru/api/v1/chat/completions`). |
| `KODIK_MODELS` | нет | Список моделей через запятую, перебираются по порядку. |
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
- Секреты не попадают в ответы клиенту; детали ошибок AI пишутся только в логи.

## Деплой на Vercel

1. Импортируйте репозиторий.
2. Добавьте переменные окружения (Project → Settings → Environment Variables).
3. Deploy. `vercel.json` включает `cleanUrls` и лимит времени функций.

## Структура

```
index.html            разметка
styles.css            стили
app.js                клиентская логика
payment-close.html    экран возврата после оплаты
server.js             локальный Express-сервер
api/generate.js       генерация текста
api/health.js         состояние сервера (без секретов)
api/user/bonus.js     чтение баланса
api/user/add-bonus.js начисление бонусов
api/_lib/             конфиг, HTTP, VK, Supabase, AI, бонусы
supabase/schema.sql   таблица и функции бонусов
scripts/check.mjs     проверка синтаксиса
```
