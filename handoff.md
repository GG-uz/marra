# MARRA — Handoff

## 1. Цель

Завершить подготовку продакшн-окружения платформы MARRA (`marraapp.uz`): закрыть юридические требования РУз (ЗРУ-547), убрать лаг переключения языков, адаптировать интерфейс для корпоративных клиентов и школ, доработать админку `/admin`, сделать выбор городов кликом, убрать визуальный шум на главной, добавить уведомления (email + SMS) и выкатить всё на Vercel в регионе `fra1`.

## 2. Где остановился

Все 6 основных задач выполнены, дополнительно закоммичены уведомления/почта/домен и UI-полировка. Рабочее дерево **полностью чистое**.

Проверено на текущем `HEAD`:

- `npm run typecheck` — ✅
- `npx eslint` по изменённым файлам — ✅
- `npm run test` — ✅ 21 файл / 102 теста
- `npm run build` — ✅ 27 маршрутов
- `git status -s` — пусто

Коммиты (ветка `main`, **7 коммитов впереди `origin/main`, push ещё не сделан**):

| Коммит | Что сделано |
|---|---|
| `9e86302` | Юридика (`/privacy`, `/terms`), consent checkbox, мгновенная смена локали |
| `b998534` | Скрытие HEMIS-полей для CORPORATE и SCHOOL |
| `c6d87f8` | Админка: фильтры, поиск, пагинация, безопасное удаление |
| `97b4349` | Локализованный справочник городов + `CitySelect` |
| `0d25cf8` | Чистка главной и унификация терминологии «организация» |
| `40a7593` | Уведомления (email + SMS), `mailer.ts`, `site-url.ts`, домен `marraapp.uz` |
| `1e7ebd0` | Hover-микроинтеракции и копирайт дивизионов |

В Vercel выставлен регион Frankfurt (`fra1`) и обновлён `SESSION_SECRET` (сделано владельцем).

## 3. Файлы в работе

Исходный код — незакоммиченных правок нет. Новые файлы, созданные для передачи контекста (пока untracked):

- `handoff.md` — этот файл.
- `.opencode/commands/handoff.md` — кастомная команда `/handoff`.

Файлы, которые стоит перепроверить при выкатке:

- `src/lib/notifications/events.ts`, `src/lib/notifications/sms.ts` — доставка email/SMS и таймауты.
- `src/lib/mail/mailer.ts` — шаблоны писем и SMTP-транспорт.
- `.env.example` — шаблон переменных (`APP_URL`, `BSL_DEMO_MODE`, `MAIL_TRANSPORT`, `SMS_TRANSPORT`, `ESKIZ_*`, `NOTIFY_ADMIN_*`).
- `src/lib/site-url.ts` — канонический домен `https://marraapp.uz`.

## 4. Что поменялось

- **Юридика (Задача 1):** добавлены `/privacy` и `/terms` (RU/UZ, ЗРУ-547, трансграничное хранение Vercel/Neon, школьный дивизион, оператор Хабибуллаев Мухаммадмустафо, `mustafohabibullaev02@gmail.com`), ссылки в `site-footer.tsx` и обязательный `LegalConsentCheckbox` в `register-form.tsx` и `accept-invite-form.tsx`.
- **Скорость смены языка (Задача 2):** убран лишний `fetch("/api/locale")` в `header-client.tsx` — кука `bsl_locale` пишется сразу через `document.cookie` + `router.refresh()`.
- **Корпораты и безопасность (Задача 3):** в `teams-panel.tsx` скрыты поля и бейджи HEMIS для CORPORATE и SCHOOL. Проверено: SQL-инъекций, `dangerouslySetInnerHTML` и утечек `password_hash` нет.
- **Админка `/admin` (Задача 4):** безопасный `DELETE /api/admin/users/[id]` (запрет удаления себя и `SUPER_ADMIN`, `409` при FK `23503`), защита последнего `SUPER_ADMIN` в `PATCH`, снят `LIMIT 200`, добавлены поиск, фильтры ролей/статусов и пагинация по 20 записей.
- **Города кликом (Задача 5):** создан справочник `src/lib/constants/cities.ts` (18 городов РУз, RU/UZ, UZ-подписи по схеме `Ö ö Ğ ğ Ş ş Ç ç`) и `CitySelect` с опцией «Другой город»; подключён в 4 формы (`register-form`, `bank-profile-panel`, `admin-console` ×2).
- **Антишум и терминология (Задача 6):** убраны блок этапа/чипы в Hero и длинные описания из карточек турниров и дивизионов в `src/app/page.tsx`; устаревшие «банк» заменены на «организация» в `dashboard.*`, `admin.*`, `organizer.*` и `banksPage`.
- **Уведомления:** неблокирующая доставка email + SMS (`after()`, `Promise.allSettled`, таймауты 3.5 с) для заявок, решений по заявкам и матч-вызовов; в production телефоны маскируются в логах; Eskiz-токен кешируется с одним retry на `401`.
- **Домен:** единый канонический `https://marraapp.uz` в `site-url.ts`, `.env.example`, `mailer.ts`, тестах и юридических страницах; устаревший `mara.uz` удалён.
- **UI:** добавлены `hover-lift-card` / `hover-lift-row` / `hover-lift-badge` (только desktop-pointer, с `prefers-reduced-motion`), CORPORATE-дивизион получил статус «Активен» и CTA на регистрацию, SCHOOL — disabled-CTA.

