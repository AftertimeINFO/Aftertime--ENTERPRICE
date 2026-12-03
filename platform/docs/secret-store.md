# Сховище секретів (Aftertime 1.67.0)

Усі секрети Aftertime — паролі віддаленого доступу (VNC/RDP/SSH), ключі шаблонів API, вебхук Bitrix24, ключі підключень
агентів ШІ, токени пайплайнів — проходять через один сервіс `app.secret_store`. Де саме лежать значення, вирішує
**провайдер**: його можна підключити, відключити або замінити, не змінюючи решту Aftertime.

| | Де | Що |
|---|---|---|
| Каталог | таблиця `lab_secrets` бази Aftertime | назва, опис, час зміни: «задано / не задано», «де використовується» |
| Значення | провайдер з `AFTERTIME_SECRET_STORE` | `database` (типово): у `lab_secrets.value`, без шифрування; `openbao`: у OpenBao, у рядку `''` |

Значення ніколи не повертаються через API й не друкуються скриптами.

## Провайдери

- **`database`** — поведінка до 1.67.0, нічого не потрібно.
- **`openbao`** — [OpenBao](https://openbao.org) 2.7.3 (відкрите відгалуження HashiCorp Vault, MPL-2.0), сервіс
  `openbao` у `compose.yaml` (профіль `openbao`). KV v2 `aftertime/secrets/<назва>`, поле `value`; кожен запис —
  нова версія, видалення м'яке (`bao kv undelete` повертає). API входить через AppRole `aftertime-api`, політика дає
  лише `aftertime/data|metadata/secrets/*`. Печатка `static`: ключ `OPENBAO_SEAL_DIR/unseal.key` розпечатує сервер
  при кожному старті. Порту на хості немає.

Новий провайдер (інший vault, хмарний менеджер секретів): клас `SecretBackend` (`app/secret_store/base.py`: `read`,
`write`, `delete`, `status`) і рядок у `PROVIDERS` (`app/secret_store/__init__.py`).

## Увімкнути OpenBao

```powershell
cd <Aftertime>\platform
pwsh -File tools\openbao-init.ps1 -EnvFile <файл .env машини>, .env -Activate
docker exec aftertime-api-1 python -m app.secret_store migrate --to openbao          # план
docker exec aftertime-api-1 python -m app.secret_store migrate --to openbao --apply  # перенесення
```

`openbao-init.ps1` ідемпотентний: створює ключ печатки, ініціалізує OpenBao, вмикає KV, політику й AppRole, пише в
`.env` `COMPOSE_PROFILES=openbao`, `OPENBAO_SEAL_DIR`, `OPENBAO_ROLE_ID`, `OPENBAO_SECRET_ID`, а з `-Activate` —
`AFTERTIME_SECRET_STORE=openbao`, і перестворює `api` та `worker`. Кореневий токен і ключ відновлення лежать у
`OPENBAO_SEAL_DIR/init.json`: перенесіть їх у менеджер паролів і видаліть файл.

Поки секрет не перенесено, він і далі читається з бази, тож перемикання провайдера нічого не губить. Перенесення —
по одному секрету: запис, читання назад, порівняння, і лише тоді очищення рядка.

## Паролі вузлів (1.69.0)

Пароль VNC/RDP/SSH вузла задають у його панелі на діаграмі контуру («Пароль VNC: задати»). Вузол без `credential`
має власний секрет `remote.<контур>.<вузол>.<тип>`, вузол з `credential` - спільний (заміна діє для всіх вузлів із
ним). API: `GET|PUT|DELETE /api/v1/lab/environments/{id}/modules/remote/nodes/{node}/password`, право `admin`.

## Відключити

```powershell
docker exec aftertime-api-1 python -m app.secret_store migrate --to database --apply
```

Потім у `.env` прибрати `AFTERTIME_SECRET_STORE=openbao` і `openbao` з `COMPOSE_PROFILES`, `docker compose up -d api
worker`, `docker compose stop openbao`. Значення в OpenBao лишаються, поки том `openbao_data` не видалено.

## Стан

- Інтерфейс: «Контури → Секрети», рядок «Сховище значень» (провайдер, версія, стан, скільки ще не перенесено).
- API: `GET /api/v1/lab/secret-store`; CLI: `python -m app.secret_store status`.
- Якщо OpenBao недоступний або запечатаний, дії з секретами відповідають **503** «Сховище секретів: …», а решта
  Aftertime працює.

## Резервне копіювання

Вивантаження бази Aftertime значень більше не містить. Для OpenBao: `bao operator raft snapshot save` у контейнері
(кореневий токен) або копія тому `openbao_data` разом із `unseal.key`. Без ключа печатки знімок не розпечатати.
