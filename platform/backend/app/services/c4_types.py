"""Types of systems of the contour models (Aftertime 1.84.0, вимога користувача 03.12).

A system (or a container) of a model may have a ``system_type``; the type says which parameters an integration with
it needs (address, token, server of an exchange node…). The types are edited by a person in «Контури → Типи систем»
and kept in ``center_snapshots`` (``c4-system-types``); the values of a system are its ``params`` in the model. A
parameter of kind ``secret`` holds only the *name* of a secret of «Контури → Секрети», never a value.

The default types follow the integrations of SKI_HIRE found in the configuration on 03.12 (exchange plans BILLS_BUKOVEL,
ID, HMS, SkiData_ПланОбмена, ITSM, POLL; constants of Дія, the webhook of «Резервування», SMS; the HTTP service B24;
ВебЧек and POS terminals by COM).
"""

from __future__ import annotations

import re
from typing import Any

SNAPSHOT_ID = "c4-system-types"
KINDS = {"text": "текст", "url": "адреса (URL)", "number": "число", "secret": "секрет (значення - у сховищі секретів)", "bool": "так / ні", "select": "вибір",
         "node": "вузол контуру"}   # 1.85.0: «node» - a deployment node of the same contour (where something runs or is sent from)
KEY_RE = re.compile(r"^[a-z][a-z0-9_-]{0,39}$")


def _p(key: str, title: str, kind: str = "text", required: bool = False, hint: str = "", options: list[str] | None = None) -> dict[str, Any]:
    row: dict[str, Any] = {"key": key, "title": title, "kind": kind, "required": required}
    if hint:
        row["hint"] = hint
    if options:
        row["options"] = options
    return row


DEFAULT_TYPES: list[dict[str, Any]] = [
    {"key": "onec", "title": "База 1С", "description": "Інформаційна база 1С / BAF", "params": [
        _p("connection", "Рядок підключення", required=True, hint="Srvr=…;Ref=… або File=…"), _p("platform", "Версія платформи", hint="8.3.27.2214"),
        _p("publication", "Публікація (URL)", "url", hint="http://…/hs/bukovel")]},
    {"key": "http-api", "title": "HTTP API", "description": "Загальний REST-сервіс", "params": [
        _p("base_url", "Базова адреса", "url", True), _p("auth", "Вхід", "select", options=["none", "token", "apikey", "basic", "bearer"]),
        _p("secret", "Ключ / токен", "secret")]},
    {"key": "api-gateway", "title": "API-шлюз (APISIX)", "description": "Шлюз перед HTTP-сервісом B24", "params": [
        _p("url", "Адреса шлюзу", "url", True), _p("upstream", "Upstream", hint="192.168.180.252:80"), _p("consumers", "Consumers (клієнти)", hint="через кому"),
        _p("admin_key", "Ключ адміністратора", "secret")]},
    {"key": "b24-client", "title": "Клієнт API B24", "description": "Система, що викликає HTTP-сервіс B24 (веб, CheckIN, iRent, Bitrix24)", "params": [
        _p("consumer", "Consumer шлюзу", required=True), _p("token", "Токен (apikey)", "secret"), _p("methods", "Методи API", hint="/orderhire, /payment…")]},
    {"key": "bitrix24", "title": "Bitrix24", "description": "Таск-менеджер (задачі, облік часу, чати)", "params": [
        _p("portal", "Портал", "url", True), _p("webhook", "Вхідний вебхук", "secret"), _p("users", "ID виконавців")]},
    {"key": "event-store", "title": "Event-store / CRM", "description": "BILLS «02 Marketing» (події), ID (профілі, bukovel_id)", "params": [
        _p("server", "Сервер", "url", True, "event-store.bukovel.dev"), _p("api_key", "Ключ API вузла", "secret"),
        _p("product", "PRODUCT (вузол ID)"), _p("start_path", "Початковий шлях (вузол ID)")]},
    {"key": "bills", "title": "BILLS (білінг)", "description": "Вузол «01 BILLS» плану обміну BILLS_BUKOVEL", "params": [
        _p("server", "Сервер", "url", True), _p("billing", "Білінг"), _p("file_mode", "Файловий режим", "bool"),
        _p("cash_tokens", "Токени кас", hint="регістр СоответствияОбъектовИнформационныхБаз, CASHDESKS_W/_S")]},
    {"key": "diia", "title": "Шлюз Дії", "description": "Документи клієнта при прийнятті застави", "params": [
        _p("gateway", "Адреса шлюзу (ДияАдресШлюза)", "url", True), _p("token", "Токен шлюзу (ДияТокенШлюза)", "secret", True),
        _p("edrpou", "Код ЄДРПОУ організації")]},
    {"key": "hms", "title": "HMS", "description": "Готельна система: послуги карт (/api/hire/card-services)", "params": [
        _p("server", "Сервер (HMS_СерверСинхронизации)", "url", True), _p("token", "Токен", "secret")]},
    {"key": "skidata", "title": "SkiData", "description": "Бази DTA і SDTicket (зовнішні джерела даних, ODBC)", "params": [
        _p("sql_server", "SQL-сервер", required=True), _p("db_dta", "База DTA"), _p("db_ticket", "База SDTicket"),
        _p("login", "Логін", "secret"), _p("password", "Пароль", "secret"), _p("partner_part_id", "SkiHire_PartnerPartID"),
        _p("enabled", "Подключать_SKI_DATA", "bool")]},
    {"key": "itsm", "title": "ITSM (GLPI)", "description": "Заявки й сповіщення ITSM", "params": [
        _p("url", "URL", "url", True), _p("port", "Порт", "number"), _p("token", "Токен", "secret")]},
    {"key": "poll", "title": "Сервіс опитувань (POLL)", "description": "Анкети клієнтів", "params": [
        _p("server", "Сервер", "url", True), _p("key", "KEY (X-Api-Key)", "secret"), _p("template", "Шаблон опитування"),
        _p("pool", "Мінімальний розмір пулу", "number")]},
    {"key": "reservation-web", "title": "Веб «Резервування»", "description": "Сайт бронювання; 1С шле йому вебхук відкриття/закриття складу", "params": [
        _p("webhook", "Адреса вебхука (АдресВебХукаРезервирования)", "url", True), _p("webhook_token", "Токен вебхука", "secret"),
        _p("site", "Адреса сайту", "url")]},
    {"key": "webcheck", "title": "ВебЧек ПРРО", "description": "Програмний РРО (COM WebCheck.ClassFiscal / WebCheckServer.ClassFiscal)", "params": [
        _p("mode", "Режим", "select", True, options=["локальний", "серверний"]), _p("fiscal_number", "Фіскальний номер"),
        _p("version", "Версія ВебЧек")]},
    {"key": "pos-terminal", "title": "POS-термінал банку", "description": "COM CardPay.PosApi", "params": [
        _p("driver", "Драйвер", hint="CardPay.PosApi"), _p("address", "IP-адреса / id@сервер"), _p("port", "Порт", "number")]},
    {"key": "sms", "title": "SMS-провайдер", "description": "GMS, SvitSMS, TurboSMS, AlphaSMS", "params": [
        _p("provider", "Провайдер (ПровайдерSMS)", "select", True, options=["GMS", "SvitSMS", "TurboSMS", "AlphaSMS"]),
        # 1.85.0: where the messages go and from which host of the contour they are sent
        _p("gateway_url", "Хост відправки (API провайдера)", "url", True, "https://api.turbosms.ua, https://api.gmsu.ua…"),
        _p("send_host", "Вузол, з якого відправляють", "node", hint="сервер 1С, що викликає API провайдера"),
        _p("sender", "Підпис відправника (альфа-ім'я)"),
        _p("login", "Логін шлюзу", "secret"), _p("password", "Пароль шлюзу", "secret")]},
    {"key": "gitlab", "title": "GitLab", "description": "Репозиторії, CI/CD, issue", "params": [
        _p("url", "Адреса", "url", True), _p("projects", "Проєкти", hint="ski_hire/DEV/core…"), _p("token", "Токен", "secret")]},
    {"key": "other", "title": "Інша система", "description": "Без обов'язкових параметрів", "params": []},
]


