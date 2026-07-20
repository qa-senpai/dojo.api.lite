# Налаштування MCP у Claude Code (на прикладі Atlassian)

MCP (Model Context Protocol) дозволяє Claude Code звертатися до зовнішніх систем —
Confluence, Jira, GitHub тощо — прямо з сесії. Нижче покроковий процес підключення
на прикладі Atlassian Remote MCP Server.

## Передумови

- Claude Code встановлений і працює
- Обліковий запис Atlassian із доступом до потрібного сайту (напр. `qadojo.atlassian.net`)
- Браузер на тій самій машині — для OAuth-редіректу

## Крок 1 — Додати сервер

```bash
claude mcp add --transport http atlassian https://mcp.atlassian.com/v1/mcp
```

> **Не додавайте `--header "Authorization: ..."`.**
> Atlassian Remote MCP приймає виключно OAuth 2.1 Bearer-токен, який Claude Code
> отримує сам. API-токен у хедері не спрацює (детальніше — у розділі «Типові помилки»).

### Вибір скоупу

| Прапорець | Куди пише | Коли використовувати |
| --- | --- | --- |
| *(за замовчуванням)* | `~/.claude.json`, секція поточного проєкту | Сервер потрібен лише в цьому репозиторії |
| `-s user` | `~/.claude.json`, глобально | Сервер потрібен у всіх проєктах |
| `-s project` | `.mcp.json` у корені репозиторію | Конфіг має потрапити в git і роздатись команді |

Глобальний варіант:

```bash
claude mcp add -s user --transport http atlassian https://mcp.atlassian.com/v1/mcp
```

## Крок 2 — Перезапустити Claude Code

MCP-сервери підвантажуються під час старту сесії. Якщо додати сервер у вже відкритій
сесії, Claude його не побачить — навіть коли `claude mcp list` показує сервер коректно.

## Крок 3 — Пройти автентифікацію

У сесії Claude Code:

```
/mcp
```

Оберіть `atlassian` → `Authenticate`. Відкриється браузер із формою Atlassian —
підтвердьте доступ. Токен збережеться локально, повторювати не доведеться.

## Крок 4 — Перевірити

```bash
claude mcp list
```

Очікуваний стан:

```
atlassian: https://mcp.atlassian.com/v1/mcp (HTTP) - ✓ Connected
```

`! Needs authentication` означає, що крок 3 не завершено.

Всередині сесії доступність інструментів перевіряється командою `/mcp` — підключений
сервер показує список своїх інструментів (`search`, `getConfluencePage`,
`createConfluencePage` тощо).

## Використання: витягнути вимоги зі сторінки Confluence

Типовий ланцюжок із трьох викликів.

**1. Отримати `cloudId`** — інструмент `getAccessibleAtlassianResources`, без параметрів.
Повертає ID сайту, який потрібен майже всім іншим інструментам:

```
c5670890-47d2-4571-a214-072f08dd4eaf   →   qadojo.atlassian.net
```

Значення стабільне — можна занотувати й не запитувати щоразу.

**2. Знайти сторінку** — інструмент `search` (Rovo-пошук по Confluence і Jira,
`cloudId` не потрібен):

```
query: "dojo api backlog epic вимоги"
```

`pageId` — це число з поля `id` у відповіді: `ari:cloud:confluence:...:page/491521` → `491521`.

Якщо URL сторінки вже відомий, крок можна пропустити: `pageId` є в самому URL
(`/pages/491521/...`), а для коротких посилань `/wiki/x/Fc1bBw` підійде хвіст `Fc1bBw`.

**3. Прочитати сторінку** — інструмент `getConfluencePage`:

```
cloudId: c5670890-47d2-4571-a214-072f08dd4eaf
pageId: 491521
contentFormat: markdown
```

Повертає повне тіло сторінки: контракти ендпоінтів, acceptance criteria, тест-плани.

### Точковий пошук замість загального

Коли простір відомий, `searchConfluenceUsingCql` дає менше шуму, ніж `search`:

```
cql: space = "~5f74a34eac3a2d006fd5d0e7" AND title ~ "EPIC-1"
```

## Вартість у токенах

Заміри на реальному прогоні (EPIC-1, ~10.5k символів):

| Виклик | ~Токенів |
| --- | --- |
| `getAccessibleAtlassianResources` | ~120 |
| `search` (10 результатів зі сніпетами) | ~1 500 |
| `getConfluencePage` (markdown) | ~3 100 |
| Схеми 4 інструментів | ~1 100 |
| **Разом** | **~5 800** |

Що впливає на рахунок:

- **Схеми інструментів — головна прихована стаття.** Якщо харнес вантажить усі 18
  Atlassian-інструментів одразу, це ~8–12k токенів у контексті **кожного** запиту сесії,
  навіть без жодного звернення до Confluence. У Claude Code схеми відкладені й
  підвантажуються за потреби, тож платите лише за фактично використані інструменти.
- **`contentFormat` міняє ціну в рази.** `markdown` найдешевший; `adf` роздуває той
  самий текст у JSON-дерево вузлів приблизно втричі-вчетверо. `adf`/`html` потрібні
  лише коли пишете назад у сторінку.
- **Кирилиця коштує ~2–2.5x на символ проти латиниці.** Україномовні сторінки виходять
  помітно дорожчими за англомовні того ж обсягу.

Виміряти самому:

- `/context` — розбивка поточного контексту, окремим рядком показує частку MCP-інструментів.
  Варто прогнати одразу після старту сесії, щоб побачити базову вартість схем
  ще до першого виклику.
