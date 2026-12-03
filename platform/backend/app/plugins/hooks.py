"""Extension points of the core for plugins (Aftertime 1.20.0, modular structure).

A plugin backend registers its contributions while ``router(ctx)`` builds its routes:

    from app.plugins import hooks

    def router(ctx):
        hooks.register(ctx.id, "agent_prompt", lambda db, session, profile: "…")
        ...

Points:
- ``agent_prompt(db, session, profile) -> str | None`` - a paragraph added to the system prompt of an agent session of the
  plugin «Агенти ШІ» (after the line about the task folder; contract agreed with the agents plugin 2026-11-29).
  ``session`` is the session dict (``task_id``, ``title``, ``context``, ``contour`` …), ``profile`` - the contour profile.
- ``agent_session_created(db, session) -> None`` (1.32.0) - an agent session was created for a task (not a fork); called
  after the session is committed. A contribution starts its own work (e.g. the hook «Розробка» moves the task in Bitrix24).
- ``agent_policy(db, session, tool, tool_input) -> dict | None`` (1.32.0) - a decision on a tool call before the
  permission engine: ``{"decision": "allow"|"deny"|"ask", "reason": "…"}`` or ``None`` (no opinion). The first plugin with
  a decision wins; ``deny`` from any plugin is final. Used by the hooks plugin: the update of the infobase goes through
  Aftertime, not EDT-MCP directly.
- ``contour_saved(db, environment_id) -> None`` (1.93.0) - a contour model was saved (created or changed) and committed;
  e.g. «Документація» rewrites the index of the documentation of blocks. A failure is only kept.
- ``agent_files(db, session) -> list[dict]`` (1.39.0) - files the agent of a task gets in its task folder before each
  message: ``{"id", "name", "size", "data" (base64), "source"}``; e.g. the attachments of the Bitrix24 task (devportal).

A contribution of a disabled plugin is skipped; one that fails is skipped too and its error is kept for the plugin list:
a broken plugin must not break an agent session.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Callable

from sqlalchemy.orm import Session

POINTS = ("agent_prompt", "agent_session_created", "agent_policy", "agent_files", "contour_saved")
MAX_AGENT_FILES = 50
MAX_PARAGRAPH = 6000

_registry: dict[str, list[tuple[str, Callable[..., Any]]]] = defaultdict(list)
errors: dict[str, str] = {}
log = logging.getLogger(__name__)


def register(plugin_id: str, point: str, fn: Callable[..., Any]) -> None:
    if point not in POINTS:
        raise ValueError(f"Невідома точка розширення «{point}» (є: {', '.join(POINTS)})")
    items = _registry[point]
    items[:] = [item for item in items if item[0] != plugin_id]  # a plugin reloaded in tests replaces its own entry
    items.append((plugin_id, fn))


def contributors(point: str) -> list[str]:
    return [plugin_id for plugin_id, _ in _registry.get(point, [])]


def _enabled(db: Session, plugin_id: str) -> bool:
    from app.plugins import registry, _state  # late import: hooks is imported by plugins while they load

    plugin = next((item for item in registry.plugins if item.id == plugin_id and not item.errors), None)
    return plugin is not None and bool(_state(db, plugin).get("enabled"))


def agent_prompt(db: Session, session: dict[str, Any], profile: dict[str, Any]) -> list[str]:
    """Non-empty paragraphs of the enabled plugins, in the order they were registered."""
    paragraphs: list[str] = []
    for plugin_id, fn in _registry.get("agent_prompt", []):
        if not _enabled(db, plugin_id):
            continue
        try:
            text = fn(db, session, profile)
        except Exception as error:  # noqa: BLE001 - a plugin must not break the agent
            errors[f"{plugin_id}:agent_prompt"] = f"{type(error).__name__}: {error}"
            log.warning("agent_prompt of plugin %s failed: %s", plugin_id, error)
            continue
        if text and str(text).strip():
            paragraphs.append(str(text).strip()[:MAX_PARAGRAPH])
    return paragraphs


def _each(db: Session, point: str):
    for plugin_id, fn in _registry.get(point, []):
        if _enabled(db, plugin_id):
            yield plugin_id, fn


def contour_saved(db: Session, environment_id: str) -> None:
    """A contour was saved: tell the enabled plugins; a failure is only kept (the save itself is done)."""
    for plugin_id, fn in _each(db, "contour_saved"):
        try:
            fn(db, environment_id)
        except Exception as error:  # noqa: BLE001
            errors[f"{plugin_id}:contour_saved"] = f"{type(error).__name__}: {error}"
            log.warning("contour_saved of plugin %s failed: %s", plugin_id, error)


def agent_session_created(db: Session, session: dict[str, Any]) -> None:
    """1.32.0: tell the enabled plugins that an agent session was created for a task; a failure only is kept."""
    for plugin_id, fn in _each(db, "agent_session_created"):
        try:
            fn(db, session)
        except Exception as error:  # noqa: BLE001 - a plugin must not break the creation of a session
            errors[f"{plugin_id}:agent_session_created"] = f"{type(error).__name__}: {error}"
            log.warning("agent_session_created of plugin %s failed: %s", plugin_id, error)


def agent_policy(db: Session, session: dict[str, Any], tool: str, tool_input: Any) -> dict[str, Any] | None:
    """1.32.0: the decision of a plugin on a tool call (``deny`` of any plugin wins, else the first decision), or None."""
    found: dict[str, Any] | None = None
    for plugin_id, fn in _each(db, "agent_policy"):
        try:
            answer = fn(db, session, tool, tool_input)
        except Exception as error:  # noqa: BLE001
            errors[f"{plugin_id}:agent_policy"] = f"{type(error).__name__}: {error}"
            log.warning("agent_policy of plugin %s failed: %s", plugin_id, error)
            continue
        if not isinstance(answer, dict) or answer.get("decision") not in ("allow", "deny", "ask"):
            continue
        answer = {**answer, "plugin": plugin_id}
        if answer["decision"] == "deny":
            return answer
        found = found or answer
    return found


def agent_files(db: Session, session: dict[str, Any]) -> list[dict[str, Any]]:
    """1.39.0: files of the enabled plugins for the agent of a session (at most MAX_AGENT_FILES, names unique)."""
    found: list[dict[str, Any]] = []
    names: set[str] = set()
    for plugin_id, fn in _each(db, "agent_files"):
        try:
            items = fn(db, session) or []
        except Exception as error:  # noqa: BLE001 - a plugin must not break the agent
            errors[f"{plugin_id}:agent_files"] = f"{type(error).__name__}: {error}"
            log.warning("agent_files of plugin %s failed: %s", plugin_id, error)
            continue
        for item in items:
            if not isinstance(item, dict) or not item.get("name") or len(found) >= MAX_AGENT_FILES:
                continue
            name = str(item["name"])
            if name.lower() in names:
                name = f"{item.get('id') or len(found)}-{name}"
            names.add(name.lower())
            found.append({**item, "name": name, "plugin": plugin_id})
    return found
