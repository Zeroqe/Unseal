# Unseal · Production Runbook

Stage 5A готовит файлы. Следующие действия выполняются владельцем при запуске. Имя боевого домена в примерах — `https://gifts.example.com`. Замени его на один выбранный HTTPS origin без пути и завершающего слеша. Не отправляй значения секретов, содержимое писем, приватные URL или дампы в чат и отчёты.

## 1. Зафиксировать версию

1. Из корня репозитория запусти проверки ниже. Для Windows PowerShell при ограниченной политике скриптов можно использовать `npm.cmd` и `npx.cmd`.
2. Проверь список файлов будущего коммита, включая файлы со статусом `??`. В Git должны попасть `app/`, `auth/`, `g/`, `join/`, `preview/`, оба HTML в корне, `src/`, `public/`, `functions/`, `server/`, `workers/cleanup/`, семь миграций, конфиги, lockfile, примеры переменных и документация. Не добавляй локальные секреты, логи и дампы. Сохрани SHA проверенного коммита.
3. Отключи автоматический релиз в Production до настройки переменных. Для первого прогона используй отдельное Preview-окружение с dev-данными. Не давай недоверенным сборкам из внешних PR доступ к секретам.

```powershell
git status --short --untracked-files=all
git ls-files -- ".dev.vars" ".env" ".env.local" "*.dump" "*.backup"
git check-ignore .dev.vars .env .env.local
npm ci
npx tsc --noEmit
npm run build
git diff --check
npx wrangler deploy --config workers/cleanup/wrangler.toml --dry-run
```

Команда `git ls-files` выше должна вернуть пустой список. `git check-ignore` должна показать все три локальных файла. Если реальный секрет уже попал в историю, отзови его и выпусти новый до релиза.

## 2. Подготовить Neon production