def normalize(raw: Any) -> tuple[list[dict[str, Any]], list[str]]:
    """The types a person gave -> the types to keep, and what is wrong (empty - they can be kept)."""
    out, errors, keys = [], [], set()
    for index, item in enumerate(raw if isinstance(raw, list) else []):
        if not isinstance(item, dict):
            continue
        where = f"Тип {index + 1}"
        key = str(item.get("key") or "").strip().lower()
        title = str(item.get("title") or "").strip()[:80]
        if not KEY_RE.match(key):
            errors.append(f"{where}: ключ - малі латинські літери, цифри, «_», «-» (до 40)")
        elif key in keys:
            errors.append(f"{where}: ключ «{key}» уже є")
        keys.add(key)
        if not title:
            errors.append(f"{where}: потрібна назва")
        params, names = [], set()
        for number, param in enumerate(item.get("params") if isinstance(item.get("params"), list) else []):
            if not isinstance(param, dict):
                continue
            pkey = str(param.get("key") or "").strip().lower()
            kind = str(param.get("kind") or "text")
            if not KEY_RE.match(pkey) or pkey in names:
                errors.append(f"{where}, параметр {number + 1}: ключ - малі латинські літери, цифри, «_», «-», без повторів")
            names.add(pkey)
            if kind not in KINDS:
                errors.append(f"{where}, параметр {pkey}: вид - {', '.join(KINDS)}")
            raw_options = param.get("options") or []
            if isinstance(raw_options, str):
                raw_options = raw_options.split(",")
            options = [str(option).strip() for option in raw_options if str(option).strip()] if kind == "select" else []
            if kind == "select" and not options:
                errors.append(f"{where}, параметр {pkey}: для вибору потрібні варіанти")
            row = {"key": pkey, "title": str(param.get("title") or pkey).strip()[:80], "kind": kind, "required": bool(param.get("required"))}
            if str(param.get("hint") or "").strip():
                row["hint"] = str(param["hint"]).strip()[:200]
            if options:
                row["options"] = options[:30]
            params.append(row)
        out.append({"key": key, "title": title, "description": str(item.get("description") or "").strip()[:300], "params": params})
    if not out and not errors:
        errors.append("Потрібен хоча б один тип")
    return out, errors


def missing(element: dict[str, Any], types: list[dict[str, Any]]) -> list[str]:
    """The required parameters of the type of an element that are not filled (titles)."""
    kind = next((item for item in types if item["key"] == element.get("system_type")), None)
    if kind is None:
        return []
    values = element.get("params") if isinstance(element.get("params"), dict) else {}
    return [param["title"] for param in kind["params"] if param.get("required") and values.get(param["key"]) in (None, "", [])]
