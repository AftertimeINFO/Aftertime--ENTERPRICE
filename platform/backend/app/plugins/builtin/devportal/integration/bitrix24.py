"""The integration module of Bitrix24 (devportal 0.20.0): the tasks by an incoming webhook (rights task, im, disk).

The chat, the attachments, the people, the timer and the time entries of Bitrix24 are still served by the endpoints of
``backend.py`` (they are Bitrix24 code); they are offered only while this module is the active one (``capabilities``).
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Any

from .base import IntegrationError, TaskIntegration

STATUS_COLORS = {"1": "#64a0ff", "2": "#9fb3ab", "3": "#4ea3ff", "4": "#ffd84a", "5": "#43d17a", "6": "#b48cff", "7": "#ff7a6e"}
STAGE_COLORS = {"Нові": "#64a0ff", "Розробка": "#4ea3ff", "Тестування": "#ffd84a", "Очікування": "#ff9f43",
                "Вирішені": "#43d17a", "Виконано": "#43d17a", "Завершені": "#43d17a"}


class Bitrix24Integration(TaskIntegration):
    id = "bitrix24"
    title = "Bitrix24"
    capabilities = frozenset({"tasks", "stages", "complete", "detail", "chat", "attachments", "people", "timer", "time", "structure"})

    def configured(self) -> str:
        return "" if self.secret("webhook") else "Не задано вебхук Bitrix24: «Розробка → Налаштування → Плагіни → Задачі Bitrix24»"

    def client(self) -> Any:
        from ..backend import B24Client, B24Error  # the client of the plugin (imported here: no import cycle)
        try:
            return B24Client(self.secret("webhook"))
        except B24Error as error:
            raise IntegrationError(str(error)) from None

    def users(self, b24: Any) -> list[int]:
        from ..backend import _int
        raw = str(self.settings.get("user_ids") or "")
        ids = [int(part) for part in re.split(r"[\s,;]+", raw) if part.isdigit()]
        return ids or [_int((b24.call("profile").get("result") or {}).get("ID"))]

    def stages(self, b24: Any, group_ids: set[int]) -> dict[int, str]:
        from ..backend import B24Error, _int
        found: dict[int, str] = {}
        for group in sorted(group_ids):
            try:
                result = b24.call("task.stages.get", {"entityId": group, "isAdmin": False}).get("result") or {}
            except B24Error:
                continue  # no access to the kanban of that project: the stage stays unnamed
            for stage in (result.values() if isinstance(result, dict) else result):
                found[_int(stage.get("ID"))] = str(stage.get("TITLE") or "")
        return found

    def normalize(self, task: dict[str, Any], stages: dict[int, str], portal: str, now: datetime) -> dict[str, Any]:
        from ..backend import person, task_view
        row = task_view(task, stages, portal, now)
        responsible = person(task.get("responsible"), portal) or {}
        return {**row, "key": f"{self.id}:{row['id']}", "integration": self.id, "status_code": str(row["status"]),
                "responsible_icon": responsible.get("icon") or "", "responsible_url": responsible.get("url") or ""}

    def fetch_tasks(self, scope: str, period_days: int) -> dict[str, Any]:
        from ..backend import CLOSED, B24Error, _int
        b24 = self.client()
        try:
            people = self.users(b24)
            found = {task["id"]: task for task in b24.tasks({"RESPONSIBLE_ID": people, "!REAL_STATUS": sorted(CLOSED)})}
            if scope == "all":
                since = (datetime.now(UTC) - timedelta(days=period_days)).date().isoformat()
                for task in b24.tasks({"RESPONSIBLE_ID": people, ">=CHANGED_DATE": since}):
                    found.setdefault(task["id"], task)
            names = self.stages(b24, {_int(task.get("groupId")) for task in found.values()})
        except B24Error as error:
            raise IntegrationError(str(error)) from None
        now = datetime.now(UTC)
        return {"tasks": [self.normalize(task, names, b24.portal, now) for task in found.values()], "users": people}

    def task_stages(self, task: dict[str, Any]) -> list[dict[str, Any]]:
        """The stages of the kanban of the project of the task (a task without a project - «Мій план» of the owner of the webhook)."""
        from ..backend import B24Error, _int
        b24 = self.client()
        try:
            result = b24.call("task.stages.get", {"entityId": _int(task.get("group_id")), "isAdmin": False}).get("result") or {}
        except B24Error as error:
            raise IntegrationError(str(error)) from None
        rows = list(result.values()) if isinstance(result, dict) else list(result or [])
        rows.sort(key=lambda item: _int(item.get("SORT")))
        return [{"id": _int(item.get("ID")), "title": str(item.get("TITLE") or "")} for item in rows if _int(item.get("ID"))]

    def move_stage(self, task: dict[str, Any], stage_id: Any) -> dict[str, Any]:
        """task.stages.movetask (as the hooks «Розробка» do), then the stage is read back."""
        from ..backend import B24Error, _int
        stages = {item["id"]: item["title"] for item in self.task_stages(task)}
        target = _int(stage_id)
        if target not in stages:
            raise IntegrationError(f"Стадії {stage_id} немає в проєкті задачі; є: {', '.join(stages.values()) or 'жодної'}")
        b24 = self.client()
        try:
            b24.call("task.stages.movetask", {"id": _int(task.get("id")), "stageId": target})
            found = (b24.call("tasks.task.get", {"taskId": _int(task.get("id")), "select": ["ID", "STAGE_ID"]}).get("result") or {}).get("task") or {}
        except B24Error as error:
            raise IntegrationError(str(error)) from None
        now = _int(found.get("stageId"))
        if now != target:
            raise IntegrationError(f"Bitrix24 не перевів задачу: стадія {now}")
        return {"stage_id": now, "stage": stages[now]}

    def complete_task(self, task: dict[str, Any]) -> dict[str, Any]:
        """As the hook «Закриття задачі»: the control of the creator is switched on first (TASK_CONTROL=Y), so the task
        goes to «Очікує на контроль» (4), then tasks.task.complete; the status is read back."""
        from ..backend import CLOSED, STATUS_TITLES, B24Error, _int
        b24 = self.client()
        task_id = _int(task.get("id"))
        try:
            found = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "TASK_CONTROL", "STATUS", "REAL_STATUS"]}).get("result") or {}).get("task") or {}
            control_was = str(found.get("taskControl") or "N").upper() in ("Y", "TRUE", "1")
            if not control_was:
                b24.call("tasks.task.update", {"taskId": task_id, "fields": {"TASK_CONTROL": "Y"}})
            b24.call("tasks.task.complete", {"taskId": task_id})
            after = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "STATUS", "REAL_STATUS"]}).get("result") or {}).get("task") or {}
        except B24Error as error:
            raise IntegrationError(str(error)) from None
        status = _int(after.get("realStatus") or after.get("status"))
        if status not in CLOSED:
            raise IntegrationError(f"Bitrix24 не завершив задачу: статус «{STATUS_TITLES.get(status, status)}»")
        return {"status": status, "status_code": str(status), "status_title": STATUS_TITLES.get(status, str(status)), "open": False,
                "control": "увімкнено перед завершенням" if not control_was else "уже був"}

    def statuses(self) -> list[dict[str, Any]]:
        from ..backend import CLOSED, STATUS_TITLES
        return [{"key": str(code), "title": title, "closed": code in CLOSED} for code, title in STATUS_TITLES.items()]

    def default_colors(self) -> dict[str, dict[str, str]]:
        return {"statuses": dict(STATUS_COLORS), "stages": dict(STAGE_COLORS)}
