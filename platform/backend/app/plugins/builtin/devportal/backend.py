"""Plugin «Задачі Bitrix24» (devportal 0.1.0, Aftertime 1.9.0): tasks by type and time by day, read-only.

Bitrix24 is the source of the tasks; this plugin only reads it through an incoming webhook (a secret the person enters
in the plugin settings). Written to Bitrix24 are only the messages a person sends from the task card; since 0.7.0 they
are kept in the outbox of the plugin and sent again until Bitrix24 takes them (a tick by each one in the card).
"""

from __future__ import annotations

import base64
import hashlib
import json
import mimetypes
import re
import threading
import time
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.plugins import hooks as points
from app.plugins.records import RecordStore
from app.services.reports import reports_dir

from . import integration as tm

# 0.20.0 (Aftertime 1.81.0, вимога користувача 03.12): the types of the tasks are set by a person in «Розробка →
# Налаштування → Задачі» (key, title, prefixes of the title «[BUG]», color, order) and shown everywhere at once. A type is
# recognized by a prefix in square brackets at the start of the title. TYPES, TYPE_TITLES and TYPE_COLORS are changed in
# place (``set_types``) - the statistics module imports them.
DEFAULT_TYPES = [
    {"key": "incident", "title": "Інциденти", "prefixes": ["INCIDENT", "INDICENT", "INCIDENTS"], "color": "#ff5a5a"},
    {"key": "bug", "title": "Помилки", "prefixes": ["BUG", "BUGS"], "color": "#ff8ab0"},
    {"key": "change", "title": "Запити на зміни", "prefixes": ["CHANGE"], "color": "#64d8cb"},
    {"key": "problem", "title": "Проблеми", "prefixes": ["PROBLEM"], "color": "#ffb547"},
    {"key": "project", "title": "Проєкти", "prefixes": ["PROJECT"], "color": "#d899ff"},
]
OTHER = ("other", "Інше")
OTHER_COLOR = "#9fb3ab"
TYPE_KEY_RE = re.compile(r"^[a-z][a-z0-9_-]{0,19}$")
TYPE_PREFIX_RE = re.compile(r"^[A-Za-zА-Яа-яІіЇїЄєҐґ0-9_ -]{1,30}$")
TYPES: list[tuple[str, str, re.Pattern[str]]] = []
TYPE_TITLES: dict[str, str] = {}
TYPE_COLORS: dict[str, str] = {}


def normalize_types(raw: Any) -> tuple[list[dict[str, Any]], list[str]]:
    """The types as a person gave them -> the types to keep, and what is wrong (an empty list - they can be kept)."""
    out, errors, seen = [], [], set()
    for index, item in enumerate(raw if isinstance(raw, list) else []):
        if not isinstance(item, dict):
            continue
        key = str(item.get("key") or "").strip().lower()
        title = str(item.get("title") or "").strip()[:60]
        prefixes = item.get("prefixes")
        prefixes = [part.strip() for part in (prefixes.split(",") if isinstance(prefixes, str) else prefixes or []) if str(part).strip()]
        color = str(item.get("color") or "").strip() or OTHER_COLOR
        where = f"Тип {index + 1}"
        if not TYPE_KEY_RE.match(key) or key == OTHER[0]:
            errors.append(f"{where}: ключ - малі латинські літери, цифри, «_», «-», до 20 символів (не «other»)")
        elif key in seen:
            errors.append(f"{where}: ключ «{key}» уже є")
        if not title:
            errors.append(f"{where}: потрібна назва")
        if not prefixes:
            errors.append(f"{where}: потрібен хоча б один префікс (напр. BUG для «[BUG] …»)")
        bad = [part for part in prefixes if not TYPE_PREFIX_RE.match(part)]
        if bad:
            errors.append(f"{where}: префікс «{bad[0]}» - літери, цифри, «_», «-», пробіл")
        if not re.match(r"^#[0-9a-fA-F]{6}$", color):
            errors.append(f"{where}: колір - #rrggbb")
        seen.add(key)
        out.append({"key": key, "title": title, "prefixes": [part.upper() for part in prefixes][:10], "color": color.lower()})
    if not out and not errors:
        errors.append("Потрібен хоча б один тип")
    return out, errors


def set_types(types: list[dict[str, Any]]) -> None:
    TYPES[:] = [(item["key"], item["title"], re.compile(r"^\s*\[\s*(" + "|".join(re.escape(part) for part in item["prefixes"]) + r")\s*\]", re.I))
                for item in types]
    TYPE_TITLES.clear()
    TYPE_TITLES.update({item["key"]: item["title"] for item in types} | {OTHER[0]: OTHER[1]})
    TYPE_COLORS.clear()
    TYPE_COLORS.update({item["key"]: item["color"] for item in types} | {OTHER[0]: OTHER_COLOR})


set_types(DEFAULT_TYPES)
# 1.86.1: the states of tasks.v2 (the timer) in words
V2_STATUS = {"new": "Нова", "pending": "Очікує на виконання", "in_progress": "Виконується", "supposedly_completed": "Очікує на контроль",
             "completed": "Завершена", "deferred": "Відкладена", "declined": "Відхилена"}
STATUS_TITLES = {1: "Нова", 2: "Очікує на виконання", 3: "Виконується", 4: "Очікує на контроль",
                 5: "Завершена", 6: "Відкладена", 7: "Відхилена"}
CLOSED = {4, 5, 7}
BULK_ENTRY_SECONDS = 4 * 3600    # one entry this long was surely put in for several days at once
BULK_DAY_SECONDS = 12 * 3600     # nobody works this long in a day: the date is the day of entering, not of work
TASK_SELECT = ["ID", "TITLE", "STATUS", "REAL_STATUS", "STAGE_ID", "GROUP_ID", "RESPONSIBLE_ID", "CREATED_BY",
               "DEADLINE", "CHANGED_DATE", "CREATED_DATE", "CLOSED_DATE", "TIME_SPENT_IN_LOGS"]


def classify(title: str) -> str:
    for key, _, pattern in TYPES:
        if pattern.search(title or ""):
            return key
    return OTHER[0]


def clean_title(title: str) -> str:
    """The title without its type prefix (the type is shown apart)."""
    return re.sub(r"^\s*\[[^\]]{2,20}\]\s*:?\s*", "", title or "").strip() or (title or "")


class B24Error(Exception):
    pass


