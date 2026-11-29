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

A contribution of a disabled plugin is skipped; one that fails is skipped too and its error is kept for the plugin list:
a broken plugin must not break an agent session.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Callable

from sqlalchemy.orm import Session

POINTS = ("agent_prompt",)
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