- `/cost` — витрати за сесію в токенах і грошах.

## Типові помилки

**`claude mcp list` показує сервер, але Claude його не бачить**
Сесію запущено до додавання сервера. Перезапустіть Claude Code.

**`! Needs authentication`**
OAuth не пройдено. `/mcp` → сервер → `Authenticate`.

**Спроба автентифікуватись через API-токен у хедері**
Не працює. Перевірка показує, чого чекає сервер:

```bash
curl -s -D- -o /dev/null -X POST https://mcp.atlassian.com/v1/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' \
  | grep -i -E "www-authenticate|^HTTP"
```

```
HTTP/2 401
www-authenticate: Bearer realm="OAuth", error="invalid_token"
```

`realm="OAuth"` означає, що приймається лише OAuth-токен. Basic auth з парою
`email:api_token` не підтримується. Виправлення — прибрати хедер і перестворити сервер:

```bash
claude mcp remove atlassian
claude mcp add --transport http atlassian https://mcp.atlassian.com/v1/mcp
```

**Порожні результати пошуку**
Перевірте, що OAuth-скоупи покривають потрібне. Видані скоупи видно у відповіді
`getAccessibleAtlassianResources` — поточний токен дає лише Confluence
(`read:page:confluence`, `search:confluence`, `write:page:confluence` тощо), без Jira.
Для Jira потрібно перепройти автентифікацію з ширшим набором дозволів.

## Безпека

- **Не передавайте API-токени через `--header`.** Вони зберігаються у `~/.claude.json`
  відкритим текстом. Base64 — це кодування, а не шифрування: `ATATT3xFfGF0...`
  розкодовується однією командою.
- Токен, який хоч раз потрапив у транскрипт сесії або в конфіг, вважайте скомпрометованим.
  Відкликати: https://id.atlassian.com/manage-profile/security/api-tokens
- Для скоупу `-s project` (`.mcp.json` потрапляє в git) секретів у файлі не має бути
  взагалі — лише URL і транспорт.

## Видалення сервера

```bash
claude mcp remove atlassian
```

Для іншого скоупу — той самий прапорець, що й при додаванні (`-s user`, `-s project`).

---

# DBHub — MCP-доступ до бази проєкту

Другий підключений сервер — [DBHub](https://github.com/bytebase/dbhub). Він відкриває
SQLite-файл проєкту (`data/dojo.db`) так, щоб Claude міг виконувати SQL напряму,
не через API. Зручно, коли треба глянути реальний стан даних після прогону тестів
або звірити, що саме записав ендпоінт.

## Конфігурація

Два файли, обидва в git:

**`.mcp.json`** — як запускати сервер:

```json
{
  "mcpServers": {
    "dbhub": {
      "type": "stdio",
      "command": "sh",
      "args": [
        "-c",
        "DOJO_DSN=\"sqlite://$PWD/data/dojo.db\" exec npx -y @bytebase/dbhub --config ./dbhub.toml --transport stdio"
      ]
    }
  }
}
```

**`dbhub.toml`** — до чого підключатись і що дозволено:

```toml
[[sources]]
id = "dojo"
dsn = "${DOJO_DSN}"

[[tools]]
name = "execute_sql"
source = "dojo"
readonly = true
```

### Чому обгортка через `sh -c`

DBHub приймає для SQLite **тільки абсолютний шлях**: `sqlite:///Users/…/data/dojo.db`.
Відносні варіанти (`sqlite://./data/dojo.db`, `sqlite://data/dojo.db`) падають з
`unable to open database file`. Абсолютний шлях у git не покладеш — у кожного студента
він свій, тому `sh -c` підставляє `$PWD` у момент запуску, а `dbhub.toml` читає його
з `${DOJO_DSN}`. Конфіг лишається портативним.

### Read-only

`--readonly` як прапорець **більше не підтримується** — DBHub відповість помилкою
з підказкою. Режим задається в `dbhub.toml` через `readonly = true` у секції
`[[tools]]`. Спроба зміни даних отримує:

```
Read-only mode is enabled. Only the following SQL operations are allowed:
select, with, explain, pragma
```

Щоб дозволити запис — поміняйте на `readonly = false`. DBHub стежить за `dbhub.toml`
і перепідхоплює зміни на льоту, перезапускати Claude Code не треба.

## Підключення з нуля

```bash
claude mcp add -s project dbhub -- sh -c 'DOJO_DSN="sqlite://$PWD/data/dojo.db" exec npx -y @bytebase/dbhub --config ./dbhub.toml --transport stdio'
```

Далі — як і з Atlassian: **перезапустити Claude Code**, бо MCP-сервери підвантажуються
на старті сесії. Автентифікація не потрібна, сервер локальний.

Перевірка:

```bash
claude mcp list
```

## Доступні інструменти

| Інструмент | Що робить |
| --- | --- |
| `execute_sql` | Виконує SQL за конфігом `[[tools]]` (у нас — тільки читання) |
| `search_objects` | Пошук по схемі: таблиці, колонки, індекси |

## Типові помилки

**`unable to open database file`**
Відносний шлях у DSN або файла ще немає. `data/dojo.db` створюється при першому
старті `npm run dev` — підніміть сервер хоча б раз.

**Сервер не з'являється у `/mcp`**
Claude Code не перезапустили після `claude mcp add`.

**Дані не збігаються з тим, що віддає API**
`data/` у `.gitignore` — база локальна. Після `rm -rf data/` сид застосується заново.