class B24Client:
    """Minimal REST client of an incoming webhook (``https://<portal>/rest/<user>/<code>/``)."""

    def __init__(self, webhook: str, transport: httpx.BaseTransport | None = None, timeout: float = 30):
        webhook = webhook.strip()
        parts = urlsplit(webhook)
        if parts.scheme not in ("http", "https") or "/rest/" not in parts.path:
            raise B24Error("Вебхук має вигляд https://<портал>/rest/<користувач>/<код>/")
        self.base = webhook.rstrip("/") + "/"
        self.portal = f"{parts.scheme}://{parts.netloc}"
        self.http = httpx.Client(timeout=timeout, transport=transport)

    def call(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        try:
            response = self.http.post(f"{self.base}{method}.json", json=params or {})
        except httpx.HTTPError as error:
            raise B24Error(f"Bitrix24 недоступний: {type(error).__name__}") from None
        try:
            payload = response.json()
        except ValueError:
            raise B24Error(f"Bitrix24 {method}: HTTP {response.status_code}") from None
        if "error" in payload:
            raise B24Error(f"Bitrix24 {method}: {payload.get('error')} {payload.get('error_description') or ''}".strip())
        return payload

    def tasks(self, task_filter: dict[str, Any], limit: int = 500) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        start = 0
        while True:
            payload = self.call("tasks.task.list", {"filter": task_filter, "select": TASK_SELECT,
                                                    "order": {"CHANGED_DATE": "desc"}, "start": start})
            found.extend((payload.get("result") or {}).get("tasks") or [])
            start = payload.get("next")
            if not start or len(found) >= limit:
                return found[:limit]

    def batch(self, commands: dict[str, str]) -> dict[str, Any]:
        """Runs read commands 50 at a time; returns their results by key."""
        results: dict[str, Any] = {}
        keys = list(commands)
        for index in range(0, len(keys), 50):
            chunk = {key: commands[key] for key in keys[index:index + 50]}
            payload = self.call("batch", {"halt": 0, "cmd": chunk})
            inner = payload.get("result") or {}
            results.update(inner.get("result") or {})
            errors = inner.get("result_error") or {}
            if errors and not inner.get("result"):
                raise B24Error(f"Bitrix24 batch: {next(iter(errors.values()))}")
        return results


def _int(value: Any) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _status(task: dict[str, Any]) -> int:
    return _int(task.get("realStatus") or task.get("status"))


def task_view(task: dict[str, Any], stages: dict[int, str], portal: str, now: datetime) -> dict[str, Any]:
    status = _status(task)
    deadline = task.get("deadline")
    overdue = bool(deadline and status not in CLOSED and datetime.fromisoformat(deadline) < now)
    responsible = task.get("responsible") if isinstance(task.get("responsible"), dict) else {}
    responsible_id = _int(task.get("responsibleId") or responsible.get("id"))
    return {
        "id": _int(task.get("id")),
        "title": task.get("title") or "",
        "name": clean_title(task.get("title") or ""),
        "type": classify(task.get("title") or ""),
        "status": status,
        "status_title": STATUS_TITLES.get(status, str(status)),
        "open": status not in CLOSED,
        "stage_id": _int(task.get("stageId")),
        "stage": stages.get(_int(task.get("stageId"))) or "",
        "group_id": _int(task.get("groupId")),
        "deadline": deadline,
        "overdue": overdue,
        "responsible_id": responsible_id,
        "responsible": responsible.get("name") or "",
        "time_spent_seconds": _int(task.get("timeSpentInLogs")),
        "changed": task.get("changedDate"),
        "url": f"{portal}/company/personal/user/{responsible_id or 0}/tasks/task/view/{_int(task.get('id'))}/",
    }


def summarize_time(entries: list[dict[str, Any]], tasks: dict[int, dict[str, Any]], users: set[int],
                   since: date, until: date) -> dict[str, Any]:
    """Time entries of the people by day; bulk entries (and days) are marked: their date is not the day of work."""
    days: dict[str, dict[str, Any]] = {}
    total = 0
    for entry in entries:
        if _int(entry.get("USER_ID")) not in users:
            continue
        created = str(entry.get("CREATED_DATE") or "")
        day = created[:10]
        try:
            if not since <= date.fromisoformat(day) <= until:
                continue
        except ValueError:
            continue
        seconds = _int(entry.get("SECONDS"))
        task_id = _int(entry.get("TASK_ID"))
        task = tasks.get(task_id) or {}
        bucket = days.setdefault(day, {"date": day, "seconds": 0, "items": []})
        bucket["seconds"] += seconds
        bucket["items"].append({
            "task_id": task_id, "title": task.get("name") or task.get("title") or str(task_id),
            "type": task.get("type") or classify(task.get("title") or ""), "url": task.get("url") or "",
            "seconds": seconds, "created": created, "comment": str(entry.get("COMMENT_TEXT") or "")[:500],
            "user_id": _int(entry.get("USER_ID")), "bulk": seconds > BULK_ENTRY_SECONDS,
        })
        total += seconds
    ordered = []
    cursor = since
    while cursor <= until:
        key = cursor.isoformat()
        bucket = days.get(key) or {"date": key, "seconds": 0, "items": []}
        bucket["items"].sort(key=lambda item: -item["seconds"])
        bucket["bulk"] = bucket["seconds"] > BULK_DAY_SECONDS or any(item["bulk"] for item in bucket["items"])
        bucket["weekday"] = cursor.isoweekday()
        ordered.append(bucket)
        cursor += timedelta(days=1)
    return {"since": since.isoformat(), "until": until.isoformat(), "total_seconds": total, "days": ordered}


COMMENT_LIMIT = 200
DETAIL_SELECT = ["DESCRIPTION", "CHAT_ID", "ACCOMPLICES", "AUDITORS", "PRIORITY", "TIME_ESTIMATE", "START_DATE_PLAN",
                 "END_DATE_PLAN", "DATE_START", "TAGS", "UF_TASK_WEBDAV_FILES"]
PRIORITY_TITLES = {0: "низький", 1: "звичайний", 2: "високий"}


def person(raw: Any, portal: str) -> dict[str, Any] | None:
    """A participant of a task as Bitrix24 gives it (creator, responsible, *Data): id, name, avatar, position."""
    if not isinstance(raw, dict) or not _int(raw.get("id")):
        return None
    icon = str(raw.get("icon") or "")
    if icon.startswith("/"):
        icon = portal + icon
    return {"id": _int(raw.get("id")), "name": str(raw.get("name") or ""), "icon": icon if "default_avatar" not in icon else "",
            "position": str(raw.get("workPosition") or ""), "url": portal + str(raw.get("link") or "") if raw.get("link") else ""}


def participants(task: dict[str, Any], portal: str) -> dict[str, Any]:
    """0.4.0: who takes part in a task - the creator, the responsible, co-executors and observers."""
    def many(key: str) -> list[dict[str, Any]]:
        data = task.get(key)
        values = data.values() if isinstance(data, dict) else data if isinstance(data, list) else []
        return [row for row in (person(item, portal) for item in values) if row]

    return {"creator": person(task.get("creator"), portal), "responsible": person(task.get("responsible"), portal),
            "accomplices": many("accomplicesData"), "auditors": many("auditorsData")}


def parameters(task: dict[str, Any]) -> dict[str, Any]:
    """0.4.0: the dates and numbers of a task (as in the card of Bitrix24)."""
    tags = task.get("tags")
    group = task.get("group") if isinstance(task.get("group"), dict) else {}
    return {"priority": PRIORITY_TITLES.get(_int(task.get("priority")), str(task.get("priority") or "")),
            "time_estimate_seconds": _int(task.get("timeEstimate")), "start_plan": task.get("startDatePlan"),
            "end_plan": task.get("endDatePlan"), "started": task.get("dateStart"), "changed": task.get("changedDate"),
            "project": str(group.get("name") or ""),
            "tags": [str(item.get("title") or "") for item in (tags.values() if isinstance(tags, dict) else tags or []) if isinstance(item, dict)]}


# 0.9.0 (Aftertime 1.37.0): the files of the chat messages (pictures first of all). im.dialog.messages.get gives each
# message ``params.FILE_ID`` and the whole answer ``files``; their urlShow/urlDownload open only with a session of the
# portal, so Aftertime gives the file itself (GET /files/{id}: disk.file.get -> DOWNLOAD_URL of the webhook). The
# DOWNLOAD_URL carries the secret of the webhook and never goes to the browser.
FILE_MAX_BYTES = 20 * 1024 * 1024
FILE_CACHE_BYTES = 64 * 1024 * 1024
INLINE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "application/pdf"}


def message_files(message: dict[str, Any], files: dict[int, dict[str, Any]]) -> list[dict[str, Any]]:
    params = message.get("params") if isinstance(message.get("params"), dict) else {}
    raw = params.get("FILE_ID") or []
    ids = [_int(value) for value in (raw if isinstance(raw, list) else [raw])]
    found = []
    for file_id in ids:
        item = files.get(file_id)
        if not file_id or not item:
            continue
        image = item.get("image") if isinstance(item.get("image"), dict) else {}
        found.append({"id": file_id, "name": str(item.get("name") or f"файл {file_id}"), "type": str(item.get("type") or "file"),
                      "size": _int(item.get("size")), "width": _int(image.get("width")), "height": _int(image.get("height"))})
    return found


def media_type(name: str) -> str:
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


def task_comments(b24: B24Client, task_id: int, chat_id: int) -> tuple[list[dict[str, Any]], str, str]:
    """Comments of a task, oldest first: the messages of the task chat (tasks of the new kind) or, for the old kind,
    ``task.commentitem.getlist``. Returns (comments, source, problem) - a problem does not fail the whole card."""
    problem = ""
    if chat_id:
        try:
            result = b24.call("im.dialog.messages.get", {"DIALOG_ID": f"chat{chat_id}", "LIMIT": 50}).get("result") or {}
            people = {_int(user.get("id")): str(user.get("name") or "") for user in result.get("users") or []}
            avatars = {_int(user.get("id")): str(user.get("avatar") or "") for user in result.get("users") or []}
            files = {_int(item.get("id")): item for item in result.get("files") or [] if isinstance(item, dict)}
            rows = [{"id": _int(item.get("id")), "author_id": _int(item.get("author_id")),
                     "avatar": avatars.get(_int(item.get("author_id"))) or "",
                     "author": people.get(_int(item.get("author_id"))) or ("" if _int(item.get("author_id")) else "система"),
                     "date": item.get("date"), "text": str(item.get("text") or ""), "system": not _int(item.get("author_id")),
                     "files": message_files(item, files), **message_flags(item)}
                    for item in result.get("messages") or []]
            rows.sort(key=lambda row: row["id"])
            return rows, "chat", ""
        except B24Error as error:
            problem = f"Чат задачі не прочитано ({error}); вебхуку потрібне право im"
    try:
        result = b24.call("task.commentitem.getlist", {"TASKID": task_id, "ORDER": {"ID": "asc"}}).get("result") or []
    except B24Error as error:
        return [], "", problem or str(error)
    rows = [{"id": _int(item.get("ID")), "author_id": _int(item.get("AUTHOR_ID")), "author": str(item.get("AUTHOR_NAME") or ""),
             "date": item.get("POST_DATE"), "text": str(item.get("POST_MESSAGE") or ""), "system": False}
            for item in (result if isinstance(result, list) else [])[-COMMENT_LIMIT:]]
    return rows, "comments", problem


# 0.10.0 (Aftertime 1.39.0, B24 26088): the attachments of a task (field UF_TASK_WEBDAV_FILES - ids of attached objects
# of the disk). Each reading of the task card is a synchronization: disk.attachedObject.get gives the name, size and the
# DOWNLOAD_URL of the webhook; a file not kept yet (or of another size) is downloaded into
# <REPORTS_DIR>/devportal-task-files/<task>/ and the list goes to index.json there. The card opens the kept copy
# (GET /tasks/{task}/attachments/{id}), the agent of the task gets the copies in its task folder (point agent_files).
ATTACHMENTS_DIR = "devportal-task-files"
AGENT_FILES_MAX_BYTES = 50 * 1024 * 1024


def attachments_root() -> Path:
    return reports_dir() / ATTACHMENTS_DIR


def safe_name(name: str) -> str:
    """A file name that is safe on Windows and Linux (the agent gets the file under it)."""
    clean = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", str(name or "")).strip(" .")
    return clean[:120] or "file"


def file_kind(name: str) -> str:
    return "image" if media_type(name).startswith("image/") else "file"