## 5. Что не сработало (неудачные попытки)!!!

- Смена языка через `await fetch("/api/locale")` давала лаг ~3 секунды из-за сетевого круга в США (iad1) и обращения к rate-limit. Не возвращать fetch перед `router.refresh()`.
- Узбекская орфография с `o'/g'/sh/ch` и опечатка `Toskent` вместо `Toşkent` ломают проектный тест орфографии (Law O‘RQ-1184, схема `Ö ö Ğ ğ Ş ş Ç ç`). Всегда проверять UZ-строки через `npm run test`.
- Прямой `DELETE` пользователей без обработки FK `23503` невозможен для аккаунтов с историей (14 внешних ключей на `users.id`) — для них использовать только деактивацию (`is_active = false`).
- Запуск `npm` в PowerShell падал с `UnauthorizedAccess` из-за политики выполнения сценариев — решено через `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (или вызов `npm.cmd`).
- Ручная вставка правок в редакторе без проверки `git status` приводила к тому, что файлы оставались несохранёнными на диске.
- Частичный staging Task 6 скриптом упал на неоднозначной строке `status: "Активен"` (встречается в нескольких блоках). Для точечного staging добавлять окружающий контекст (блок `CORPORATE: {`), а не одну строку.
- При правке `.env.example` через PowerShell/редактор в начало файла попал UTF-8 BOM (`﻿#`). Перед коммитом проверять первые байты и удалять BOM, иначе ломается первая строка шаблона.
- Комментарий в `src/app/api/admin/applications/[id]/route.ts` утверждал, что при `APPROVED` invite-письмо уже отправлено, хотя письмо не отправляется (только SMS). Не доверять комментариям при аудите — проверять фактический поток.
- `npm run lint` падает на предсуществующих `.agents/skills/security-audit/*.cjs`; для проверки изменений использовать `npx eslint <files>`, а не общий lint.
- В старом summary значилось, что `Toskent` ещё не исправлен, но в `HEAD` уже было `Toşkent`. Перед правкой сверять `git show HEAD:<file>` / `git grep`, а не полагаться на пересказ контекста.
- PowerShell-пайпы `Select-String`/`grep` по большим diff-ам дают шумные предупреждения о LF→CRLF — это не ошибка, не пытаться «чинить» line endings.
- В `.env.example` и `site-url.ts` оставался `mara.uz`, хотя `/privacy` и `/terms` уже использовали `marraapp.uz`. Держать единый канонический домен во всех конфигах и тестах.

## 6. Следующий шаг

1. **Закоммитить handoff-файлы (опционально):**
   ```powershell
   git add handoff.md .opencode/commands/handoff.md
   git commit -m "docs: add project handoff and /handoff command"
   ```
2. **Проверить переменные окружения в Vercel** (Production + Preview):
   - `APP_URL=https://marraapp.uz`
   - `DATABASE_URL` (Neon, PgBouncer-совместимый), `SESSION_SECRET`
   - `BSL_DEMO_MODE=false`
   - `MAIL_TRANSPORT=smtp`, `SMTP_HOST/PORT/SECURE/USER/PASS/FROM`
   - `SMS_TRANSPORT=eskiz`, `ESKIZ_EMAIL/PASSWORD/FROM` (без них автоматически `log` + маскирование телефонов)
   - `NOTIFY_ADMIN_EMAIL`, `NOTIFY_ADMIN_PHONE` (опционально)
3. **Убедиться, что миграции `0001`–`0006` применены** на Neon; при чистой БД — `npm run db:bootstrap-admin`.
4. **Сделать push (после подтверждения владельца):**
   ```powershell
   git push origin main
   ```
   Ожидается 7 коммитов, затем автодеплой Vercel в `fra1`.
5. **Проверить продакшн `marraapp.uz`:**
   - мгновенная смена RU/UZ без лага;
   - `/privacy` и `/terms` (RU/UZ, ссылки в футере);
   - обязательный чекбокс согласия на `/register` и `/invite/[token]`;
   - `CitySelect` в регистрации, профиле организации и админке;
   - `/admin`: поиск, фильтры, пагинация, удаление/деактивация;
   - HEMIS скрыт у CORPORATE/SCHOOL;
   - главная без hero-чипов и длинных описаний, терминология «организация»;
   - уведомления: подача заявки → письмо/SMS (в `log`-режиме — запись в outbox, в `eskiz` — реальная отправка).
6. **После успешного смоук-теста** обновить этот `handoff.md`: перенести выполненные пункты в раздел 2, новые ошибки — только дописать в раздел 5.
