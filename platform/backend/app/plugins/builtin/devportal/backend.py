"""Plugin «Задачі Bitrix24» (devportal 0.1.0, Aftertime 1.9.0): tasks by type and time by day, read-only.

Bitrix24 is the source of the tasks; this plugin only reads it through an incoming webhook (a secret the person enters
in the plugin settings). Nothing is written to Bitrix24 here.
"""

from __future__ import annotations

import re
import time
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db

TYPES = [
    ("incident", "Інциденти", re.compile(r"^\s*\[\s*(INCIDENT|INDICENT|INCIDENTS)\s*\]", re.I)),
    ("change", "Запити на зміни", re.compile(r"^\s*\[\s*CHANGE\s*\]", re.I)),
    ("problem", "Проблеми", re.compile(r"^\s*\[\s*PROBLEM\s*\]", re.I)),
    ("project", "Проєкти", re.compile(r"^\s*\[\s*PROJECT\s*\]", re.I)),
]
OTHER = ("other", "Інше")
TYPE_TITLES = {key: title for key, title, _ in TYPES} | {OTHER[0]: OTHER[1]}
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
                 "END_DATE_PLAN", "DATE_START", "TAGS"]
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


def task_comments(b24: B24Client, task_id: int, chat_id: int) -> tuple[list[dict[str, Any]], str, str]:
    """Comments of a task, oldest first: the messages of the task chat (tasks of the new kind) or, for the old kind,
    ``task.commentitem.getlist``. Returns (comments, source, problem) - a problem does not fail the whole card."""
    problem = ""
    if chat_id:
        try:
            result = b24.call("im.dialog.messages.get", {"DIALOG_ID": f"chat{chat_id}", "LIMIT": 50}).get("result") or {}
            people = {_int(user.get("id")): str(user.get("name") or "") for user in result.get("users") or []}
            avatars = {_int(user.get("id")): str(user.get("avatar") or "") for user in result.get("users") or []}
            rows = [{"id": _int(item.get("id")), "author_id": _int(item.get("author_id")),
                     "avatar": avatars.get(_int(item.get("author_id"))) or "",
                     "author": people.get(_int(item.get("author_id"))) or ("" if _int(item.get("author_id")) else "система"),
                     "date": item.get("date"), "text": str(item.get("text") or ""), "system": not _int(item.get("author_id"))}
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

    def client(db: Session) -> B24Client:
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

    @api.get("/tasks")
    def tasks(scope: str = "open", days: int | None = None, refresh: bool = False,
              db: Session = Depends(get_db)) -> dict[str, Any]:
        settings = ctx.settings(db)
        period = max(1, min(int(days or settings.get("days") or 14), 366))
        key = f"tasks:{scope}:{period}:{settings.get('user_ids')}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return hit
        b24 = client(db)

        def run() -> dict[str, Any]:
            people = users(db, b24)
            found = {task["id"]: task for task in b24.tasks({"RESPONSIBLE_ID": people, "!REAL_STATUS": sorted(CLOSED)})}
            if scope == "all":
                since = (datetime.now(UTC) - timedelta(days=period)).date().isoformat()
                for task in b24.tasks({"RESPONSIBLE_ID": people, ">=CHANGED_DATE": since}):
                    found.setdefault(task["id"], task)
            names = stages(b24, {_int(task.get("groupId")) for task in found.values()})
            now = datetime.now(UTC)
            rows = [task_view(task, names, b24.portal, now) for task in found.values()]
            rows.sort(key=lambda row: (not row["overdue"], row["deadline"] or "9999", -row["id"]))
            counts = {key: sum(1 for row in rows if row["type"] == key) for key in TYPE_TITLES}
            return {"fetched_at": now.isoformat(), "users": people, "scope": scope, "days": period,
                    "types": TYPE_TITLES, "counts": counts, "tasks": rows}

        return cache.put(key, guarded(run))

    @api.get("/tasks/{task_id}")
    def task_detail(task_id: int, refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """One task with its description and comments (0.3.0): the panel beside the list, without going to Bitrix24."""
        settings = ctx.settings(db)
        key = f"task:{task_id}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return hit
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
            return {**view, "description": str(task.get("description") or ""), "created": task.get("createdDate"),
                    "closed": task.get("closedDate"), "creator": creator.get("name") or "",
                    "comments": comments, "comments_source": source, "comments_problem": problem,
                    "participants": participants(task, b24.portal), "params": parameters(task), "chat_id": _int(task.get("chatId")),
                    "fetched_at": datetime.now(UTC).isoformat()}

        return cache.put(key, guarded(run))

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

    @api.post("/tasks/{task_id}/comments")
    def add_comment(task_id: int, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.4.0: a message a person writes in the task card - into the chat of the task (new kind) or as a comment
        (old kind), on behalf of the owner of the webhook."""
        text = str(body.get("text") or "").strip()
        if not text:
            raise HTTPException(422, "Порожнє повідомлення")
        if len(text) > 10000:
            raise HTTPException(422, "Повідомлення довше за 10000 символів")
        b24 = client(db)

        def run() -> dict[str, Any]:
            task = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "CHAT_ID"]}).get("result") or {}).get("task") or {}
            if not task:
                raise HTTPException(404, f"Задачу {task_id} не знайдено")
            chat = _int(task.get("chatId"))
            if chat:
                message_id = _int(b24.call("im.message.add", {"DIALOG_ID": f"chat{chat}", "MESSAGE": text}).get("result"))
                return {"ok": True, "id": message_id, "where": "chat"}
            comment_id = _int(b24.call("task.commentitem.add", {"TASKID": task_id, "FIELDS": {"POST_MESSAGE": text}}).get("result"))
            return {"ok": True, "id": comment_id, "where": "comments"}

        result = guarded(run)
        cache.items.pop(f"task:{task_id}", None)
        return result

    @api.get("/time")
    def time_by_day(days: int | None = None, until: str | None = None, refresh: bool = False,
                    db: Session = Depends(get_db)) -> dict[str, Any]:
        settings = ctx.settings(db)
        period = max(1, min(int(days or settings.get("days") or 14), 92))
        try:
            last = date.fromisoformat(until) if until else datetime.now(UTC).date()
        except ValueError:
            raise HTTPException(422, "until: дата РРРР-ММ-ДД") from None
        first = last - timedelta(days=period - 1)
        key = f"time:{first}:{last}:{settings.get('user_ids')}"
        if not refresh and (hit := cache.get(key, float(settings.get("cache_seconds") or 60))) is not None:
            return hit
        b24 = client(db)

        def run() -> dict[str, Any]:
            people = users(db, b24)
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
            return {"fetched_at": now.isoformat(), "users": people, "tasks_checked": len(with_time), **summary}

        return cache.put(key, guarded(run))

    @api.get("/stats")
    def statistics(days: int = 30, refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """Statistics of the period (1.10.0). Building it takes a while (many Bitrix24 calls), so the last one is kept
        in ``center_snapshots`` (``devportal-stats-<days>``) and given back until ``refresh=true``."""
        from app.models import CenterSnapshot, LabE2eRun
        from app.plugins.builtin.devportal.stats import compute

        period = max(7, min(int(days), 180))
        snapshot_id = f"devportal-stats-{period}"
        settings = ctx.settings(db)
        stored = db.get(CenterSnapshot, snapshot_id)
        if stored and not refresh and (stored.data or {}).get("users_setting") == str(settings.get("user_ids") or ""):
            return stored.data
        b24 = client(db)

        def run() -> dict[str, Any]:
            people = users(db, b24)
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
            return {"computed_at": now.isoformat(), "days": period, "users": people,
                    "users_setting": str(settings.get("user_ids") or ""), "tasks_checked": len(found), **result}

        data = guarded(run)
        if stored:
            stored.data = data
        else:
            db.add(CenterSnapshot(id=snapshot_id, data=data))
        db.commit()
        return data

    return api