def stored_attachments(task_id: int, root: Path | None = None) -> list[dict[str, Any]]:
    """The attachments of the task as the last synchronization left them (empty - never synchronized)."""
    index = (root or attachments_root()) / str(int(task_id)) / "index.json"
    try:
        data = json.loads(index.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [item for item in data if isinstance(item, dict)] if isinstance(data, list) else []


def attachment_file(task_id: int, item: dict[str, Any], root: Path | None = None) -> Path:
    return (root or attachments_root()) / str(int(task_id)) / f"{_int(item.get('id'))}-{safe_name(str(item.get('name') or ''))}"


def sync_attachments(b24: B24Client, task_id: int, ids: Any, root: Path | None = None) -> list[dict[str, Any]]:
    """Reads the attached objects of a task and keeps a copy of each file; returns the list for the card.
    A file that failed has ``stored: False`` and ``error`` - the others are kept all the same."""
    wanted = [_int(value) for value in (ids if isinstance(ids, list) else [ids] if ids else []) if _int(value)]
    folder = (root or attachments_root()) / str(int(task_id))
    if not wanted:
        if (folder / "index.json").exists():
            (folder / "index.json").write_text("[]", encoding="utf-8")
        return []
    answers = b24.batch({f"a{value}": f"disk.attachedObject.get?id={value}" for value in wanted})
    folder.mkdir(parents=True, exist_ok=True)
    items: list[dict[str, Any]] = []
    for value in wanted:
        info = answers.get(f"a{value}") if isinstance(answers.get(f"a{value}"), dict) else {}
        name = str(info.get("NAME") or f"файл {value}")
        item = {"id": value, "name": name, "type": file_kind(name), "size": _int(info.get("SIZE")),
                "created": info.get("CREATE_TIME"), "stored": False, "error": ""}
        target = attachment_file(task_id, item, root)
        url = str(info.get("DOWNLOAD_URL") or "")
        if not info:
            item["error"] = "Bitrix24 не віддав вкладення (вебхуку потрібне право disk)"
        elif item["size"] > FILE_MAX_BYTES:
            item["error"] = f"файл більший за {FILE_MAX_BYTES // 1024 // 1024} МБ: відкрийте його в Bitrix24"
        elif target.exists() and target.stat().st_size == item["size"]:
            item["stored"] = True
        elif not url:
            item["error"] = "Bitrix24 не дав посилання на файл"
        else:
            try:
                response = b24.http.get(url, follow_redirects=True)
                if response.status_code != 200:
                    item["error"] = f"файл не завантажено: HTTP {response.status_code}"
                else:
                    target.write_bytes(response.content)
                    item["size"], item["stored"] = len(response.content), True
            except httpx.HTTPError as error:
                item["error"] = f"файл не завантажено: {type(error).__name__}"
        items.append(item)
    (folder / "index.json").write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    return items


def file_response(name: str, content: bytes) -> Response:
    kind = media_type(name)
    # a picture or PDF opens in the browser; anything else (SVG and HTML too - they could run scripts) is downloaded
    disposition = "inline" if kind in INLINE_TYPES else "attachment"
    return Response(content, media_type=kind, headers={
        "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(name)}"})


# 0.11.0 (Aftertime 1.42.0): reply, mention and edit, as in Bitrix24.
# A reply is the quote Bitrix24 itself writes (reply / quote in the chat of this portal): a line of dashes, the author
# with the date and the link #chat<chat>/<message>, the text quoted, a line of dashes, then the answer. Bitrix24 shows it
# as a quote and any version of the portal takes it (no REPLY_ID). A mention is [USER=<id>]Name[/USER].
QUOTE_LINE = "-" * 54
QUOTE_BLOCK = re.compile(r"-{20,}\n[^\n]*\n[\s\S]*?\n-{20,}\n?")
QUOTE_MAX = 1000
KYIV = timedelta(hours=2)


def message_flags(message: dict[str, Any]) -> dict[str, Any]:
    params = message.get("params") if isinstance(message.get("params"), dict) else {}
    return {"edited": params.get("IS_EDITED") == "Y", "deleted": params.get("IS_DELETED") == "Y"}


def quote_moment(value: Any) -> str:
    moment = _moment(value)
    if moment is None:
        return str(value or "")
    return (moment.astimezone(UTC) + KYIV).strftime("%d.%m.%Y %H:%M")


def quoted(text: str, reply: dict[str, Any], chat_id: int) -> str:
    """The text of a reply: the quote of the message (without its own quotes, at most QUOTE_MAX characters) and the answer."""
    body = QUOTE_BLOCK.sub("", str(reply.get("text") or "")).strip()
    if len(body) > QUOTE_MAX:
        body = body[:QUOTE_MAX].rstrip() + "…"
    head = f"{str(reply.get('author') or '').strip() or 'Повідомлення'} [{quote_moment(reply.get('date'))}]"
    message_id = _int(reply.get("id"))
    if chat_id and message_id:
        head += f" #chat{chat_id}/{message_id}"
    return f"{QUOTE_LINE}\n{head}\n{body or '…'}\n{QUOTE_LINE}\n{text}"


def person_hint(raw: dict[str, Any]) -> dict[str, Any]:
    """A person found for a mention (im.search.user.list): enough for the list under the field."""
    return {"id": _int(raw.get("id")), "name": str(raw.get("name") or ""), "position": str(raw.get("work_position") or ""),
            "icon": str(raw.get("avatar") or ""), "active": raw.get("active", True) is not False}


def edit_message(b24: B24Client, task_id: int, message_id: int, text: str, where: str) -> None:
    """Changes a message of the owner of the webhook in Bitrix24: the chat of the task or a comment (old kind).
    Bitrix24 itself lets change only one's own messages."""
    if where == "comments":
        result = b24.call("task.commentitem.update", {"TASKID": task_id, "ITEMID": message_id, "FIELDS": {"POST_MESSAGE": text}}).get("result")
    else:
        result = b24.call("im.message.update", {"MESSAGE_ID": message_id, "MESSAGE": text}).get("result")
    if result is False:
        raise B24Error("Bitrix24 не змінив повідомлення (змінювати можна лише свої повідомлення)")


def delete_message(b24: B24Client, task_id: int, message_id: int, where: str) -> None:
    """0.12.0: deletes a message of the owner of the webhook in Bitrix24 (it cannot be brought back). Bitrix24 itself
    lets delete only one's own messages; in the chat it stays as «Це повідомлення було видалено.»."""
    if where == "comments":
        result = b24.call("task.commentitem.delete", {"TASKID": task_id, "ITEMID": message_id}).get("result")
    else:
        result = b24.call("im.message.delete", {"MESSAGE_ID": message_id}).get("result")
    if result is False:
        raise B24Error("Bitrix24 не видалив повідомлення (видаляти можна лише свої повідомлення)")


# 0.7.0 (Aftertime 1.32.0): the outbox. A message written in Aftertime is kept here first and is sent to Bitrix24 until
# it gets there: at once, then again after 30 s, 1 min and every 5 min while Bitrix24 does not take it. The card shows
# a tick by it: pale blue - not yet in Bitrix24, green - in Bitrix24.
OUTBOX = "outbox"
RETRY_SECONDS = [30, 60, 300]
OUTBOX_TICK_SECONDS = 15
SAME_MESSAGE_WINDOW = timedelta(minutes=10)


def outbox_item(task_id: int, text: str, now: datetime) -> dict[str, Any]:
    return {"task_id": task_id, "text": text, "status": "pending", "attempts": 0, "error": "", "b24_id": 0, "where": "",
            "created_at": now.isoformat(), "next_at": now.isoformat(), "last_try_at": None, "synced_at": None}


def _text_key(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _moment(value: Any) -> datetime | None:
    try:
        moment = datetime.fromisoformat(str(value))
    except ValueError:
        return None
    return moment if moment.tzinfo else None


def find_sent(b24: B24Client, task_id: int, chat_id: int, text: str, owner_id: int, since: datetime) -> tuple[int, str] | None:
    """A message an earlier attempt may have left in Bitrix24 although its answer did not come back (a timeout):
    the same text by the owner of the webhook, written not earlier than the message was made in Aftertime."""
    rows, source, _ = task_comments(b24, task_id, chat_id)
    key = _text_key(text)
    for row in reversed(rows):
        moment = _moment(row.get("date"))
        if (not row["system"] and _text_key(row["text"]) == key and (not owner_id or row["author_id"] == owner_id)
                and moment is not None and moment >= since - SAME_MESSAGE_WINDOW):
            return row["id"], source
    return None


def deliver(b24: B24Client, item: dict[str, Any], now: datetime) -> dict[str, Any]:
    """One attempt to put a message of the outbox into Bitrix24; returns the item with its new status."""
    item = {**item, "attempts": int(item.get("attempts") or 0) + 1, "last_try_at": now.isoformat()}
    task_id = _int(item.get("task_id"))
    try:
        task = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "CHAT_ID"]}).get("result") or {}).get("task") or {}
        if not task:
            raise B24Error(f"Задачу {task_id} не знайдено в Bitrix24")
        chat = _int(task.get("chatId"))
        found = None
        if item["attempts"] > 1:  # an earlier attempt may have reached Bitrix24 without an answer: not twice
            owner = _int((b24.call("profile").get("result") or {}).get("ID"))
            found = find_sent(b24, task_id, chat, item["text"], owner, _moment(item.get("created_at")) or now)
        if found:
            message_id, where = found
        elif chat:
            message_id, where = _int(b24.call("im.message.add", {"DIALOG_ID": f"chat{chat}", "MESSAGE": item["text"]}).get("result")), "chat"
        else:
            message_id, where = _int(b24.call("task.commentitem.add", {"TASKID": task_id, "FIELDS": {"POST_MESSAGE": item["text"]}})
                                     .get("result")), "comments"
        if not message_id:
            raise B24Error("Bitrix24 не повернув номер повідомлення")
        return {**item, "status": "synced", "b24_id": message_id, "where": where, "error": "", "synced_at": now.isoformat(),
                "next_at": None}
    except B24Error as error:
        wait = RETRY_SECONDS[min(item["attempts"], len(RETRY_SECONDS)) - 1]
        return {**item, "status": "pending", "error": str(error)[:500], "next_at": (now + timedelta(seconds=wait)).isoformat()}