1. В Neon Console проверь проект Unseal, целевую ветку и базу `neondb`. Используй чистую production-ветку или отдельный чистый проект. Обычная ветка, созданная от dev, наследует состояние родителя, включая схему и данные. Проверь также пользователей Auth и бакеты. Не выполняй миграции повторно поверх скопированной схемы. [Ветки Neon](https://neon.com/docs/manage/branches).
2. На целевой ветке включи Managed Better Auth, Email + Password, затем Data API для `neondb` с Neon Auth. Включай их до миграций, чтобы существовали роли и функция Auth, а миграции выставили окончательные гранты. Не открывай доступ ко всем таблицам после применения миграций. [Права Data API](https://neon.com/docs/data-api/access-control).
3. В SQL Editor выбери боевую ветку и `neondb`. Перед изменениями проверь результат.

```sql
select current_database(), current_user,
       to_regclass('neon_auth."user"') as auth_users,
       to_regprocedure('auth.user_id()') as auth_id,
       to_regrole('anonymous') as anon_role,
       to_regrole('authenticated') as signed_in_role,
       to_regclass('public.gifts') as existing_gifts;
select data_type from information_schema.columns
where table_schema='neon_auth' and table_name='user' and column_name='id';
```

Для чистой установки ожидаются `neondb`, существующие Auth и роли, пустой `existing_gifts` и тип `uuid`, как на dev. Ветку отдельно проверь в селекторе консоли. При существующей схеме сначала выясни, какие миграции уже применены. У проекта нет автоматического журнала миграций.

4. Из `db/migrations/` выполни каждый файл целиком от владельца БД в указанном порядке. Проверяй успешное завершение каждой транзакции. При ошибке остановись, сделай `ROLLBACK` для незакрытой транзакции и выясни причину. Не меняй применённые файлы.

| Порядок | Файл |
|---|---|
| 1 | `001_profiles_gifts.sql` |
| 2 | `002_cards_and_links.sql` |
| 3 | `003_reorder_invoker.sql` |
| 4 | `004_publications_and_opens.sql` |
| 5 | `005_card_media.sql` |
| 6 | `006_collaborative_gifts.sql` |
| 7 | `007_moderation_queue.sql` |

5. Проверь RLS и эффективные права в SQL Editor.

```sql
with expected(name) as (
  values ('profiles'), ('gifts'), ('cards'), ('card_links'),
         ('gift_publications'), ('gift_opens'), ('media_assets'),
         ('media_cleanup'), ('gift_collection_links'), ('gift_submissions'),
         ('submission_rate_limits')
)
select e.name, c.relrowsecurity as rls,
       has_any_column_privilege('anonymous',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
         or has_table_privilege('anonymous',c.oid,'DELETE,TRUNCATE,TRIGGER') as anon_access,
       has_table_privilege('authenticated',c.oid,'SELECT') as client_read,
       has_any_column_privilege('authenticated',c.oid,'INSERT,UPDATE')
         or has_table_privilege('authenticated',c.oid,'DELETE,TRUNCATE') as client_write
from expected e left join pg_class c
on c.relnamespace='public'::regnamespace and c.relname=e.name order by e.name;

select has_column_privilege('authenticated','public.gifts','title','INSERT') as title_insert,
       has_column_privilege('authenticated','public.gifts','owner_id','UPDATE') as owner_update,
       has_column_privilege('authenticated','public.gifts','status','UPDATE') as status_update,
       has_column_privilege('authenticated','public.cards','media_id','UPDATE') as photo_update,
       has_column_privilege('authenticated','public.cards','source','INSERT') as source_insert,
       has_function_privilege('authenticated','public.reorder_gift_cards(uuid,uuid[])','EXECUTE') as reorder;
```

Ожидаются 11 строк без NULL, везде `rls=true`, `anon_access=false`. У authenticated чтение и запись на уровне отдельных разрешённых полей для profiles, gifts, cards, card_links. Только чтение для gift_publications, gift_opens, media_assets. Для остальных четырёх таблиц оба флага false. Второй запрос должен дать `true, false, false, false, false, true`. Не выдавай клиентским ролям USAGE на auth ради сортировки — для этого есть 003. Гранты не заменяют проверку RLS с двумя настоящими пользовательскими JWT на 5B.

6. На той же ветке открой Data API → **Refresh schema cache**. Проверь статус готовности Neon Auth и скопируй два публичных HTTPS endpoint в настройки сборки. В Connect выбери pooled connection string для серверной роли, имеющей доступ к закрытым таблицам. Строка должна быть чистым URI `postgresql://…` с TLS, без команды psql. Сохрани её в менеджере секретов.

## 3. Настроить вход и письма

- В Neon Auth → Trusted domains добавь точный боевой origin `https://gifts.example.com`. На production отключи Allow Localhost. Для Preview используй отдельный стабильный домен, добавленный в dev Auth. Не разрешай произвольные домены Preview на production.
- В Google Cloud создай отдельный OAuth Client типа Web application, настрой consent screen и доступ для нужной аудитории. В Authorized JavaScript origins укажи боевой origin. В Authorized redirect URIs укажи **точное значение production NEON_AUTH_URL без конечного слеша плюс `/callback/google`**. Пример формы адреса — `https://<auth-host>/neondb/auth/callback/google`. Сверь с консолью Neon. Вставь Client ID и Client Secret в провайдер Google в Neon Auth. Shared Google keys оставь на dev.
- После обмена кодом Neon возвращает пользователя на `https://gifts.example.com/auth/callback` с допустимым `?next=/app/…`. Ошибка ведёт на `/login?error=oauth`. Адрес возврата в приложение и адрес обработчика Google на Neon различаются. [Настройка OAuth](https://neon.com/docs/auth/guides/setup-oauth).
- Подключи собственный SMTP в Neon, проверь отправителя, SPF/DKIM у провайдера, название Unseal и доставку писем. Для обязательного подтверждения при регистрации выбери доступную проверку по ссылке и протестируй полный возврат. Отдельной формы ввода OTP в этой версии нет. Восстановление начинается с `/forgot-password`, письмо должно вернуть пользователя на `https://gifts.example.com/auth/reset-password` с одноразовым токеном. Проверь истёкшую и повторно использованную ссылку. [Чеклист Neon Auth](https://neon.com/docs/auth/production-checklist).

## 4. Создать приватное хранилище

В Neon Object Storage на production создай бакет `uploads` с доступом **Private**. Проверь, что хранилище относится к той же ветке, что Auth и Postgres. Выпусти новые production credentials с доступом для загрузки, чтения, проверки HEAD и удаления объектов. Для Worker желательно выделить отдельную пару с минимальными достаточными правами удаления. Значения endpoint, region и ключей бери из параметров Storage этой ветки. Endpoint должен быть HTTPS-адресом сервиса без добавленного пути бакета. Клиент использует path-style. [Настройка хранилища](https://neon.com/docs/storage/get-started).

В 5B проверь на одном объекте подписанный GET → 200 и прямой GET без подписи → 401/403 либо скрывающий объект 404. При публичном 200 останови запуск. Встроенная проверка загрузки также создаёт и удаляет временный объект в `checks/`. Действующая подпись может работать до 900 секунд после отзыва ссылки, новые подписи после отзыва недоступны.

## 5. Cloudflare Pages

Создай или открой проект Pages, подключи проверенную Git-ветку. Корень репозитория, без шаблона фреймворка. Build command — `npm run build`, output directory — `dist`. Используй Node 22.12+ либо совместимую актуальную LTS (например 24) и npm с lockfile. Директория `functions/` должна присутствовать в корне на этапе сборки. Не ограничивай деплой загрузкой статического dist через drag-and-drop. Для Production и Preview в настройках Functions установи compatibility date `2026-01-01` и флаг `nodejs_compat`, как в локальном pages:dev. [Сборка](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Pages Functions](https://developers.cloudflare.com/pages/functions/get-started/).

### Переменные

Build-time, публичные, отдельно для каждого окружения. После смены пересобери сайт.

| Имя | Значение |
|---|---|
| `VITE_NEON_AUTH_URL` | HTTPS endpoint Auth, заканчивается на `/auth` |
| `VITE_NEON_DATA_API_URL` | HTTPS endpoint Data API, заканчивается на `/rest/v1` |

Runtime в Pages → Settings → Variables and Secrets. Чувствительные значения храни как encrypted secrets. Worker имеет отдельные bindings. [Bindings и окружения](https://developers.cloudflare.com/pages/functions/bindings/).

| Имя | Pages | Cleanup Worker |
|---|---|---|
| `DATABASE_URL` | pooled URI боевой ветки | pooled URI той же ветки |
| `NEON_AUTH_URL` | как VITE_NEON_AUTH_URL | — |
| `NEON_AUTH_JWKS_URL` | опционально, обычно не задавать, по умолчанию Auth URL + `/.well-known/jwks.json` | — |
| `RATE_LIMIT_SECRET` | уникальный случайный секрет | — |
| `AWS_ENDPOINT_URL_S3` | endpoint Storage | тот же |
| `AWS_REGION` | регион Storage | тот же |
| `AWS_ACCESS_KEY_ID` | ключ Pages | ключ Worker |
| `AWS_SECRET_ACCESS_KEY` | секрет Pages | секрет Worker |
| `UNSEAL_MEDIA_BUCKET` | `uploads` | `uploads` |

Сгенерируй RATE_LIMIT_SECRET локально в менеджере секретов, например 32 случайных байта в hex (64 символа). Для Preview и Production используй разные значения. Только на localhost, 127.0.0.1 и [::1] разрешён прежний хеш при отсутствии секрета. На внешних доменах без секрета или с ключом короче 32 символов POST записки вернёт 503. При ротации начнётся новое окно для существующих пар IP и приглашения. Ключи SMTP и Google остаются в Neon. Никаких секретов с префиксом VITE_.

Сначала проверь Preview с dev-конфигурацией. Затем привяжи боевой домен, дождись HTTPS, проверь соответствие origins и выполни production-сборку с production-настройками. Отдельно проверь, что тестовые адреса не попали в собранный клиент. Не включай Cache Everything на API. Сохрани `public/_headers`, `_routes.json`, `_redirects` и корневой `404.html`. Заголовки API устанавливаются в Functions. Не публикуй URL приглашений, reset-ссылки и signed URLs в аналитике и логах. [Заголовки Pages](https://developers.cloudflare.com/pages/configuration/headers/) · [Обработка 404](https://developers.cloudflare.com/pages/configuration/serving-pages/).

## 6. Отдельный Cleanup Worker

Он не входит в деплой Pages. Проверь выбранный Cloudflare account и имя `unseal-cleanup`. Если имя занято другим приложением, выбери уникальное в TOML. Триггер `17 * * * *` запускается каждый час на 17-й минуте UTC, HTTP-маршрута нет. [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

Подготовь защищённый JSON-файл вне репозитория с ровно шестью строковыми полями из столбца Worker. Используй экспорт из менеджера секретов с ограниченными правами доступа. Не копируй целиком локальный файл dev. Передай файл при первом деплое, чтобы триггер получил все bindings вместе. [Секреты Workers](https://developers.cloudflare.com/workers/configuration/secrets/).

```powershell
npx wrangler login
npx wrangler whoami
npx wrangler deploy --config workers/cleanup/wrangler.toml --dry-run
# Только при запуске, когда проверены аккаунт и целевая ветка
npx wrangler deploy --config workers/cleanup/wrangler.toml --secrets-file "C:\secure\unseal-cleanup.secrets.json"
```

Удали временный экспорт после успешной загрузки, оригиналы оставь в менеджере секретов. В Workers & Pages → unseal-cleanup проверь список bindings, Cron Triggers и события после первого запуска. Успешный запуск пишет только deleted, skipped, failed и expired. За проход выбирается до 16 объектов. При ошибке удаления строка остаётся для повторной попытки. Пока существует media_assets, ключ защищён, включая ссылки из cards и gift_submissions. Строки rate limit старше 24 часов удаляются независимо от наличия фото. При устойчивом росте skipped или failed проверь соответствие ветки и бакета, доступы и очередь. Не удаляй вручную используемые объекты.

```sql
select count(*) as queued, min(queued_at) as oldest from public.media_cleanup;
select count(*) as expired from public.submission_rate_limits
where window_start < now() - interval '24 hours';
```

## 7. Stage 5B · Приёмка на боевом домене

- [ ] Проверить HTTPS, домашнюю страницу, favicon, нейтральные OG, robots, настоящую 404, noindex/no-referrer, запрет внешнего iframe и работу same-origin Preview. Все ответы API, включая ошибки, имеют no-store и nosniff.
- [ ] Проверить вход через email и Google, reset, logout, профиль, защиту /app, отклонение внешнего next. Двумя тестовыми JWT проверить RLS на профилях, подарках и карточках и запреты на чтение служебных таблиц и изменение owner_id/status.
- [ ] Загрузить WebP в приватный бакет. Проверить анонимную отправку с фото, 5 успешных запросов и 429 на шестом, лимит мест, отзыв приглашения, двойной Approve, сохранение общего фото, удаление последней ссылки на него.
- [ ] Проверить Seal & Send, отсутствие спойлеров, гонку pick-one, перезагрузку и reset, open-all, Reader, доску, поиск, истечение подписи и отзыв → 410. Проверить Chrome, мобильный Safari и режим с ограниченным хранилищем.
- [ ] На отдельной тестовой публикации с 60 фото вызвать открытие и обновление /media. Сверить число подписей и отсутствие запросов за всеми картинками при чтении первой записки. В Cloudflare запросить метрику CPU time для соответствующих вызовов в изолированном интервале и сверить с лимитом фактического тарифа, отдельно зафиксировать холодный и прогретый запуск, ошибки и wall time. Если Pages показывает только агрегаты, использовать контролируемую серию и явно отметить её точность. Локальное время Node не является измерением CPU на edge. [Метрики Cloudflare](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/).
- [ ] Проверить плановое событие Cron на контролируемых данных, нулевой failed и 404 по ещё действующей подписи после удаления. Удалять только заранее отмеченные тестовые записи, публикации, аккаунты и объекты. Сравнить агрегаты очереди до и после.
- [ ] При утечке данных, ошибке RLS, публичном бакете или неверной ветке остановить выдачу ссылок и доступ к проблемному окружению. При ошибках очистки отключить Cron. Для отката Pages выбрать последний проверенный deployment и перепроверить bindings. Не откатывать БД удалением таблиц. При компрометации ключей отозвать их и обновить все затронутые окружения.
