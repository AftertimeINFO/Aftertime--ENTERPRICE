"""Rules of the agents plugin that need no database: contour profiles, denied calls, changed files, time drafts.

The runner on the host applies the same profile (it gets it with the turn), the server uses these functions to build
the turn and to show the session.
"""

from __future__ import annotations

import json
import re
from collections import OrderedDict
from datetime import datetime, timedelta
from typing import Any, Iterable
from zoneinfo import ZoneInfo

READ_ONLY_TOOLS_OFF = ["Write", "Edit", "MultiEdit", "NotebookEdit"]
EDIT_TOOLS = {"Write": "file_path", "Edit": "file_path", "MultiEdit": "file_path", "NotebookEdit": "notebook_path"}
# 1.28.0: a write contour locks its resource only for the calls that must not run in two sessions at once (update of the
# infobase, deletion and renaming of metadata), not for the whole message - several sessions work on one project at once.
LOCK_CALLS = [r"^mcp__edt__(update_database|delete_metadata|rename_metadata_object|clean_project|import_configuration_from_xml|create_infobase|delete_infobase|delete_project)$"]
MODES = {"plan": "Спершу план", "default": "Схвалювати все", "acceptEdits": "Приймати правки",
         # 1.109.0 (AftertimeINFO/Aftertime--ENTERPRICE#5): the other permission modes of the Claude Agent SDK; the runner
         # (0.10.0) asks the permission engine of Aftertime in PreToolUse for them, so its denials hold in each one
         "auto": "Авто (класифікатор Claude)", "dontAsk": "Не питати", "bypassPermissions": "Без схвалень"}
READ_ONLY_MODES = ("bypassPermissions",)  # modes a contour with write access does not get
GAP = timedelta(minutes=30)
MAX_EVENT_BYTES = 64_000



def mode_error(mode: str, access: str) -> str | None:
    """Why a mode is not allowed for a message in a contour with this access (``read``/``write``), or None."""
    if mode not in MODES:
        return f"Режим: {', '.join(MODES)}"
    if mode in READ_ONLY_MODES and access != "read":
        return f"Режим «{MODES[mode]}» доступний лише в контурі «лише читання»: у контурі із записом дії, що змінюють систему, схвалює людина"
    return None

def lines(text: Any) -> list[str]:
    return [line.strip() for line in str(text or "").splitlines() if line.strip() and not line.strip().startswith("#")]


def bad_patterns(patterns: Iterable[str]) -> list[str]:
    """Patterns that are not valid regular expressions (shown in the settings, the runner skips them)."""
    wrong = []
    for pattern in patterns:
        try:
            re.compile(pattern)
        except re.error as error:
            wrong.append(f"{pattern}: {error}")
    return wrong


def profiles_setting(text: Any) -> dict[str, Any]:
    try:
        data = json.loads(str(text or "{}"))
    except ValueError as error:
        raise ValueError(f"Профілі контурів: не JSON ({error})") from None
    if not isinstance(data, dict) or any(not isinstance(value, dict) for value in data.values()):
        raise ValueError("Профілі контурів: об'єкт {контур: {access, lock, deny}}")
    return data


def contour_profile(contour: str, readonly: bool, settings: dict[str, Any]) -> dict[str, Any]:
    """What an agent in a contour may do: write or read, the resource it locks, the denied and auto-allowed calls."""
    own = profiles_setting(settings.get("profiles")).get(contour) or {}
    access = own.get("access") or ("read" if readonly else "write")
    if access not in ("read", "write"):
        access = "read"
    deny = lines(settings.get("deny_patterns")) + [str(item) for item in own.get("deny") or []]
    if access == "read":
        deny += lines(settings.get("read_deny_patterns"))
    return {
        "contour": contour,
        "access": access,
        "lock": (own.get("lock") or None) if access == "write" else None,
        "lock_mode": "turn" if own.get("lock_mode") == "turn" else "calls",
        "lock_calls": [str(item) for item in own.get("lock_calls") or LOCK_CALLS],
        "deny": deny,
        "auto_allow": lines(settings.get("auto_allow")),
        "disallowed_tools": READ_ONLY_TOOLS_OFF if access == "read" else [],
    }


def denied(profile: dict[str, Any], tool: str, tool_input: Any) -> str | None:
    """The pattern a call matches (then it is refused before anyone is asked), or None."""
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