def outbox_view(key: str, data: dict[str, Any]) -> dict[str, Any]:
    return {"key": key, **{name: data.get(name) for name in ("task_id", "text", "status", "attempts", "error", "b24_id", "where",
                                                              "created_at", "next_at", "last_try_at", "synced_at")}}


PERSON_FIELDS = ("id", "name", "first_name", "last_name", "work_position", "color", "avatar", "gender", "birthday", "status",
                 "idle", "absent", "last_activity_date", "email", "website", "active")


def person_view(raw: dict[str, Any], b24: "B24Client") -> dict[str, Any]:
    """A person of Bitrix24 for the card: who, where, how to reach; the departments with their managers."""
    view = {key: raw.get(key) for key in PERSON_FIELDS}
    view["phones"] = {key: str(value) for key, value in (raw.get("phones") or {}).items() if value} if isinstance(raw.get("phones"), dict) else {}
    view["url"] = f"{b24.portal}/company/personal/user/{_int(raw.get('id'))}/"
    departments: list[dict[str, Any]] = []
    ids = [_int(item) for item in raw.get("departments") or [] if _int(item)]
    if ids:
        try:
            found = b24.call("im.department.get", {"ID": ids}).get("result") or []
        except B24Error:
            found = []
        for item in found if isinstance(found, list) else []:
            row = {"id": _int(item.get("id")), "name": str(item.get("name") or ""), "full_name": str(item.get("full_name") or "")}
            manager = _int(item.get("manager_user_id"))
            if manager and manager != _int(raw.get("id")):
                try:
                    boss = b24.call("im.user.get", {"ID": manager}).get("result") or {}
                    row["manager"] = {"id": manager, "name": str(boss.get("name") or "")}
                except B24Error:
                    row["manager"] = {"id": manager, "name": ""}
            departments.append(row)
    view["departments"] = departments
    return view


# 0.15.0 (Aftertime 1.52.0): the rating by managers. The structure of the company comes from im.department.get (the
# rights «im» are enough; department.get would need «department»): a department has its manager and its full name
# «Відділ 1С / Департамент ІТ-технологій» - the parent is the department whose full name is the rest of it. The people
# of a manager are the employees (im.department.employees.get) of every department he heads and of all below them.
DEPARTMENT_CHUNK = 300      # ids asked in one call of im.department.get
DEPARTMENT_GAP = 600        # the scan stops this many ids past the last department found
DEPARTMENT_MAX_ID = 20000
MANAGERS_MAX_PEOPLE = 150   # more people - too many calls to Bitrix24 for one statistic


def department_tree(rows: list[dict[str, Any]], employees: dict[str, Any] | None = None) -> dict[int, dict[str, Any]]:
    """Departments by id with ``parent_id`` (0 - top or not found) and ``employees`` (ids of people)."""
    found: dict[int, dict[str, Any]] = {}
    for raw in rows:
        dep_id = _int(raw.get("id")) if isinstance(raw, dict) else 0
        if dep_id:
            found[dep_id] = {"id": dep_id, "name": str(raw.get("name") or ""),
                             "full_name": str(raw.get("full_name") or raw.get("name") or ""),
                             "manager_id": _int(raw.get("manager_user_id")), "parent_id": 0, "employees": []}
    by_full: dict[str, list[int]] = {}
    for item in found.values():
        by_full.setdefault(item["full_name"], []).append(item["id"])
    for item in found.values():
        parts = item["full_name"].split(" / ")
        if len(parts) > 1:
            parents = by_full.get(" / ".join(parts[1:])) or []
            if len(parents) == 1 and parents[0] != item["id"]:
                item["parent_id"] = parents[0]
    for key, people in (employees or {}).items():
        if _int(key) in found and isinstance(people, list):
            found[_int(key)]["employees"] = [_int(person) for person in people if _int(person)]
    return found


def manager_head(departments: dict[int, dict[str, Any]], dep_id: int, user: int) -> int:
    """The immediate manager of a person of a department: its head, or (for the head himself, or a department with
    no head) the first head above."""
    cursor, steps = dep_id, 0
    while cursor in departments and steps < 50:
        head = departments[cursor]["manager_id"]
        if head and head != user:
            return head
        cursor, steps = departments[cursor]["parent_id"], steps + 1
    return 0


def team_of_managers(departments: dict[int, dict[str, Any]], managers: list[int]) -> dict[int, dict[str, Any]]:
    """The people under the managers (them too): ``{user: {manager_id, group_id, department_id}}``. ``group_id`` - whom
    the person is shown under: the immediate manager, or the person himself when he is one of the managers chosen or
    his head is outside the people counted."""
    chosen = set(managers)
    children: dict[int, list[int]] = {}
    for item in departments.values():
        if item["parent_id"]:
            children.setdefault(item["parent_id"], []).append(item["id"])
    queue = sorted(item["id"] for item in departments.values() if item["manager_id"] in chosen)
    order: list[int] = []
    while queue:
        dep_id = queue.pop(0)
        if dep_id in order:
            continue
        order.append(dep_id)
        queue.extend(sorted(children.get(dep_id, [])))
    team: dict[int, dict[str, Any]] = {}
    for dep_id in order:
        item = departments[dep_id]
        for user in ([item["manager_id"]] if item["manager_id"] in chosen else []) + item["employees"]:
            if user and user not in team:
                team[user] = {"manager_id": manager_head(departments, dep_id, user), "department_id": dep_id}
    for user in managers:  # a manager chosen who heads no department is counted alone
        team.setdefault(user, {"manager_id": 0, "department_id": 0})
    for user, row in team.items():
        row["group_id"] = user if user in chosen or row["manager_id"] not in team else row["manager_id"]
    return team


class Cache:
    def __init__(self) -> None:
        self.items: dict[str, tuple[float, Any]] = {}

    def get(self, key: str, ttl: float) -> Any:
        hit = self.items.get(key)
        return hit[1] if hit and time.monotonic() - hit[0] < ttl else None

    def put(self, key: str, value: Any) -> Any:
        self.items[key] = (time.monotonic(), value)
        return value


