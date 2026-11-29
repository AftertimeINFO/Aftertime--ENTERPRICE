"""Profile checks of a turn (the same rules as the server's ``agents/logic.py``): denied and auto-allowed calls."""

from __future__ import annotations

import json
import re
from typing import Any


def denied(profile: dict[str, Any], tool: str, tool_input: Any) -> str | None:
    text = f"{tool}\n{json.dumps(tool_input, ensure_ascii=False, default=str)}"
    for pattern in profile.get("deny") or []:
        try:
            if re.search(pattern, tool) or re.search(pattern, text):
                return pattern
        except re.error:
            continue
    if tool in (profile.get("disallowed_tools") or []):
        return f"{tool} вимкнений у контурі лише для читання"
    return None


def auto_allowed(profile: dict[str, Any], tool: str) -> bool:
    for pattern in profile.get("auto_allow") or []:
        try:
            if re.search(pattern, tool):
                return True
        except re.error:
            continue
    return False


def describe(tool: str, tool_input: Any) -> str:
    """One line a person reads before deciding."""
    if not isinstance(tool_input, dict):
        return tool
    for key in ("command", "file_path", "notebook_path", "url", "pattern", "modulePath", "fqn", "plan"):
        if tool_input.get(key):
            value = str(tool_input[key])
            return f"{tool}: {value[:300]}" + ("…" if len(value) > 300 else "")
    return tool