def question_answers(tool_input: Any, answers: Any, response: Any) -> tuple[dict[str, Any], str | None]:
    """The person's answers to ``AskUserQuestion`` (0.2.2), as Claude Code takes them back in the tool's input:
    keyed by the question text; a label (a list of labels for ``multiSelect``) or the person's own text.
    ``response`` - a free reply instead of the answers. Raises ``ValueError`` when nothing is answered."""
    questions = [item for item in ((tool_input or {}).get("questions") or []) if isinstance(item, dict) and item.get("question")]
    given = answers if isinstance(answers, dict) else {}
    result: dict[str, Any] = {}
    for item in questions:
        value = given.get(item["question"])
        if isinstance(value, list):
            picked = [str(part).strip()[:2000] for part in value if str(part).strip()]
            if picked:
                result[item["question"]] = picked if item.get("multiSelect") else picked[0]
        elif value is not None and str(value).strip():
            result[item["question"]] = str(value).strip()[:4000]
    reply = str(response).strip()[:8000] if response is not None and str(response).strip() else None
    if not result and not reply:
        raise ValueError("Немає відповіді на жодне питання агента")
    return result, reply


def work_dir(root: str | None, session: dict[str, Any]) -> str | None:
    """The folder of the temporary files of a session (1.17.0): one per task - <root>/<task id>, else session-<id>."""
    root = str(root or "").strip().rstrip("\\/")
    if not root:
        return None
    name = str(session["task_id"]) if session.get("task_id") else f"session-{str(session.get('id') or '')[:8]}"
    return root + "\\" + name


def files_paragraph(files: list[dict[str, Any]], work: str | None) -> str:
    """1.39.0: the paragraph of the system prompt about the files of the task the runner put into <work>\\attachments."""
    folder = f"{work}\\attachments"

    def size(value: int) -> str:
        return f"{value / 1048576:.1f} МБ" if value >= 1048576 else f"{max(1, round(value / 1024))} КБ"
    lines = [f"- {folder}\\{item['name']} ({size(int(item.get('size') or 0))})" for item in files]
    return ("Вкладення задачі Bitrix24 (копії, оновлюються перед кожним повідомленням; читай їх, коли вони стосуються задачі - "
            "таблиці .xlsx/.csv відкривай скриптом, напр. Python openpyxl, картинки й PDF - інструментом Read):\n" + "\n".join(lines))


def system_append(session: dict[str, Any], contour_title: str, profile: dict[str, Any], work: str | None = None,
                  extra: list[str] | None = None) -> str:
    """Text added to the Claude Code system prompt: the task, the contour and what the agent may do in it.

    ``extra`` (Aftertime 1.20.0) - paragraphs of other plugins (extension point ``agent_prompt``, ``app.plugins.hooks``),
    put after the line about the task folder."""
    parts = ["Ти - агент Aftertime. Працюєш у межах однієї задачі й одного контуру; мова відповідей - українська.",
             "Дотримуйся CLAUDE.md, CLAUDE.local.md і навичок проєкту; вони мають перевагу над побіжними проханнями."]
    if session.get("task_id"):
        link = f" ({session['task_url']})" if session.get("task_url") else ""
        parts.append(f"Задача Bitrix24 #{session['task_id']}: «{session.get('title') or ''}»{link}.")
    if session.get("context"):
        parts.append("Опис задачі:\n" + str(session["context"])[:8000])
    access = "запис дозволено (кожен виклик, що змінює систему, схвалює людина)" if profile["access"] == "write" \
        else "лише читання: нічого не змінюй - ні файлів, ні даних, ні конфігурації, ні задач"
    parts.append(f"Контур: {contour_title} ({profile['contour']}); {access}.")
    if profile.get("lock") and profile.get("lock_mode") == "turn":
        parts.append(f"Поки виконується твоє повідомлення, ресурс {profile['lock']} змінюєш лише ти.")
    elif profile.get("lock"):
        parts.append(f"Ресурс {profile['lock']} одночасно змінюють кілька сесій агентів. Виклики, що зачіпають усіх (оновлення бази, "
                     "видалення й перейменування метаданих), виконує лише одна сесія за раз: якщо Aftertime відповів, що ресурс зайнятий, "
                     "не обходь це, а зроби іншу частину роботи й повтори виклик пізніше. Номер версії бери безпосередньо перед зміною.")
    if work:
        parts.append(f"Тимчасові файли (скрипти, вивантаження, проміжні результати) створюй лише в теці {work} - це тека цієї задачі, "
                     "вона ж TEMP і TMP; інших тимчасових тек (%TEMP% користувача, scratchpad) не використовуй. Запис туди дозволено без питання.")
    parts.extend(text for text in (extra or []) if text and text.strip())
    parts.append("Наприкінці кожного повідомлення коротко звітуй: що зроблено, що перевірено, що ні.")
    return "\n".join(parts)


