# Контури, діаграми C4 і API-тести за шаблонами (Aftertime 1.3.0-1.4.0)

## Навіщо
- **Режим API-тестів** - окремий від E2E: без браузера, VM і відео. Запит, відповідь, перевірки. Виконує сам API Aftertime (потік у процесі `api`), стенд і міст не потрібні.
- **Шаблони пише людина** в розділі «API-тести» (YAML у редакторі з перевіркою на льоту). Кожна зміна - нова ревізія, попередні видно у «Версії».
- **Контур** (DEV, TEST, PROD...) обирається вгорі. Його опис - модель C4 (люди, системи, контейнери, вузли розгортання з адресами, зв'язки) і точки входу з протоколом http/https - редагується в розділі «Контури».

## Як вибрано формат
| Питання | Рішення | Чому |
|---|---|---|
| Формат шаблону | Власний YAML за зразком Step CI / Tavern: кроки `request` → `expect` → `capture` | декларативний, читається без програмування, легко редагується у формі; стороннього бінарника не треба |
| Формат результатів | **CTRF** JSON (`/api-runs/{id}/ctrf.json`) + **JUnit XML** (`/api-runs/{id}/junit.xml`) + імпорт у звіти Aftertime (формат Allure) | JUnit XML читає будь-який CI (GitLab - `artifacts:reports:junit`); CTRF - сучасна JSON-схема з метаданими й кроками; Allure-імпорт дає історію тесту в Aftertime |
| Модель контуру | БД Aftertime (JSON-модель C4) з версіями; початкові дані - `Aftertime-config/environments/*.json` | одне джерело і для діаграм, і для адрес тестів |

## Шаблон
```yaml
id: b24.ordercost            # латиниця; тест в Aftertime - api.<id>
title: "B24: /ordercost/"
system: b24                  # точки входу контуру з endpoint.system = b24
mutates: false               # true - змінює дані; на контурі readonly пропускається
environments: [dev]          # необов'язково: лише на цих контурах (інакше «пропущено»)
vars: {date: "{{today}}"}
steps:
  - name: послуга
    request: {method: GET, path: serviceslist/}          # path - відносно адреси точки входу; або url
    expect:
      status: 200                                         # число або список [400, 500]
      maxMs: 5000
      headers: {X-Config-Version: {matches: '^\d+'}}
      json:
        - {path: $.Result, equals: OK}
        - {path: "$.Answer.services[*]", each: [{path: $.id, type: string}]}
    capture:
      main: "$.Answer.services[?(@.additional==false && @.name=~'(?i)лиж')]"   # перший збіг
      all_ids: {path: "$.Answer.services[*].id", all: true}                   # список
  - name: вартість
    request: {method: POST, path: ordercost/, json: {date: "{{date}}", lines: [{service_id: "{{main.id}}", amount: 2}]}}
    expect: {json: [{path: "$.Answer.lines[0].cost", gt: 0}]}
```
- Перевірки `json`: `equals`, `notEquals`, `matches` (regex), `type` (string, number, integer, boolean, array, object, null), `exists`, `minLength`, `maxLength`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `count`, `each` (перевірки для кожного знайденого елемента, шляхи від `$` елемента).
- JSONPath (підмножина): `$`, `.поле`, `['поле']`, `[n]`, `[-1]`, `[*]`, `.*`, фільтр `[?(@.a==1 && @.b=~'re')]` (`== != > < >= <= =~`). Рекурсивного `..` немає.
- Змінні: `{{змінна}}`, `{{змінна.поле}}`, `{{список[0]}}`; вбудовані `{{today}}`, `{{now}}`, `{{uuid}}`, `{{timestamp}}`, `{{env.<змінна контуру>}}`, `{{endpoint.scheme}}`. Рядок, що складається лише з `{{x}}`, зберігає тип `x` (число, список).
- Крок, що не пройшов, зупиняє решту кроків шаблону на цій точці входу. Відсутній секрет, помилка TLS чи з'єднання - стан «зламано» (broken), невідповідність перевірці - «збій» (failed).

## Модель контуру
```json
{
  "readonly": true,
  "people": [{"id", "name", "description"}],
  "systems": [{"id", "name", "description", "external": true}],
  "containers": [{"id", "system", "name", "technology", "description"}],
  "nodes": [{"id", "parent", "name", "technology", "ip": ["..."], "hosts": ["<container id>"]}],
  "relations": [{"from", "to", "description", "technology"}],
  "endpoints": [{"id", "system", "container", "title", "url", "role": "api|policy",
                 "auth": {"type": "none|apikey|basic|bearer", "header": "apikey", "secret": "<назва секрету>", "user": "..."},
                 "tls": {"ca": "<id сертифіката>", "verify": true},
                 "probe": "test/version", "expect": {"status": 403} | {"refused": true}}],
  "certificates": {"<id>": "-----BEGIN CERTIFICATE-----..."},
  "variables": {"<назва>": "<значення>"}
}
```
- `role: api` - на точку йдуть шаблони її системи. Так один шаблон перевіряє і https через шлюз з ключем, і http-публікацію - як дозволяє архітектура контуру.
- `role: policy` - перевірка архітектури: `GET url/probe` без входу має дати `expect.status` (наприклад 401 без ключа, 403 на закритому http) або `expect.refused` (порт закритий).
- Значення ключів у модель не пишуться: лише назва секрету. Секрети задаються в «Контури → Секрети» (поле пароля), API їх не повертає.

## API
| Метод | Що |
|---|---|
| `GET/POST /api/v1/lab/environments`, `GET/PUT /environments/{id}` (`revision` - захист від одночасних змін), `GET /environments/{id}/versions`, `GET /environment-versions/{id}` | контури |
| `POST /environments/import-config {force?}` | взяти `environments/*.json` і `api-templates/*.yaml` з теки налаштувань (лише відсутні; `force` - і наявні, попередній стан лишається версією) |
| `GET /secrets`, `PUT /secrets/{name} {value}`, `DELETE /secrets/{name}` | секрети (лише стан «задано») |
| `GET/POST /api-templates`, `GET/PUT/DELETE /api-templates/{id}`, `POST /api-templates/validate`, `GET /api-templates/{id}/versions` | шаблони (DELETE - архів) |
| `POST /api-runs {environment, templates?, endpoints?, policies?}`, `GET /api-runs?environment=`, `GET /api-runs/{id}`, `/api-runs/{id}/ctrf.json`, `/api-runs/{id}/junit.xml` | прогони |

Прогін на контурі один за раз (409, якщо вже йде). Перезапуск API позначає незавершені прогони «зламано».

## Діаграми C4 (1.4.0)
- «Контури → Діаграми C4»: **System Context**, **Container**, **Deployment** (https://c4model.com) малюються з тієї самої моделі, що й адреси API-тестів, тож діаграма й тести не розходяться.
- Елементи: `people` - Person, `systems` - Software System (`external: true` - сірий External), `containers` - Container [технологія] у межі своєї системи, `nodes` - Deployment Node [технологія] з `ip` і `instances`, вкладені через `parent`, контейнери на вузлі - `hosts`. Зв'язок: `from` -> `to`, «опис [технологія]».
- System Context піднімає зв'язки контейнерів до їх систем; Container показує контейнери системи `focus` (або обраної на діаграмі) і лише ті зовнішні елементи, з якими вони пов'язані.
- Редагування: клік по елементу - форма поруч; «Редагувати» - форми всіх частин моделі й JSON. Зміни в чернетці видно на діаграмі одразу; «Зберегти» пише версію.
- Експорт: SVG кожної діаграми (кнопка над діаграмою) і Structurizr DSL усього контуру (`GET /lab/environments/{id}/c4.dsl`).

### Робочі місця, обладнання й віддалений доступ (1.54.0)
- Поля вузла: `kind: "infrastructure"` - обладнання (POS, фаєрвол; на Deployment окремий елемент, у DSL `infrastructureNode`); `users` - id людей, що працюють на вузлі (Person на Deployment не малюється, у DSL це властивість `users`); `access: [{type: vnc|rdp|ssh, port, credential, user_secret}]` - віддалений доступ (лише назви секретів, `password` модель не приймає); `collapsed` - згорнутий на діаграмі.
- Зона й зали з імпорту LANState (`source: "lanstate"`) і вузли з `collapsed: true` малюються одним блоком із підсумком. «⊞ Розгорнути на діаграмі» в панелі вузла відкриває їх. Контейнер на кількох вузлах - екземпляр на кожному (`<контейнер>@<вузол>`). Зв'язок двох таких контейнерів з'єднує екземпляри одного вузла.
- **Імпорт з LANState:** «Діаграми C4 → Імпорт з LANState…» або `POST /lab/environments/{id}/import-lanstate {content: base64 .lsm, model?, client?, cash?, access?}`. Відповідь - модель для чернетки (`model`, `summary`, `skipped`, `problems`), нічого не зберігається. Зал - підпис-область карти (`ObjType=2`, ширина > 0). Вузол належить найближчому підпису вище, а якщо два підписи стоять в одному ряду - правому, коли стоїть правіше за його x + 60. `TYPE_ID` 15/5 означає POS, назва «Каса…» - ПК каси, «Оператор…» - ПК оператора. Id береться з адреси (`pc-180-111`, `pos-180-179`, `hall-01-3`), тож повторний імпорт оновлює ті самі вузли й зберігає їх `access`, `hosts`, `users`, `description`. `ObjHint`/`DESCRIPT` (там бувають паролі) не читаються.
- Сеанси до вузлів з `access` відкриває модуль контуру «Віддалений доступ» (1.55.0; «Редагувати → Модулі», вкладка «Віддалений доступ», кнопки в панелі вузла на діаграмі; `docs/developer-portal.md`, розділ 4б).
