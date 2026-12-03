"""The tasks kept in Aftertime (devportal 0.20.0): every task of the last synchronization is a record of the plugin
(collection ``tasks``, key «<integration>:<id>»), each list (scope and period) - a record with the keys in order and the
time of synchronization (collection ``task-lists``). The colors of the stages and statuses - collection ``colors``,
one record per integration module. A record is written only when it changed (``RecordStore.put``), so the history of
a task in Aftertime is the history of its changes."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.plugins.records import RecordStore

TASKS, LISTS, COLORS = "tasks", "task-lists", "colors"
PALETTE = ["#4ea3ff", "#43d17a", "#ffd84a", "#ff9f43", "#b48cff", "#ff7a6e", "#64d8cb", "#f06292", "#a3e635", "#9fb3ab"]
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def auto_color(name: str) -> str:
    total = 0
    for char in name or "":
        total = (total * 31 + ord(char)) % 9973
    return PALETTE[total % len(PALETTE)]


class TaskStore:
    def __init__(self, db: Session, plugin_id: str) -> None:
        self.db, self.plugin_id = db, plugin_id

    def _store(self, collection: str) -> RecordStore:
        return RecordStore(self.db, self.plugin_id, collection)

    def save_list(self, integration: str, list_key: str, rows: list[dict[str, Any]], users: list[Any]) -> str:
        tasks = self._store(TASKS)
        for row in rows:
            tasks.put(row["key"], row, author=integration, note="синхронізовано")
        now = datetime.now(UTC)
        keys = [row["key"] for row in rows]
        lists = self._store(LISTS)
        old = lists.get(f"{integration}:{list_key}")
        data = (old.data or {}) if old is not None else {}
        try:
            fresh = (now - datetime.fromisoformat(str(data.get("synced_at")))).total_seconds() < 3600
        except ValueError:
            fresh = False
        # the list is written when its tasks changed, else once an hour (not a new version on every refresh)
        if old is None or data.get("keys") != keys or data.get("users") != users or not fresh:
            lists.put(f"{integration}:{list_key}", {"keys": keys, "users": users, "synced_at": now.isoformat()}, author=integration)
        return now.isoformat()

    def load_list(self, integration: str, list_key: str) -> dict[str, Any] | None:
        row = self._store(LISTS).get(f"{integration}:{list_key}")
        if row is None:
            return None
        tasks = self._store(TASKS)
        found = [record.data for record in (tasks.get(key) for key in (row.data or {}).get("keys") or []) if record is not None]
        return {"tasks": found, "users": (row.data or {}).get("users") or [], "synced_at": (row.data or {}).get("synced_at")}

    def update_task(self, key: str, patch: dict[str, Any], author: str = "person", note: str = "") -> dict[str, Any] | None:
        """0.21.0: a change made from Aftertime (e.g. the stage) into the stored task at once."""
        tasks = self._store(TASKS)
        row = tasks.get(key)
        if row is None:
            return None
        data = {**(row.data or {}), **patch}
        tasks.put(key, data, author=author, note=note or "змінено в Aftertime")
        return data

    def stage_titles(self, integration: str) -> list[str]:
        prefix = f"{integration}:"
        return sorted({str((record.data or {}).get("stage") or "") for record in self._store(TASKS).list()
                       if record.key.startswith(prefix)} - {""})

    def colors(self, integration: str) -> dict[str, dict[str, str]]:
        row = self._store(COLORS).get(integration)
        data = (row.data or {}) if row is not None else {}
        return {"statuses": dict(data.get("statuses") or {}), "stages": dict(data.get("stages") or {})}

    def save_colors(self, integration: str, colors: dict[str, Any], author: str = "person") -> dict[str, dict[str, str]]:
        clean = {part: {str(key)[:120]: str(value) for key, value in (colors.get(part) or {}).items() if COLOR_RE.match(str(value))}
                 for part in ("statuses", "stages")}
        self._store(COLORS).put(integration, clean, author=author, note="кольори стадій і статусів")
        return clean