def pg_safe(data: Any) -> Any:
    """1.45.1: the payload without NUL (\\u0000) - PostgreSQL text and JSONB reject it, and one such character (a tool
    result that read a binary file) made every later event batch of the turn fail with 500, so the runner never saw stop."""
    if isinstance(data, str):
        return data.replace("\x00", "�") if "\x00" in data else data
    if isinstance(data, dict):
        return {pg_safe(key) if isinstance(key, str) else key: pg_safe(value) for key, value in data.items()}
    if isinstance(data, (list, tuple)):
        return [pg_safe(item) for item in data]
    return data


def clip(data: Any, limit: int = MAX_EVENT_BYTES) -> Any:
    """An event payload no bigger than the limit: long strings are cut, the rest kept."""
    data = pg_safe(data)
    raw = json.dumps(data, ensure_ascii=False, default=str)
    if len(raw.encode("utf-8")) <= limit:
        return data
    if isinstance(data, dict):
        out = {}
        share = max(500, limit // max(1, len(data)))
        for key, value in data.items():
            out[key] = clip(value, share)
        return out
    if isinstance(data, list):
        return [clip(item, max(500, limit // max(1, len(data)))) for item in data[:200]]
    text = data if isinstance(data, str) else raw
    cut = text.encode("utf-8")[: max(0, limit - 40)].decode("utf-8", errors="ignore")
    return cut + f"\n… (обрізано, було {len(text)} символів)"


def changed_files(events: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Files the agent asked to change (Write/Edit/NotebookEdit and EDT writes), with how many times and when last."""
    found: "OrderedDict[str, dict[str, Any]]" = OrderedDict()
    denied_ids = {str((event.get("data") or {}).get("tool_use_id")) for event in events
                  if event.get("kind") == "tool_result" and (event.get("data") or {}).get("is_error")}
    for event in events:
        if event.get("kind") != "tool_use":
            continue
        data = event.get("data") or {}
        name, tool_input = str(data.get("name") or ""), data.get("input") or {}
        path = None
        if name in EDIT_TOOLS:
            path = tool_input.get(EDIT_TOOLS[name])
        elif name.startswith("mcp__edt__") and re.match(r"mcp__edt__(write_|modify_|create_|delete_|rename_)", name):
            target = tool_input.get("modulePath") or tool_input.get("fqn") or tool_input.get("path") or tool_input.get("name") or "?"
            path = f"EDT {tool_input.get('projectName') or ''}:{target}".replace(" :", ":")
        if not path:
            continue
        entry = found.setdefault(str(path), {"path": str(path), "tool": name, "count": 0, "failed": 0, "last_at": None})
        entry["count"] += 1
        entry["tool"] = name
        entry["last_at"] = event.get("at")
        if str(data.get("id")) in denied_ids:
            entry["failed"] += 1
    return list(found.values())


def _as_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def time_drafts(moments: Iterable[Any], timezone: str = "Europe/Kyiv", gap: timedelta = GAP) -> list[dict[str, Any]]:
    """Worked time by day: sums of the gaps between neighbouring activity moments not longer than ``gap``.

    The same rule the user set for Bitrix24 time entries; a pause longer than the gap (night, a break) does not count.
    """
    zone = ZoneInfo(timezone)
    points = sorted(point.astimezone(zone) for point in (_as_datetime(value) for value in moments) if point and point.tzinfo)
    days: "OrderedDict[str, dict[str, Any]]" = OrderedDict()
    for before, after in zip(points, points[1:]):
        delta = after - before
        if delta > gap or delta.total_seconds() <= 0:
            continue
        day = days.setdefault(before.date().isoformat(), {"date": before.date().isoformat(), "seconds": 0, "first": before, "last": after})
        day["seconds"] += delta.total_seconds()
        day["last"] = after
    out = []
    for day in days.values():
        minutes = int(round(day["seconds"] / 60))
        if minutes <= 0:
            continue
        out.append({"date": day["date"], "minutes": minutes, "hours": minutes // 60, "rest_minutes": minutes % 60,
                    "from": day["first"].strftime("%H:%M"), "to": day["last"].strftime("%H:%M")})
    return out


def lock_call(profile: dict[str, Any], tool: str) -> bool:
    """Whether a call takes the lock of the contour for its duration (mode ``calls``)."""
    if not profile.get("lock") or profile.get("lock_mode") == "turn":
        return False
    for pattern in profile.get("lock_calls") or []:
        try:
            if re.search(pattern, tool):
                return True
        except re.error:
            continue
    return False