def router(ctx: Any) -> APIRouter:
    api = APIRouter()
    cache = Cache()
    sending = threading.Lock()
    shown_files: set[int] = set()                     # 0.9.0: only files of the chats read here are given out
    file_cache: dict[int, tuple[str, bytes]] = {}     # the last files given, at most FILE_CACHE_BYTES
    file_lock = threading.Lock()

    def active(db: Session) -> tm.TaskIntegration:
        """0.20.0: the integration module of the task manager (setting «integration», Bitrix24 by default)."""
        try:
            return tm.make(ctx.settings(db), lambda key: ctx.secret(db, key))
        except tm.IntegrationError as error:
            raise HTTPException(409, str(error)) from None

    def client(db: Session) -> B24Client:
        # 0.20.0: the chat, attachments, people, timer and time are code of the Bitrix24 module - only while it is active
        module = active(db)
        if module.id != "bitrix24":
            raise HTTPException(409, f"Це можливість модуля інтеграції Bitrix24; активний модуль «{module.title}» її не має")
        webhook = ctx.secret(db, "webhook")
        if not webhook:
            raise HTTPException(409, "Не задано вебхук Bitrix24: «Розробка → Плагіни → Задачі Bitrix24»")
        try:
            return B24Client(webhook)
        except B24Error as error:
            raise HTTPException(422, str(error)) from None

    def users(db: Session, b24: B24Client) -> list[int]:
        raw = str(ctx.settings(db).get("user_ids") or "")
        ids = [int(part) for part in re.split(r"[\s,;]+", raw) if part.isdigit()]
        if ids:
            return ids
        return [_int((b24.call("profile").get("result") or {}).get("ID"))]

    def owner_of(b24: B24Client) -> int:
        """0.11.0: the owner of the webhook - whose messages the card lets change (cached for an hour)."""
        if (hit := cache.get("owner", 3600)) is not None:
            return hit
        try:
            return cache.put("owner", _int((b24.call("profile").get("result") or {}).get("ID")))
        except B24Error:
            return 0

    def names_of(b24: B24Client, ids: list[int]) -> dict[str, str]:
        """0.13.0: names of the people counted (the choice of a person in «Статистика»), by im.user.get - the rights
        «im» of the webhook are enough. Cached for an hour; a name that is not found stays empty."""
        key = "names:" + ",".join(str(item) for item in sorted(ids))
        if (hit := cache.get(key, 3600)) is not None:
            return hit
        try:
            found = b24.batch({f"u{item}": f"im.user.get?ID={item}" for item in ids})
        except B24Error:
            return {str(item): "" for item in ids}
        return cache.put(key, {str(item): str((found.get(f"u{item}") if isinstance(found.get(f"u{item}"), dict) else {}).get("name") or "")
                               for item in ids})

    def structure_of(b24: B24Client, refresh: bool = False) -> dict[int, dict[str, Any]]:
        """0.15.0: the departments of the portal with their heads and employees (cached for an hour)."""
        if not refresh and (hit := cache.get("structure", 3600)) is not None:
            return hit
        rows: list[dict[str, Any]] = []
        start, last = 1, 0
        while start <= min(last + DEPARTMENT_GAP, DEPARTMENT_MAX_ID):
            ids = list(range(start, start + DEPARTMENT_CHUNK))
            found = b24.call("im.department.get", {"ID": ids}).get("result") or []
            for raw in found if isinstance(found, list) else []:
                if isinstance(raw, dict) and _int(raw.get("id")):
                    rows.append(raw)
                    last = max(last, _int(raw.get("id")))
            start += DEPARTMENT_CHUNK
        ids = [_int(raw.get("id")) for raw in rows]
        employees: dict[str, Any] = {}
        for index in range(0, len(ids), 50):
            part = b24.call("im.department.employees.get", {"ID": ids[index:index + 50], "USER_DATA": "N"}).get("result") or {}
            employees.update(part if isinstance(part, dict) else {})
        return cache.put("structure", department_tree(rows, employees))

    def chosen_managers(raw: str | None) -> list[int]:
        return sorted({int(part) for part in re.split(r"[\s,;]+", raw or "") if part.isdigit()})

    def managers_team(b24: B24Client, managers: list[int]) -> dict[int, dict[str, Any]]:
        team = team_of_managers(structure_of(b24), managers)
        if len(team) > MANAGERS_MAX_PEOPLE:
            raise HTTPException(422, f"У вибраних керівників {len(team)} осіб: рейтинг рахується щонайбільше для "
                                     f"{MANAGERS_MAX_PEOPLE} (виберіть керівників нижчого рівня)")
        return team

    def team_view(team: dict[int, dict[str, Any]]) -> dict[str, Any]:
        return {str(user): row for user, row in team.items()}

    def stages(b24: B24Client, group_ids: set[int]) -> dict[int, str]:
        found: dict[int, str] = {}
        for group in sorted(group_ids):
            try:
                result = b24.call("task.stages.get", {"entityId": group, "isAdmin": False}).get("result") or {}
            except B24Error:
                continue  # no access to the kanban of that project: the stage stays unnamed
            for stage in (result.values() if isinstance(result, dict) else result):
                found[_int(stage.get("ID"))] = str(stage.get("TITLE") or "")
        return found

    attach_lock = threading.Lock()

    def attachments_of(b24: B24Client, task_id: int, ids: Any) -> tuple[list[dict[str, Any]], str]:
        """0.10.0: synchronizes the attachments of a task; if Bitrix24 fails, the copies of the last synchronization."""
        try:
            with attach_lock:
                return sync_attachments(b24, task_id, ids), ""
        except (B24Error, OSError) as error:
            return stored_attachments(task_id), f"Вкладення не синхронізовано ({error}); показано збережені раніше"

    def agent_files(db: Session, session: dict[str, Any]) -> list[dict[str, Any]]:
        """0.10.0, point agent_files: copies of the attachments of the task for the agent (base64), synchronized first."""
        task_id = _int(session.get("task_id"))
        if not task_id:
            return []
        key = f"attach:{task_id}"
        if cache.get(key, float(ctx.settings(db).get("cache_seconds") or 60)) is None and ctx.secret(db, "webhook"):
            try:
                b24 = client(db)
                task = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "UF_TASK_WEBDAV_FILES"]})
                        .get("result") or {}).get("task") or {}
                if task:
                    attachments_of(b24, task_id, task.get("ufTaskWebdavFiles"))
                    cache.put(key, True)
            except (B24Error, HTTPException):
                pass  # the copies of the last synchronization go to the agent
        files, total = [], 0
        for item in stored_attachments(task_id):
            path = attachment_file(task_id, item)
            if not item.get("stored") or not path.is_file():
                continue
            content = path.read_bytes()
            total += len(content)
            if total > AGENT_FILES_MAX_BYTES:
                break
            files.append({"id": _int(item.get("id")), "name": safe_name(str(item.get("name") or "")), "size": len(content),
                          "data": base64.b64encode(content).decode("ascii"), "source": "Bitrix24"})
        return files

    points.register(ctx.id, "agent_files", agent_files)

    def guarded(task: Any) -> Any:
        try:
            return task()
        except B24Error as error:
            raise HTTPException(502, str(error)) from None

    @api.get("/check")
    def check(db: Session = Depends(get_db)) -> dict[str, Any]:
        b24 = client(db)

        def run() -> dict[str, Any]:
            profile = b24.call("profile").get("result") or {}
            scope = b24.call("scope").get("result") or []
            return {"portal": b24.portal, "user_id": _int(profile.get("ID")),
                    "user": f"{profile.get('NAME') or ''} {profile.get('LAST_NAME') or ''}".strip(), "scope": scope}

        return guarded(run)

    types_state = {"at": 0.0}

    def stored_types(db: Session) -> tuple[list[dict[str, Any]], bool]:
        row = RecordStore(db, ctx.id, "config").get("types")
        types = ((row.data or {}).get("types") if row is not None else None) or []
        return (types, True) if types else ([dict(item) for item in DEFAULT_TYPES], False)

    def apply_types(db: Session) -> None:
        """The types of the settings into the classifier (read again at most every 10 s)."""
        if time.monotonic() - types_state["at"] < 10:
            return
        set_types(stored_types(db)[0])
        types_state["at"] = time.monotonic()

    def types_view(db: Session) -> dict[str, Any]:
        types, stored = stored_types(db)
        return {"types": types, "other": {"key": OTHER[0], "title": OTHER[1], "color": OTHER_COLOR}, "custom": stored,
                "defaults": DEFAULT_TYPES}

    @api.get("/config/types")
    def types_get(db: Session = Depends(get_db)) -> dict[str, Any]:
        return types_view(db)

    @api.put("/config/types")
    def types_put(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.20.0: the types of the tasks (``{"types": [{key, title, prefixes, color}]}`` in the order of showing;
        ``{"reset": true}`` - the types out of the box)."""
        store = RecordStore(db, ctx.id, "config")
        if body.get("reset"):
            if store.get("types") is not None:
                store.put("types", {"types": []}, author="person", note="типи за замовчуванням")
        else:
            types, errors = normalize_types(body.get("types"))
            if errors:
                raise HTTPException(422, "; ".join(errors))
            store.put("types", {"types": types}, author="person", note="типи задач")
        types_state["at"] = 0.0
        apply_types(db)
        for item in [item for item in cache.items if item.startswith(("tasks:", "time:", "stats:", "task:"))]:
            cache.items.pop(item, None)
        return types_view(db)

    def colors_view(db: Session, module: tm.TaskIntegration) -> dict[str, Any]:
        """0.20.0: the colors of the stages and statuses - set in the settings of the module, else its own, else automatic."""
        stored, defaults = tm.TaskStore(db, ctx.id).colors(module.id), module.default_colors()
        statuses = [{**item, "color": stored["statuses"].get(item["key"]) or defaults["statuses"].get(item["key"]) or tm.auto_color(item["title"]),
                     "set": item["key"] in stored["statuses"]} for item in module.statuses()]
        titles = sorted(set(tm.TaskStore(db, ctx.id).stage_titles(module.id)) | set(stored["stages"]))
        stages_ = [{"key": title, "title": title, "color": stored["stages"].get(title) or defaults["stages"].get(title) or tm.auto_color(title),
                    "set": title in stored["stages"]} for title in titles]
        return {"integration": module.id, "title": module.title, "statuses": statuses, "stages": stages_}

    @api.get("/tasks")
    def tasks(scope: str = "open", days: int | None = None, refresh: bool = False,
              db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.20.0: the tasks are kept in Aftertime; the integration module of the task manager refreshes them. When the
        module fails (or is not set), the tasks of the last synchronization are given with ``stale`` and ``problem``."""
        settings = ctx.settings(db)
        period = max(1, min(int(days or settings.get("days") or 14), 366))
        module = active(db)
        apply_types(db)
        key = f"tasks:{module.id}:{scope}:{period}:{settings.get('user_ids')}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return {**hit, "colors": colors_view(db, module)}
        store = tm.TaskStore(db, ctx.id)
        list_key = f"{scope}:{period}:{settings.get('user_ids') or ''}"
        problem = module.configured()
        fetched = None
        if not problem:
            try:
                fetched = module.fetch_tasks(scope, period)
            except tm.IntegrationError as error:
                problem = str(error)
        if fetched is not None:
            synced = store.save_list(module.id, list_key, fetched["tasks"], fetched["users"])
            rows, people = fetched["tasks"], fetched["users"]
        else:
            kept = store.load_list(module.id, list_key)
            if kept is None:
                raise HTTPException(502 if module.configured() == "" else 409, problem)
            rows, people, synced = kept["tasks"], kept["users"], kept["synced_at"]
        now = datetime.now(UTC)
        apply_types(db)
        rows = [{**row, "type": classify(row.get("title") or ""),
                 "overdue": bool(row.get("deadline") and row.get("open") and datetime.fromisoformat(row["deadline"]) < now)} for row in rows]
        rows.sort(key=lambda row: (not row["overdue"], row["deadline"] or "9999", -_int(row["id"])))
        counts = {key_: sum(1 for row in rows if row["type"] == key_) for key_ in TYPE_TITLES}
        result = {"fetched_at": synced, "users": people, "scope": scope, "days": period, "types": dict(TYPE_TITLES),
                  "type_colors": dict(TYPE_COLORS), "type_order": list(TYPE_TITLES), "counts": counts,
                  "tasks": rows, "integration": {"id": module.id, "title": module.title, "capabilities": sorted(module.capabilities)},
                  "stale": fetched is None, "problem": problem if fetched is None else ""}
        if fetched is not None:
            cache.put(key, result)
        return {**result, "colors": colors_view(db, module)}

    def stored_task(db: Session, module: tm.TaskIntegration, task_id: str) -> dict[str, Any]:
        row = RecordStore(db, ctx.id, "tasks").get(f"{module.id}:{task_id}")
        if row is None:
            raise HTTPException(404, f"Задачі {task_id} немає серед збережених в Aftertime: оновіть список задач")
        return dict(row.data or {})

    @api.get("/tasks/{task_id}/stages")
    def task_stages(task_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.21.0: the stages the task may be moved to (capability «stages» of the integration module), in their colors."""
        module = active(db)
        if not module.supports("stages"):
            raise HTTPException(409, f"Модуль інтеграції «{module.title}» не змінює стадій")
        task = stored_task(db, module, task_id)
        try:
            stages_ = module.task_stages(task)
        except tm.IntegrationError as error:
            raise HTTPException(502, str(error)) from None
        # the color of a stage as in «Налаштування → Задачі»: set by a person, else of the module, else automatic
        stored, defaults = tm.TaskStore(db, ctx.id).colors(module.id)["stages"], module.default_colors()["stages"]
        color = lambda title: stored.get(title) or defaults.get(title) or tm.auto_color(title)  # noqa: E731
        return {"task_id": task_id, "current": task.get("stage_id"),
                "stages": [{**item, "color": color(item["title"])} for item in stages_]}

    @api.post("/tasks/{task_id}/stage")
    def task_stage_move(task_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.21.0: moves the task to another stage in the task manager (on behalf of the owner of the webhook) and keeps
        the new stage in Aftertime at once; ``{"stage_id": …}``."""
        module = active(db)
        if not module.supports("stages"):
            raise HTTPException(409, f"Модуль інтеграції «{module.title}» не змінює стадій")
        task = stored_task(db, module, task_id)
        try:
            moved = module.move_stage(task, body.get("stage_id"))
        except tm.IntegrationError as error:
            raise HTTPException(502, str(error)) from None
        row = tm.TaskStore(db, ctx.id).update_task(f"{module.id}:{task_id}", moved, note=f"стадія «{moved['stage']}» (змінено в Aftertime)")
        for item in [item for item in cache.items if item.startswith(("tasks:", f"task:{task_id}"))]:
            cache.items.pop(item, None)
        return {"ok": True, **moved, "task": row}

    @api.post("/tasks/{task_id}/complete")
    def task_complete(task_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.22.0: «Завершити» in the card - the task is completed in the task manager (with the control of the creator,
        so it waits for «Затвердити»); the new status is kept in Aftertime at once."""
        module = active(db)
        if not module.supports("complete"):
            raise HTTPException(409, f"Модуль інтеграції «{module.title}» не завершує задач")
        task = stored_task(db, module, task_id)
        try:
            done = module.complete_task(task)
        except tm.IntegrationError as error:
            raise HTTPException(502, str(error)) from None
        patch = {key: done[key] for key in ("status", "status_code", "status_title", "open")}
        row = tm.TaskStore(db, ctx.id).update_task(f"{module.id}:{task_id}", patch, note=f"завершено в Aftertime ({done['status_title']})")
        for item in [item for item in cache.items if item.startswith(("tasks:", f"task:{task_id}", "time:", "stats:"))]:
            cache.items.pop(item, None)
        return {"ok": True, **done, "task": row}

    @api.get("/colors")
    def colors_get(db: Session = Depends(get_db)) -> dict[str, Any]:
        return colors_view(db, active(db))

    @api.put("/colors")
    def colors_put(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.20.0: the colors of the stages (by name) and statuses (by code) of the active module; «#rrggbb», a missing
        key - the color of the module / automatic."""
        module = active(db)
        tm.TaskStore(db, ctx.id).save_colors(module.id, body)
        for item in [item for item in cache.items if item.startswith("tasks:")]:
            cache.items.pop(item, None)
        return colors_view(db, module)

    @api.get("/integration")
    def integration_info(db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.20.0: the active module, the installed ones and what each can do."""
        module = active(db)
        return {"active": module.id, "title": module.title, "problem": module.configured(),
                "capabilities": sorted(module.capabilities), "capability_titles": tm.CAPABILITIES,
                "installed": [{"id": key, "title": cls.title, "capabilities": sorted(cls.capabilities)} for key, cls in tm.INTEGRATIONS.items()]}

    @api.get("/tasks/{task_id}")
    def task_detail(task_id: int, refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """One task with its description and comments (0.3.0): the panel beside the list, without going to Bitrix24."""
        settings = ctx.settings(db)
        key = f"task:{task_id}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return {**hit, "outbox": task_outbox(db, task_id)}
        b24 = client(db)

        def run() -> dict[str, Any]:
            task = (b24.call("tasks.task.get", {"taskId": task_id, "select": TASK_SELECT + DETAIL_SELECT})
                    .get("result") or {}).get("task") or {}
            if not task:
                raise HTTPException(404, f"Задачу {task_id} не знайдено")
            names = stages(b24, {_int(task.get("groupId"))}) if _int(task.get("groupId")) else {}
            view = task_view(task, names, b24.portal, datetime.now(UTC))
            creator = task.get("creator") if isinstance(task.get("creator"), dict) else {}
            comments, source, problem = task_comments(b24, task_id, _int(task.get("chatId")))
            shown_files.update(item["id"] for comment in comments for item in comment.get("files") or [])
            # 0.10.0: the attachments of the task - reading the card synchronizes them (copies kept in Aftertime)
            attachments, attachments_problem = attachments_of(b24, task_id, task.get("ufTaskWebdavFiles"))
            return {**view, "attachments": attachments, "attachments_problem": attachments_problem, "description": str(task.get("description") or ""), "created": task.get("createdDate"),
                    "closed": task.get("closedDate"), "creator": creator.get("name") or "",
                    "comments": comments, "comments_source": source, "comments_problem": problem,
                    "participants": participants(task, b24.portal), "params": parameters(task), "chat_id": _int(task.get("chatId")),
                    "owner_id": owner_of(b24),
                    "fetched_at": datetime.now(UTC).isoformat()}

        return {**cache.put(key, guarded(run)), "outbox": task_outbox(db, task_id)}

    @api.get("/people/{user_id}")
    def person_card(user_id: int, refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.5.0: the card of a person (author of a message, participant): im.user.get + im.department.get - the
        rights «im» of the webhook are enough (user.get needs «user»)."""
        key = f"person:{user_id}"
        if not refresh and (hit := cache.get(key, 300)) is not None:
            return hit
        b24 = client(db)

        def run() -> dict[str, Any]:
            raw = b24.call("im.user.get", {"ID": user_id}).get("result") or {}
            if not raw:
                raise HTTPException(404, f"Користувача {user_id} не знайдено")
            return person_view(raw, b24)

        return cache.put(key, guarded(run))

    @api.get("/files/{file_id}")
    def chat_file(file_id: int, db: Session = Depends(get_db)) -> Response:
        """0.9.0: a file of a message of the task chat (a picture is shown in the card, another file is downloaded).
        Only a file of a chat read through this plugin; Bitrix24 gives it by disk.file.get (right «disk» of the webhook)."""
        if file_id not in shown_files:
            raise HTTPException(404, "Файл не з чату задачі, відкритої в Aftertime: перечитайте картку задачі")
        with file_lock:
            hit = file_cache.get(file_id)
        if hit is None:
            b24 = client(db)

            def run() -> tuple[str, bytes]:
                info = b24.call("disk.file.get", {"id": file_id}).get("result") or {}
                url = str(info.get("DOWNLOAD_URL") or "")
                if not url:
                    raise B24Error("Bitrix24 не дав посилання на файл (вебхуку потрібне право disk)")
                if _int(info.get("SIZE")) > FILE_MAX_BYTES:
                    raise HTTPException(413, f"Файл більший за {FILE_MAX_BYTES // 1024 // 1024} МБ: відкрийте його в Bitrix24")
                try:
                    response = b24.http.get(url, follow_redirects=True)
                except httpx.HTTPError as error:
                    raise B24Error(f"Файл не завантажено: {type(error).__name__}") from None
                if response.status_code != 200:
                    raise B24Error(f"Файл не завантажено: HTTP {response.status_code}")
                return str(info.get("NAME") or f"file-{file_id}"), response.content

            hit = guarded(run)
            with file_lock:
                file_cache[file_id] = hit
                while sum(len(content) for _, content in file_cache.values()) > FILE_CACHE_BYTES and len(file_cache) > 1:
                    file_cache.pop(next(iter(file_cache)))
        name, content = hit
        return file_response(name, content)

    @api.get("/tasks/{task_id}/attachments/{attached_id}")
    def task_attachment(task_id: int, attached_id: int) -> Response:
        """0.10.0: the copy of an attachment of the task kept by the last synchronization (reading the card)."""
        item = next((one for one in stored_attachments(task_id) if _int(one.get("id")) == attached_id), None)
        if item is None:
            raise HTTPException(404, "Вкладення немає серед синхронізованих: перечитайте картку задачі")
        path = attachment_file(task_id, item)
        if not item.get("stored") or not path.is_file():
            raise HTTPException(404, item.get("error") or "Копію вкладення не збережено: перечитайте картку задачі")
        return file_response(str(item.get("name") or path.name), path.read_bytes())

    def outbox(db: Session) -> RecordStore:
        return RecordStore(db, ctx.id, OUTBOX)

    def task_outbox(db: Session, task_id: int) -> list[dict[str, Any]]:
        rows = [outbox_view(row.key, row.data or {}) for row in outbox(db).list() if _int((row.data or {}).get("task_id")) == task_id]
        return sorted(rows, key=lambda row: str(row["created_at"] or ""))

    def attempt(db: Session, b24: B24Client, key: str) -> dict[str, Any] | None:
        """One attempt for one message; the lock keeps the request and the background thread from sending it twice."""
        with sending:
            db.expire_all()
            row = outbox(db).get(key)
            if row is None or (row.data or {}).get("status") != "pending":
                return outbox_view(key, row.data or {}) if row else None
            data = deliver(b24, row.data or {}, datetime.now(UTC))
            row = outbox(db).put(key, data, author="devportal",
                                 note="у Bitrix24" if data["status"] == "synced" else f"спроба {data['attempts']}: {data['error']}")
            if data["status"] == "synced":
                cache.items.pop(f"task:{_int(data.get('task_id'))}", None)
            return outbox_view(key, row.data or {})

    def flush(db: Session) -> int:
        """Sends every message whose next attempt is due; returns how many got to Bitrix24."""
        webhook = ctx.secret(db, "webhook")
        if not webhook or not ctx.state(db).get("enabled"):
            return 0
        now = datetime.now(UTC)
        due = [row.key for row in outbox(db).list() if (row.data or {}).get("status") == "pending"
               and (_moment((row.data or {}).get("next_at")) or now) <= now]
        if not due:
            return 0
        try:
            b24 = B24Client(webhook)
        except B24Error:
            return 0
        return sum(1 for key in due if (attempt(db, b24, key) or {}).get("status") == "synced")

    def background() -> None:
        while True:
            time.sleep(OUTBOX_TICK_SECONDS)
            try:
                with SessionLocal() as db:
                    flush(db)
            except Exception:  # Bitrix24 or the database is down: the next tick tries again
                pass

    def start_background() -> None:
        threading.Thread(target=background, daemon=True, name="devportal-outbox").start()

    api.add_event_handler("startup", start_background)

    @api.post("/tasks/{task_id}/comments")
    def add_comment(task_id: int, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.4.0: a message a person writes in the task card - into the chat of the task (new kind) or as a comment
        (old kind), on behalf of the owner of the webhook. 0.7.0: kept in the outbox first and sent until it gets to
        Bitrix24; an answer with ``status: pending`` is not an error - the message is kept and will be sent again."""
        text = str(body.get("text") or "").strip()
        if not text:
            raise HTTPException(422, "Порожнє повідомлення")
        # 0.11.0: a reply - the quote of the message as Bitrix24 writes it, then the answer
        reply = body.get("reply") if isinstance(body.get("reply"), dict) else None
        if reply:
            text = quoted(text, reply, _int(body.get("chat_id")))
        if len(text) > 10000:
            raise HTTPException(422, "Повідомлення довше за 10000 символів")
        b24 = client(db)
        key = f"{task_id}-{uuid.uuid4().hex}"
        outbox(db).put(key, outbox_item(task_id, text, datetime.now(UTC)), author="person", note="написано в Aftertime")
        item = attempt(db, b24, key) or {}
        cache.items.pop(f"task:{task_id}", None)
        return {"ok": True, "key": key, "status": item.get("status"), "id": item.get("b24_id") or 0, "where": item.get("where") or "",
                "error": item.get("error") or "", "next_at": item.get("next_at"), "outbox": item}

    @api.get("/tasks/{task_id}/outbox")
    def task_outbox_list(task_id: int, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        """0.7.0: the messages of a task written in Aftertime with their status (pending / synced)."""
        return task_outbox(db, task_id)

    # 0.17.0 (Aftertime 1.71.0): the time counter of a task is the timer of Bitrix24 itself (вимога 03.12; 0.16.0 kept
    # its own counter): tasks.v2.Task.Tracking.Timer.start / .stop - the same calls as «Почати» / «Пауза» of the card of
    # Bitrix24, on behalf of the owner of the webhook. Bitrix24 moves the task «У роботу» on the start, writes the entry
    # of time on the stop (source «таймер») and stops the timer of another task when a new one starts.
    def timer_view(b24: B24Client, task_id: int) -> dict[str, Any]:
        task = b24.call("tasks.v2.Task.get", {"task": {"id": task_id}}).get("result") or {}
        owner = owner_of(b24)
        own = [item for item in task.get("timers") or [] if not owner or _int(item.get("userId")) == owner]
        timer = own[0] if own else {}
        started = _int(timer.get("startedAtTs"))
        rights = task.get("rights") or {}
        tracking = bool(task.get("allowsTimeTracking"))
        allowed = tracking and bool(rights.get("timeTracking", True))
        # 1.85.0: why the timer cannot start, and whether the start may switch the time tracking on itself
        can_enable = not tracking and bool(rights.get("edit"))
        reason = "" if allowed else ("У задачі вимкнено облік часу: запуск увімкне його" if can_enable
                                     else "У задачі вимкнено облік часу, а прав змінювати задачу немає" if not tracking
                                     else f"Bitrix24 не дозволяє облік часу для задачі в стані «{V2_STATUS.get(str(task.get('status') or ''), task.get('status') or '?')}»")
        return {"task_id": task_id, "running": bool(started), "allowed": allowed, "tracking": tracking, "can_enable": can_enable,
                "started_at": datetime.fromtimestamp(started, UTC).isoformat() if started else None,
                "seconds": _int(timer.get("seconds")), "time_spent": _int(task.get("timeSpent")), "status": task.get("status") or "",
                "reason": reason, "now": datetime.now(UTC).isoformat()}

    def timer_call(db: Session, task_id: int, action: str) -> dict[str, Any]:
        b24 = client(db)
        try:
            b24.call(f"tasks.v2.Task.Tracking.Timer.{action}", {"task": {"id": task_id}})
        except B24Error as error:
            raise HTTPException(502, f"Таймер Bitrix24 ({'запуск' if action == 'start' else 'зупинка'}): {error}") from None
        for item in [item for item in cache.items if item.startswith(("task:", "tasks:", "time:"))]:
            cache.items.pop(item, None)
        try:
            return timer_view(b24, task_id)
        except B24Error as error:
            raise HTTPException(502, str(error)) from None

    @api.get("/tasks/{task_id}/timer")
    def timer_get(task_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
        try:
            return timer_view(client(db), task_id)
        except B24Error as error:
            raise HTTPException(502, str(error)) from None

    @api.post("/tasks/{task_id}/timer/start")
    def timer_start(task_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.85.0 (вимога користувача 03.12): a task without the time tracking gets it switched on first
        (tasks.task.update ALLOW_TIME_TRACKING=Y - needs the right to edit the task), then the timer of Bitrix24 starts;
        what Bitrix24 refuses comes back as the error (shown beside the button)."""
        b24 = client(db)
        try:
            state = timer_view(b24, task_id)
        except B24Error as error:
            raise HTTPException(502, f"Таймер Bitrix24: {error}") from None
        if not state["tracking"]:
            if not state["can_enable"]:
                raise HTTPException(403, "У задачі вимкнено облік часу, а прав змінювати задачу (ввімкнути його) немає")
            try:
                b24.call("tasks.task.update", {"taskId": task_id, "fields": {"ALLOW_TIME_TRACKING": "Y"}})
            except B24Error as error:
                raise HTTPException(502, f"Облік часу не ввімкнено: {error}") from None
        elif not state["allowed"]:
            raise HTTPException(409, state["reason"])
        return timer_call(db, task_id, "start")

    @api.post("/tasks/{task_id}/timer/stop")
    def timer_stop(task_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
        return timer_call(db, task_id, "stop")

    @api.post("/outbox/{key}/retry")
    def retry_now(key: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.7.0: try a pending message now instead of waiting for its turn."""
        item = attempt(db, client(db), key)
        if item is None:
            raise HTTPException(404, "Повідомлення не знайдено")
        return item

    @api.patch("/tasks/{task_id}/comments/{message_id}")
    def change_comment(task_id: int, message_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.11.0: changes one's own message, as in Bitrix24. ``message_id`` is the id of Bitrix24 or ``outbox-<key>``:
        a message not yet in Bitrix24 is changed in the outbox and goes with the new text."""
        text = str(body.get("text") or "").strip()
        if not text:
            raise HTTPException(422, "Порожнє повідомлення")
        if len(text) > 10000:
            raise HTTPException(422, "Повідомлення довше за 10000 символів")
        with sending:
            db.expire_all()
            if message_id.startswith("outbox-"):
                row = outbox(db).get(message_id[len("outbox-"):])
                if row is None or _int((row.data or {}).get("task_id")) != task_id:
                    raise HTTPException(404, "Повідомлення не знайдено")
            else:
                found = [item for item in outbox(db).list() if _int((item.data or {}).get("task_id")) == task_id
                         and _int((item.data or {}).get("b24_id")) == _int(message_id)]
                row = found[0] if found else None
            data = dict(row.data or {}) if row is not None else {}
            if row is not None and data.get("status") == "pending":
                row = outbox(db).put(row.key, {**data, "text": text}, author="person", note="змінено в Aftertime до надсилання")
                return {"ok": True, "status": "pending", "outbox": outbox_view(row.key, row.data or {})}
        b24_id = _int(data.get("b24_id")) if row is not None else _int(message_id)
        if not b24_id:
            raise HTTPException(404, "Повідомлення не знайдено")
        b24 = client(db)
        guarded(lambda: edit_message(b24, task_id, b24_id, text, str(body.get("where") or data.get("where") or "chat")))
        if row is not None:
            row = outbox(db).put(row.key, {**data, "text": text, "edited_at": datetime.now(UTC).isoformat()}, author="person",
                                 note="змінено в Aftertime")
        cache.items.pop(f"task:{task_id}", None)
        return {"ok": True, "status": "synced", "id": b24_id, "outbox": outbox_view(row.key, row.data or {}) if row is not None else None}

    @api.delete("/tasks/{task_id}/comments/{message_id}")
    def remove_comment(task_id: int, message_id: str, where: str = "chat", db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.12.0: deletes one's own message, as in Bitrix24. A message not yet in Bitrix24 (``outbox-<key>``) is only
        taken out of the outbox - it is not sent; the record stays in the archive of the plugin."""
        with sending:
            db.expire_all()
            if message_id.startswith("outbox-"):
                row = outbox(db).get(message_id[len("outbox-"):])
                if row is None or _int((row.data or {}).get("task_id")) != task_id:
                    raise HTTPException(404, "Повідомлення не знайдено")
            else:
                found = [item for item in outbox(db).list() if _int((item.data or {}).get("task_id")) == task_id
                         and _int((item.data or {}).get("b24_id")) == _int(message_id)]
                row = found[0] if found else None
            data = dict(row.data or {}) if row is not None else {}
            if row is not None and data.get("status") == "pending":
                outbox(db).put(row.key, {**data, "status": "deleted", "next_at": None}, author="person", note="видалено в Aftertime до надсилання")
                outbox(db).archive(row.key, author="person")
                return {"ok": True, "status": "deleted", "where": ""}
        b24_id = _int(data.get("b24_id")) if row is not None else _int(message_id)
        if not b24_id:
            raise HTTPException(404, "Повідомлення не знайдено")
        b24 = client(db)
        place = str(data.get("where") or where or "chat")
        guarded(lambda: delete_message(b24, task_id, b24_id, place))
        if row is not None:
            outbox(db).put(row.key, {**data, "status": "deleted", "deleted_at": datetime.now(UTC).isoformat()}, author="person",
                           note="видалено в Bitrix24 з Aftertime")
            outbox(db).archive(row.key, author="person")
        cache.items.pop(f"task:{task_id}", None)
        return {"ok": True, "status": "deleted", "id": b24_id, "where": place}

    @api.get("/people")
    def find_people(q: str = "", db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        """0.11.0: people for a mention (@ in the field of the chat): im.search.user.list - the rights «im» are enough."""
        query = q.strip()
        if len(query) < 2:
            return []
        key = f"people:{query.lower()}"
        if (hit := cache.get(key, 300)) is not None:
            return hit
        b24 = client(db)

        def run() -> list[dict[str, Any]]:
            found = b24.call("im.search.user.list", {"FIND": query}).get("result") or {}
            items = found.values() if isinstance(found, dict) else found if isinstance(found, list) else []
            people = [person_hint(item) for item in items if isinstance(item, dict) and not item.get("bot") and not item.get("connector")]
            return [person for person in people if person["id"] and person["active"]][:20]

        return cache.put(key, guarded(run))

    @api.get("/structure")
    def structure(refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.15.0: the heads of the departments for the choice of managers: who, which departments, how many people
        under them (all the departments below counted)."""
        b24 = client(db)

        def run() -> dict[str, Any]:
            departments = structure_of(b24, refresh)
            heads = sorted({item["manager_id"] for item in departments.values() if item["manager_id"]})
            names = names_of(b24, heads) if heads else {}
            managers = []
            for head in heads:
                own = [item for item in departments.values() if item["manager_id"] == head]
                managers.append({"id": head, "name": names.get(str(head)) or "",
                                 "departments": [{"id": item["id"], "name": item["name"], "full_name": item["full_name"]} for item in own],
                                 "people": len(team_of_managers(departments, [head]))})
            managers.sort(key=lambda row: (-row["people"], row["name"]))
            return {"fetched_at": datetime.now(UTC).isoformat(), "managers": managers,
                    "departments": [{key: item[key] for key in ("id", "name", "full_name", "manager_id", "parent_id")}
                                    | {"people": len(item["employees"])} for item in departments.values()]}

        return guarded(run)

    @api.get("/time")
    def time_by_day(days: int | None = None, until: str | None = None, refresh: bool = False, user: int | None = None,
                    managers: str | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
        """``user`` (0.14.0): any employee of the portal found in the choice of a person, instead of «ID виконавців».
        ``managers`` (0.15.0): ids of managers - all the people under them are counted (``user`` goes first)."""
        apply_types(db)  # 0.20.0: the types of the settings
        settings = ctx.settings(db)
        period = max(1, min(int(days or settings.get("days") or 14), 92))
        try:
            last = date.fromisoformat(until) if until else datetime.now(UTC).date()
        except ValueError:
            raise HTTPException(422, "until: дата РРРР-ММ-ДД") from None
        first = last - timedelta(days=period - 1)
        heads = [] if user else chosen_managers(managers)
        who = f"user:{user}" if user else f"managers:{','.join(map(str, heads))}" if heads else settings.get("user_ids")
        key = f"time:{first}:{last}:{who}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return hit
        b24 = client(db)

        def run() -> dict[str, Any]:
            team = managers_team(b24, heads) if heads else None
            people = [user] if user else sorted(team) if team is not None else users(db, b24)
            # time entries change the task, so the tasks with entries in the period were changed in it or later
            found: dict[int, dict[str, Any]] = {}
            for person in people:
                for task in b24.tasks({"MEMBER": person, ">=CHANGED_DATE": first.isoformat()}, limit=1000):
                    found.setdefault(_int(task["id"]), task)
            with_time = [task_id for task_id, task in found.items() if _int(task.get("timeSpentInLogs")) > 0]
            answers = b24.batch({f"t{task_id}": f"task.elapseditem.getlist?TASKID={task_id}" for task_id in with_time})
            entries = [entry for value in answers.values() if isinstance(value, list) for entry in value]
            now = datetime.now(UTC)
            views = {task_id: task_view(task, {}, b24.portal, now) for task_id, task in found.items()}
            summary = summarize_time(entries, views, set(people), first, last)
            extra = {"managers": heads, "team_of": team_view(team)} if team is not None else {}
            return {"fetched_at": now.isoformat(), "users": people, "names": names_of(b24, people),
                    "tasks_checked": len(with_time), **extra, **summary}

        return cache.put(key, guarded(run))

    @api.get("/stats")
    def statistics(days: int = 30, refresh: bool = False, user: int | None = None, managers: str | None = None,
                   db: Session = Depends(get_db)) -> dict[str, Any]:
        """Statistics of the period (1.10.0). Building it takes a while (many Bitrix24 calls), so the last one is kept
        in ``center_snapshots`` (``devportal-stats-<days>``) and given back until ``refresh=true``.
        ``user`` (0.14.0): one employee of the portal outside «ID виконавців» - own snapshot ``…-u<id>``."""
        from app.models import CenterSnapshot, LabE2eRun
        from app.plugins.builtin.devportal.stats import compute
        apply_types(db)  # 0.20.0: the types of the settings

        period = max(7, min(int(days), 180))
        heads = [] if user else chosen_managers(managers)
        # 0.15.0: the statistics of managers' people - own snapshot ``…-m<id>_<id>``
        snapshot_id = f"devportal-stats-{period}" + (f"-u{user}" if user else f"-m{'_'.join(map(str, heads))}" if heads else "")
        if len(snapshot_id) > 40:  # the id of a snapshot is at most 40 characters
            snapshot_id = f"devportal-stats-{period}-m" + hashlib.sha1(",".join(map(str, heads)).encode()).hexdigest()[:12]
        settings = ctx.settings(db)
        users_setting = (f"user:{user}" if user else f"managers:{','.join(map(str, heads))}" if heads
                         else str(settings.get("user_ids") or ""))
        stored = db.get(CenterSnapshot, snapshot_id)
        if stored and not refresh and (stored.data or {}).get("users_setting") == users_setting:
            return stored.data
        b24 = client(db)

        def run() -> dict[str, Any]:
            team = managers_team(b24, heads) if heads else None
            people = [user] if user else sorted(team) if team is not None else users(db, b24)
            last = datetime.now(UTC).date()
            first = last - timedelta(days=period - 1)
            found: dict[int, dict[str, Any]] = {}
            for task in b24.tasks({"RESPONSIBLE_ID": people, "!REAL_STATUS": sorted(CLOSED)}, limit=1000):
                found[_int(task["id"])] = task
            for person in people:
                for task in b24.tasks({"MEMBER": person, ">=CHANGED_DATE": first.isoformat()}, limit=2000):
                    found.setdefault(_int(task["id"]), task)
            names = stages(b24, {_int(task.get("groupId")) for task in found.values()})
            now = datetime.now(UTC)
            for task in found.values():
                view = task_view(task, names, b24.portal, now)
                task["_stage"], task["_overdue"] = view["stage"], view["overdue"]
            own = [task_id for task_id, task in found.items() if _int(task.get("responsibleId")) in people]
            histories = {int(key[1:]): (value or {}).get("list") or [] for key, value in b24.batch(
                {f"h{task_id}": f"tasks.task.history.list?taskId={task_id}&filter[FIELD]=STAGE" for task_id in own}).items()
                if isinstance(value, dict)}
            with_time = [task_id for task_id, task in found.items() if _int(task.get("timeSpentInLogs")) > 0]
            answers = b24.batch({f"t{task_id}": f"task.elapseditem.getlist?TASKID={task_id}" for task_id in with_time})
            entries = [entry for value in answers.values() if isinstance(value, list) for entry in value]
            since_moment = datetime.combine(first, datetime.min.time(), tzinfo=UTC) - timedelta(days=1)
            runs = [{"status": row.status, "created_at": row.created_at.isoformat() if row.created_at else None,
                     "version": ((row.stand or {}).get("version") or "")}
                    for row in db.query(LabE2eRun).filter(LabE2eRun.parent_id.is_(None), LabE2eRun.created_at >= since_moment)]
            result = compute(list(found.values()), histories, entries, runs, set(people), first, last)
            groups = sorted({row["group_id"] for row in team.values()}) if team is not None else []
            names = names_of(b24, sorted(set(people) | set(groups)))
            for row in result["people"]:  # 0.13.0: a person with no own task in the period had no name
                row["name"] = row["name"] or names.get(str(row["user_id"]), "")
            extra = {"managers": heads, "team_of": team_view(team)} if team is not None else {}
            return {"computed_at": now.isoformat(), "days": period, "users": people, "names": names,
                    "users_setting": users_setting, "tasks_checked": len(found), **extra, **result}

        data = guarded(run)
        if stored:
            stored.data = data
        else:
            db.add(CenterSnapshot(id=snapshot_id, data=data))
        db.commit()
        return data

    return api
