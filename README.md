# Dojo API — Lite (демо-версія)

Навчальний зріз [dojo.api](../dojo.api) для показу студентам структури REST API.
Дані лежать у SQLite-файлі (`data/dojo.db`, через `better-sqlite3`) і **переживають
перезапуск сервера**. Схема і сид застосовуються при першому підключенні; щоб отримати
чистий стан — `rm -rf data/` і перезапустити. Авторизація (OAuth2 + JWT + bcrypt)
теж справжня: реальна перевірка паролів, підпис і верифікація токенів,
ротація refresh-токенів.

## Що залишилось

- **Auth / OAuth2** — реєстрація, видача токенів (password / client_credentials /
  refresh_token grants), `userinfo`
- **Courses** — список з пагінацією/пошуком/фільтром за категорією, деталі курсу,
  створення/оновлення/видалення (admin-only)
- **Categories** — список, створення (admin-only)
- **Posts** — список опублікованих постів, створення (admin-only)
- **OpenAPI-документація** на `/api/docs` (Scalar UI), спец обрізаний під ці endpoints

Це приблизно 1/4 від endpoints повної версії — решта (chapters, attachments,
purchases, promo-codes, progress, tags, youtube-videos, upload, admin/users,
oauth/clients) видалена разом з Prisma/MariaDB.

## Запуск

```bash
npm install
npm run dev
```

Відкрити `http://localhost:3000/api/docs` — інтерактивна документація API.

`.env` вже містить згенерований `JWT_SECRET` для локальної розробки. Для продової
збірки задайте власний (мінімум 32 символи) через `.env` або змінні середовища.

## Тестові облікові дані

| Роль  | Email            | Пароль     |
|-------|------------------|------------|
| ADMIN | admin@dojo.api   | Password1  |
| USER  | user@dojo.api    | Password1  |

OAuth-клієнт (для `client_credentials`): `client_test_app` /
`test-secret-do-not-use-in-production`.

## Приклад: логін → userinfo → курси

```bash
# 1. Отримати токен
curl -X POST localhost:3000/api/oauth/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"password","email":"admin@dojo.api","password":"Password1"}'

# 2. Використати access_token
curl localhost:3000/api/oauth/userinfo \
  -H 'Authorization: Bearer <access_token>'

# 3. Публічний список курсів (без токена — тільки опубліковані)
curl localhost:3000/api/courses

# 4. Створити курс (потрібен ADMIN-токен)
curl -X POST localhost:3000/api/courses \
  -H 'Authorization: Bearer <access_token>' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Новий курс"}'
```

## Структура

```
src/
  app/
    api/
      docs/            # Scalar UI + обрізаний openapi.json
      auth/register/
      oauth/token/
      oauth/userinfo/
      courses/
      categories/
      posts/
  lib/
    auth.ts jwt.ts password.ts errors.ts utils.ts   # без змін відносно повної версії
    sqlite.ts           # підключення до SQLite, схема, сид
    db.ts               # шар доступу до даних (усі запити йдуть через нього)
    validations/auth.ts
  proxy.ts               # middleware: публічні/захищені маршрути
```
# dojo.api.lite
