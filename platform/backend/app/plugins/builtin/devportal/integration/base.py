"""Integration modules of the tasks (devportal 0.20.0, Aftertime 1.81.0; вимога користувача 03.12).

Aftertime keeps the tasks itself (``store.TaskStore``); a task manager (Bitrix24 now; ClickUp, Jira… later) is connected
by an *integration module* - a class with this interface. The views and the API of the plugin speak only the normalized
task below, so changing or switching off the module does not stop Aftertime: the tasks of the last synchronization stay
and are shown, with the problem of the module.

A new module: a subclass of ``TaskIntegration`` in this package + a line in ``INTEGRATIONS`` (``__init__.py``); it gives
what it can in ``capabilities`` - the parts it lacks are simply not offered (``require`` answers 409).

The normalized task (a dict):
    key            "<integration>:<id>" - the key in the store of Aftertime
    integration    id of the module («bitrix24»)
    id             id of the task in the task manager (int or str)
    title, name    the title as is / without the type prefix «[CHANGE]:»
    type           incident | change | problem | project | other
    status         code of the status (as the module gives it), status_title - its name, open - not closed
    stage_id, stage  the stage (column of the kanban) and its name
    deadline, overdue, changed (ISO), time_spent_seconds
    responsible_id, responsible, responsible_icon   the executor, his photo (url or "")
    url            the task in the task manager
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

# What a module may give beyond the list of tasks (the views offer only what the active module has)
CAPABILITIES = {
    "tasks": "список задач",
    "stages": "зміна стадії задачі",
    "complete": "завершення задачі",
    "detail": "картка задачі (опис, учасники, параметри)",
    "chat": "чат / коментарі задачі (читання й надсилання)",
    "attachments": "вкладення задачі",
    "people": "картки людей",
    "timer": "таймер обліку часу",
    "time": "записи часу (статистика)",
    "structure": "структура компанії (керівники, відділи)",
}


class IntegrationError(Exception):
    """The task manager did not answer or refused; Aftertime goes on with the stored data."""


class TaskIntegration(ABC):
    """One task manager. ``settings`` - the settings of the plugin, ``secret(key)`` - a secret of the plugin."""

    id = ""
    title = ""
    capabilities: frozenset[str] = frozenset({"tasks"})

    def __init__(self, settings: dict[str, Any], secret: Any) -> None:
        self.settings = settings
        self.secret = secret

    def supports(self, capability: str) -> bool:
        return capability in self.capabilities

    @abstractmethod
    def configured(self) -> str:
        """Empty when the module can work; otherwise what is missing (e.g. «Не задано вебхук …»)."""

    @abstractmethod
    def fetch_tasks(self, scope: str, period_days: int) -> dict[str, Any]:
        """The tasks of the people of the settings: ``{"tasks": [normalized], "users": [...]}``; raises IntegrationError."""

    def task_stages(self, task: dict[str, Any]) -> list[dict[str, Any]]:
        """0.21.0, capability «stages»: the stages a task may be moved to: ``[{"id", "title"}]`` in their order."""
        raise IntegrationError("Модуль не змінює стадій задач")

    def move_stage(self, task: dict[str, Any], stage_id: Any) -> dict[str, Any]:
        """0.21.0, capability «stages»: moves the task to a stage; returns ``{"stage_id", "stage"}`` as the manager has it now."""
        raise IntegrationError("Модуль не змінює стадій задач")

    def complete_task(self, task: dict[str, Any]) -> dict[str, Any]:
        """0.22.0, capability «complete»: completes the task; returns ``{"status", "status_title", "open", "control"}``."""
        raise IntegrationError("Модуль не завершує задач")

    def statuses(self) -> list[dict[str, Any]]:
        """The statuses the module knows: ``[{"key", "title", "closed"}]`` (for the colors and the filters)."""
        return []

    def default_colors(self) -> dict[str, dict[str, str]]:
        """Colors of the module out of the box: ``{"statuses": {key: color}, "stages": {title: color}}``."""
        return {"statuses": {}, "stages": {}}
