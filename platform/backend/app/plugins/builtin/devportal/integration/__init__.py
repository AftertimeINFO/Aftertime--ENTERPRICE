"""Integration modules of the task managers (see ``base.py``); the active one - setting «integration» of the plugin."""

from __future__ import annotations

from typing import Any

from .base import CAPABILITIES, IntegrationError, TaskIntegration
from .bitrix24 import Bitrix24Integration
from .store import TaskStore, auto_color

INTEGRATIONS: dict[str, type[TaskIntegration]] = {"bitrix24": Bitrix24Integration}
DEFAULT = "bitrix24"


def make(settings: dict[str, Any], secret: Any) -> TaskIntegration:
    kind = str(settings.get("integration") or DEFAULT).strip().lower()
    cls = INTEGRATIONS.get(kind)
    if cls is None:
        raise IntegrationError(f"Модуль інтеграції «{kind}» не встановлено (є: {', '.join(INTEGRATIONS)})")
    return cls(settings, secret)


__all__ = ["CAPABILITIES", "DEFAULT", "INTEGRATIONS", "IntegrationError", "TaskIntegration", "TaskStore", "auto_color", "make"]
