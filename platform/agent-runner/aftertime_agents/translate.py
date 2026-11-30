"""Messages of the Claude Agent SDK as events of an Aftertime agent session.

Works on the message objects by their class name and fields, so it is tested without the SDK installed.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

TEXT_LIMIT = 20_000
# System messages that are progress counters, not events of the session: the CLI sends ``thinking_tokens`` every few
# tokens of thinking (249 of 359 events of the first live session), the interface shows none of them.
NOISE_SUBTYPES = {"thinking_tokens"}
# 0.9.1: ids of background shells seen started - their completion is named «Фонова команда», not «Підагент»
# (TaskNotificationMessage carries no task type).
SHELL_TASKS: set[str] = set()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()  # Python 3.10 of the host has no datetime.UTC


def _short(value: Any, limit: int = TEXT_LIMIT) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, default=str)
    return text if len(text) <= limit else text[:limit] + f"\n… (обрізано, було {len(text)} символів)"


def result_text(content: Any) -> str:
    """Text of a tool result: a string, or the text parts of a list of content blocks."""
    if content is None:
        return ""
    if isinstance(content, str):
        return _short(content)
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                parts.append(str(item.get("text") or ""))
            elif isinstance(item, dict) and item.get("type") == "image":
                parts.append("[зображення]")
            else:
                parts.append(json.dumps(item, ensure_ascii=False, default=str))
        return _short("\n".join(parts))
    return _short(content)


def _event(kind: str, data: dict[str, Any]) -> dict[str, Any]:
    return {"kind": kind, "at": now(), "data": data}


def events_of(message: Any) -> tuple[list[dict[str, Any]], str | None]:
    """Events of one SDK message and the SDK session id it reveals (None when it does not)."""
    name = type(message).__name__
    out: list[dict[str, Any]] = []
    session_id = None
    if name == "SystemMessage":
        data = getattr(message, "data", {}) or {}
        subtype = getattr(message, "subtype", "")
        session_id = data.get("session_id")
        if subtype == "init":
            servers = [{"name": item.get("name"), "status": item.get("status")} for item in data.get("mcp_servers") or []
                       if isinstance(item, dict)]
            out.append(_event("system", {"subtype": "init", "model": data.get("model"), "cwd": data.get("cwd"),
                                         "permission_mode": data.get("permissionMode"), "tools": len(data.get("tools") or []),
                                         "mcp_servers": servers, "claude_code_version": data.get("claude_code_version")}))
        elif subtype not in NOISE_SUBTYPES:
            small ={key: value for key, value in data.items() if isinstance(value, (str, int, float, bool)) and key != "session_id"}
            out.append(_event("system", {"subtype": subtype, **small}))
    elif name == "AssistantMessage":
        parent = getattr(message, "parent_tool_use_id", None)
        session_id = getattr(message, "session_id", None)
        if getattr(message, "error", None):
            out.append(_event("error", {"text": f"Помилка моделі: {message.error}"}))
        usage = getattr(message, "usage", None) or {}
        if parent is None and usage:  # 0.5.0: how full the context is - the prompt of the last call of the main agent
            tokens = sum(int(usage.get(key) or 0) for key in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
            out.append(_event("context", {"tokens": tokens, "model": getattr(message, "model", None), "message_id": getattr(message, "message_id", None)}))
        for block in getattr(message, "content", []) or []:
            kind = type(block).__name__
            if kind == "TextBlock" and str(block.text).strip():
                out.append(_event("text", {"text": _short(block.text), "parent": parent}))
            elif kind == "ThinkingBlock" and str(getattr(block, "thinking", "")).strip():
                out.append(_event("thinking", {"text": _short(block.thinking), "parent": parent}))
            elif kind == "ToolUseBlock":
                out.append(_event("tool_use", {"id": block.id, "name": block.name, "input": block.input, "parent": parent}))
            elif kind == "ToolResultBlock":
                out.append(_event("tool_result", {"tool_use_id": block.tool_use_id, "content": result_text(block.content),
                                                  "is_error": bool(block.is_error), "parent": parent}))
    elif name == "UserMessage":
        parent = getattr(message, "parent_tool_use_id", None)
        content = getattr(message, "content", None)
        for block in content if isinstance(content, list) else []:
            if type(block).__name__ == "ToolResultBlock":
                out.append(_event("tool_result", {"tool_use_id": block.tool_use_id, "content": result_text(block.content),
                                                  "is_error": bool(block.is_error), "parent": parent}))
    elif name == "TaskStartedMessage" and getattr(message, "task_type", None) in ("local_agent", "local_workflow"):
        out.append(_event("notice", {"text": f"Підагент запущено: {getattr(message, 'description', '') or message.task_id}",
                                     "task_id": message.task_id}))
    elif name == "TaskStartedMessage" and getattr(message, "task_type", None) == "local_bash":  # 0.9.1: the turn waits for it
        SHELL_TASKS.add(message.task_id)
        out.append(_event("notice", {"text": f"Фонова команда запущена: {getattr(message, 'description', '') or message.task_id}",
                                     "task_id": message.task_id}))
    elif name == "TaskNotificationMessage":
        summary = str(getattr(message, "summary", "") or "")
        who = "Фонова команда завершилась" if getattr(message, "task_id", None) in SHELL_TASKS else "Підагент завершився"
        SHELL_TASKS.discard(getattr(message, "task_id", None))
        out.append(_event("notice", {"text": f"{who} ({message.status})" + (f": {_short(summary, 500)}" if summary else ""),
                                     "task_id": message.task_id}))
    elif name == "RateLimitEvent":  # 0.5.0: the Claude account limits (window, used part, reset) for Aftertime
        info = getattr(message, "rate_limit_info", None)
        session_id = getattr(message, "session_id", None)
        if info is not None:
            out.append(_event("limit", {"status": getattr(info, "status", None), "type": getattr(info, "rate_limit_type", None),
                                        "resets_at": getattr(info, "resets_at", None), "utilization": getattr(info, "utilization", None),
                                        "overage_status": getattr(info, "overage_status", None)}))
    elif name == "ResultMessage":
        session_id = getattr(message, "session_id", None)
        out.append(_event("result", {"subtype": message.subtype, "is_error": bool(message.is_error),
                                     "text": _short(message.result or ""), "stop_reason": getattr(message, "stop_reason", None),
                                     "errors": getattr(message, "errors", None), "num_turns": message.num_turns,
                                     "cost_usd": getattr(message, "total_cost_usd", None),
                                     # what started this answer: None/"human" - the person's message, "task-notification" - a finished background task
                                     "origin": (getattr(message, "origin", None) or {}).get("kind")}))
    return out, session_id


def finish_of(message: Any, stopped: bool) -> dict[str, Any]:
    """The ``finish`` body of a turn from its ResultMessage."""
    usage = getattr(message, "usage", None) or {}
    errors = getattr(message, "errors", None) or []
    is_error = bool(getattr(message, "is_error", False))
    status = "stopped" if stopped else ("error" if is_error else "done")
    error = None
    if is_error and not stopped:
        error = "; ".join(str(item) for item in errors) or f"{message.subtype}: {getattr(message, 'stop_reason', '') or ''}".strip(": ")
    return {"status": status, "sdk_session_id": getattr(message, "session_id", None), "result": message.result,
            "error": error, "cost_usd": getattr(message, "total_cost_usd", None) or 0,
            "usage": {key: usage.get(key, 0) for key in ("input_tokens", "output_tokens", "cache_read_input_tokens",
                                                         "cache_creation_input_tokens")},
            "num_turns": message.num_turns, "duration_ms": getattr(message, "duration_ms", None),
            "api_error_status": getattr(message, "api_error_status", None)}


SECRET_RE = re.compile(r"sk-ant-[A-Za-z0-9_\-]+")


def scrub(text: str) -> str:
    """No API key in an error that goes to Aftertime."""
    return SECRET_RE.sub("sk-ant-***", text)
