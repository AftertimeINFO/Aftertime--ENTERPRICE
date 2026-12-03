"""Rules of the hooks plugin that need no database (Aftertime 1.32.0): the default hooks, their validation, the stages of
a task, the PowerShell the bridge runs on the host and how a request of the agent is recognised.

A hook is ``{id, title, stage, event, enabled, confirm, contours, actions}``:
- ``event`` - ``session_created`` (Aftertime runs it when an agent session is created for a task) or ``request`` (the agent
  asks with ``POST …/sessions/<id>/run/<hook>``, or a person presses the button of the stage);
- ``confirm`` - a request of the agent waits for a person (the approval card of the session); a person's button runs at once;
- ``actions`` - done in order by Aftertime; a failed action stops the rest except the ones with ``always`` (Apache is started
  again even when the update failed).
"""

from __future__ import annotations

import copy
import re
import shlex
from typing import Any

# 0.7.0: ``stage_opened`` - Aftertime runs the hook when its stage opens (for «Перевірка» - after a successful update)
EVENTS = {"session_created": "Створено агента для задачі", "request": "Запит агента або кнопка стадії",
          "stage_opened": "Відкрито стадію (автоматично)"}

ACTIONS: dict[str, dict[str, Any]] = {
    "b24_stage": {"title": "Стадія задачі Bitrix24", "params": {"stage": "Розробка"}},
    "apache_stop": {"title": "Зупинити Apache (хост)", "params": {"service": "Apache2.4-SKI", "task": "Stop-Apache2.4-SKI", "timeout_s": 120}},
    "apache_start": {"title": "Запустити Apache (хост)", "params": {"service": "Apache2.4-SKI", "task": "Restart-Apache2.4-SKI", "timeout_s": 120}},
    "edt_update": {"title": "Оновити базу через EDT", "params": {"project": "CORE_DEV", "application": "", "full_update": False, "external_changes": "",
                                                                 "wait_min": 40}},
    "version_check": {"title": "Звірити версію конфігурації", "params": {"url": "http://localhost/ski-dev2/hs/bukovel/test/version",
                                                                         "user": "Адміністратор", "timeout_s": 120}},
    "host_script": {"title": "Скрипт PowerShell на хості", "params": {"script": [], "timeout_s": 600}},
    "b24_time": {"title": "Запис фактичного часу Bitrix24", "params": {"template": "Claude Code (ШІ): {summary}"}},
    "b24_comment": {"title": "Коментар-звіт у задачу", "params": {"template": "Виконано: {summary}.{version_line} Прошу перевірити."}},
    "b24_complete": {"title": "Контроль і «Завершити»", "params": {"control": True}},
}

DEFAULT_HOOKS: list[dict[str, Any]] = [
    {"id": "start", "title": "Розробка", "stage": "development", "event": "session_created", "enabled": True, "confirm": False,
     "contours": ["dev"], "description": "Агента створено для задачі - задача переходить у стадію «Розробка».",
     "actions": [{"type": "b24_stage", "stage": "Розробка"}]},
    {"id": "update", "title": "Оновлення бази", "stage": "update", "event": "request", "enabled": True, "confirm": True,
     "contours": ["dev"], "description": "Оновлення бази з EDT виконує Aftertime: Apache зупиняється, база оновлюється, Apache "
                                         "запускається знову, версія конфігурації звіряється з очікуваною.",
     "actions": [{"type": "apache_stop"}, {"type": "edt_update"}, {"type": "apache_start", "always": True}, {"type": "version_check"}]},
    # 0.7.0 (вимога користувача 30.11): in DEV the task handed over for the check goes to «Тестування» in Bitrix24
    {"id": "review", "title": "Передача на перевірку", "stage": "review", "event": "stage_opened", "enabled": True, "confirm": False,
     "contours": ["dev"], "description": "Базу оновлено - задача передається на перевірку: у Bitrix24 вона переходить у стадію "
                                         "«Тестування». «Повернути у розробку» повертає її в стадію «Розробка».",
     "actions": [{"type": "b24_stage", "stage": "Тестування"}]},
    {"id": "close", "title": "Закриття задачі", "stage": "close", "event": "request", "enabled": True, "confirm": True,
     "contours": ["dev"], "description": "Штатне закриття: фактичний час за днями, коментар-звіт, контроль постановника і «Завершити».",
     "actions": [{"type": "b24_time"}, {"type": "b24_comment"}, {"type": "b24_complete"}]},
]

# 0.4.0: «Перевірка» - a person checks the updated infobase: «Пройдено» opens «Закриття», «Повернути у розробку» - back
STAGES = [("development", "Розробка"), ("update", "Оновлення"), ("review", "Перевірка"), ("close", "Закриття"),
          ("archive", "Архівування")]
# no hook: only the buttons of a person; 0.5.0: «Архівування» - the only place a session goes to the archive;
# 0.7.0: «Перевірка» keeps the buttons of a person and may have a hook too (``stage_opened``)
PERSON_STAGES = ("review", "archive")
NO_HOOK_STAGES = ("archive",)
FINAL = ("success", "failed", "canceled")
ACTIVE = ("running", "queued")  # 0.9.0: «queued» - an update waits for the update of another task to finish
VERSION_RE = re.compile(r"^\d+(\.\d+){1,3}$")


def defaults() -> list[dict[str, Any]]:
    return copy.deepcopy(DEFAULT_HOOKS)


def action_view(action: dict[str, Any]) -> dict[str, Any]:
    """An action with its defaults filled in (what will actually run)."""
    kind = ACTIONS.get(str(action.get("type")))
    if kind is None:
        return dict(action)
    return {**kind["params"], **action, "title": action.get("title") or kind["title"]}


def normalize(hook: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """A hook as stored, and what is wrong with it."""
    errors: list[str] = []
    hook_id = str(hook.get("id") or "").strip()
    if not re.fullmatch(r"[a-z][a-z0-9_-]{1,39}", hook_id):
        errors.append("id: латинські малі літери, цифри, «-», «_» (2-40)")
    event = str(hook.get("event") or "request")
    if event not in EVENTS:
        errors.append(f"event: {', '.join(EVENTS)}")
    stage = str(hook.get("stage") or "")
    hook_stages = [key for key, _ in STAGES if key not in NO_HOOK_STAGES]
    if stage and stage not in hook_stages:
        errors.append(f"stage: {', '.join(hook_stages)} або порожньо")
    if event == "stage_opened" and stage != "review":
        errors.append("event stage_opened: лише для стадії review («Перевірка»)")
    actions = []
    for index, action in enumerate(hook.get("actions") or []):
        if not isinstance(action, dict) or action.get("type") not in ACTIONS:
            errors.append(f"дія {index + 1}: тип {', '.join(ACTIONS)}")
            continue
        clean = {key: value for key, value in action.items() if key in ("type", "title", "always") or key in ACTIONS[action["type"]]["params"]}
        if action["type"] == "host_script" and not [line for line in clean.get("script") or [] if str(line).strip()]:
            errors.append(f"дія {index + 1}: порожній скрипт")
        actions.append(clean)
    if not actions:
        errors.append("хук без дій")
    contours = [str(item).strip() for item in hook.get("contours") or [] if str(item).strip()]
    return {"id": hook_id, "title": str(hook.get("title") or hook_id)[:120], "stage": stage, "event": event,
            "enabled": bool(hook.get("enabled", True)), "confirm": bool(hook.get("confirm", event == "request")) and event == "request",
            "contours": contours or ["dev"], "description": str(hook.get("description") or "")[:2000], "actions": actions}, errors


def applies(hook: dict[str, Any], contour: str) -> bool:
    return bool(hook.get("enabled")) and contour in (hook.get("contours") or ["dev"])


def check_params(hook: dict[str, Any], params: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """What a request may pass to a hook: ``version`` (the version expected after the update), ``summary`` (what was done -
    the comment of the time entries and of the report), ``comment`` (the report itself, defaults to the summary)."""
    errors: list[str] = []
    out: dict[str, Any] = {}
    kinds = {action.get("type") for action in hook.get("actions") or []}
    version = str(params.get("version") or "").strip()
    if version:
        if not VERSION_RE.match(version):
            errors.append("version: формат x.y.z.w")
        out["version"] = version
    # 0.3.0: both are optional - without them the templates of the actions are used (the standard closing)
    summary = str(params.get("summary") or "").strip()[:2000]
    comment = str(params.get("comment") or "").strip()[:10000]
    if summary:
        out["summary"] = summary
    if comment:
        out["comment"] = comment
    return out, errors


TEMPLATE_FIELDS = {"task_id": "номер задачі", "title": "назва задачі", "summary": "що зроблено (типово - назва задачі)",
                   "version": "версія конфігурації з останнього оновлення", "version_line": "« Версія конфігурації X.» або порожньо",
                   "date": "дата закриття"}


class _Blank(dict):
    def __missing__(self, key: str) -> str:
        return ""


def render(template: str, values: dict[str, Any]) -> str:
    """A template of an action: ``{title}``, ``{summary}``, ``{version_line}`` … (``TEMPLATE_FIELDS``); unknown - empty."""
    try:
        text = str(template or "").format_map(_Blank({key: "" if value is None else value for key, value in values.items()}))
    except (ValueError, IndexError):
        text = str(template or "")
    return re.sub(r"\.\.+", ".", re.sub(r"[ 	]{2,}", " ", text)).strip()


def closing_values(task_id: Any, title: str, summary: str, version: str | None, date: str) -> dict[str, Any]:
    return {"task_id": task_id or "", "title": title or "", "summary": (summary or title or "").strip().rstrip("."),
            "version": version or "", "version_line": f" Версія конфігурації {version}." if version else "", "date": date}


# ---------------------------------------------------------------- PowerShell for the bridge (host)


def ps_quote(value: Any) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def apache_script(action: dict[str, Any], start: bool) -> list[str]:
    """Stop or start the web server through its scheduled task (the task runs as SYSTEM; the bridge has no admin rights)."""
    service, task, limit = ps_quote(action["service"]), ps_quote(action["task"]), int(action.get("timeout_s") or 120)
    want = "Running" if start else "Stopped"
    return [
        f"$svc = {service}; $want = '{want}'",
        "$now = (Get-Service $svc -ErrorAction Stop).Status; \"$svc зараз: $now\"",
        f"if ($now -ne $want) {{ schtasks /run /tn {task} | Out-Host; if ($LASTEXITCODE) {{ \"schtasks: код $LASTEXITCODE\"; exit 1 }} }}",
        f"$t = 0; while ((Get-Service $svc).Status -ne $want -and $t -lt {limit}) {{ Start-Sleep -Seconds 1; $t++ }}",
        "$now = (Get-Service $svc).Status; \"$svc після: $now\"; if ($now -ne $want) { exit 1 }",
    ]


def version_script(action: dict[str, Any], expected: str | None) -> list[str]:
    """Ask the HTTP service of the infobase for ``ConfigVersion`` (Basic, the technical user with an empty password) and
    compare it with the version the update had to bring; the service needs a few seconds after Apache starts."""
    limit = int(action.get("timeout_s") or 120)
    return [
        f"$url = {ps_quote(action['url'])}; $expected = {ps_quote(expected or '')}",
        f"$h = @{{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes({ps_quote(str(action['user']) + ':')})) }}",
        f"$v = $null; $t = 0; while (-not $v -and $t -lt {limit}) {{ try {{ $v = (Invoke-RestMethod $url -Headers $h -TimeoutSec 20).ConfigVersion }} "
        "catch { Start-Sleep -Seconds 3; $t += 3 } }",
        "if (-not $v) { \"Версію не прочитано: $url\"; exit 1 }",
        # 0.9.0: one update may cover several tasks - the version is the newest of them or newer (another task of the
        # same EDT project raised it later); only an older one means the update did not bring the changes
        "\"ConfigVersion: $v\"; if ($expected -and ([version]$v -lt [version]$expected)) { \"Очікувалась щонайменше $expected\"; exit 2 }",
        "if ($expected -and $v -ne $expected) { \"Версія новіша за очікувану: оновлення включає зміни інших задач\" }",
    ]


# ---------------------------------------------------------------- one update for several tasks (0.9.0)


def version_key(value: Any) -> tuple[int, ...]:
    """``1.90.2.10`` -> (1, 90, 2, 10); not a version -> ()."""
    text = str(value or "").strip()
    return tuple(int(part) for part in text.split(".")) if VERSION_RE.match(text) else ()


def newest(versions: list[Any]) -> str | None:
    """The newest of the versions (the one the shared update has to bring at least)."""
    found = [str(item).strip() for item in versions if version_key(item)]
    return max(found, key=version_key) if found else None


def covered(version: Any, actual: Any) -> bool:
    """A task is covered by an update when the infobase got its version or a newer one (a task without a version - by
    the update itself)."""
    if not version_key(version):
        return True
    return bool(version_key(actual)) and version_key(actual) >= version_key(version)


def edt_step(run: dict[str, Any]) -> dict[str, Any] | None:
    return next((step for step in run.get("steps") or [] if step.get("type") == "edt_update"), None)


def joinable(run: dict[str, Any], hook_id: str) -> bool:
    """0.9.0: a request of another task joins a run of the update that has not started updating the infobase yet
    (queued or still stopping Apache): EDT will put the changes of both tasks into the infobase at once."""
    step = edt_step(run)
    return (run.get("hook") == hook_id and run.get("status") in ("running", "queued")
            and step is not None and step.get("status") == "pending")


def host_script(action: dict[str, Any], params: dict[str, Any]) -> list[str]:
    kind = action["type"]
    if kind == "apache_stop":
        return apache_script(action, start=False)
    if kind == "apache_start":
        return apache_script(action, start=True)
    if kind == "version_check":
        return version_script(action, params.get("version"))
    return [str(line) for line in action.get("script") or [] if str(line).strip()]


HOST_ACTIONS = ("apache_stop", "apache_start", "version_check", "host_script")


def found_version(log: str) -> str | None:
    match = re.search(r"ConfigVersion: (\S+)", log or "")
    return match.group(1) if match else None


# ---------------------------------------------------------------- the agent asks


def run_path(api_base: str, session_id: str, hook_id: str) -> str:
    return f"{api_base.rstrip('/')}/plugins/hooks/sessions/{session_id}/run/{hook_id}"


RUN_URL = re.compile(r"https?://(?:127\.0\.0\.1|localhost):\d+/api/v1/plugins/hooks/sessions/([0-9a-zA-Z-]+)/run/([a-z][a-z0-9_-]*)")


def requested_hook(tool: str, tool_input: Any) -> tuple[str, str] | None:
    """(session id, hook id) when the call is the agent's request to run a hook: ``curl … -X POST <api>/plugins/hooks/
    sessions/<id>/run/<hook>`` in Bash, or ``Invoke-RestMethod -Method Post <url>`` in PowerShell; one command only."""
    if tool not in ("Bash", "PowerShell"):
        return None
    command = str((tool_input or {}).get("command") or "") if isinstance(tool_input, dict) else ""
    command = command.replace("\\\n", " ").strip()
    if not command or re.search(r"[`\n]|\$\(", command):  # substitutions run even inside double quotes
        return None
    found = RUN_URL.findall(command)
    if len(found) != 1:
        return None
    try:
        lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|<>")
        lexer.whitespace_split = True
        words = list(lexer)
    except ValueError:
        return None
    if any(word and set(word) <= set(";&|<>") for word in words):  # a second command or a redirection outside quotes
        return None
    if not words or words[0].lower() not in ("curl", "curl.exe", "invoke-restmethod", "irm", "invoke-webrequest", "iwr"):
        return None
    return found[0]


def rule_draft(hook: dict[str, Any]) -> dict[str, Any]:
    """1.45.0 (вимога користувача 30.11): the rule «Дозволити й запам'ятати» offers for a hook that asks a person - one
    for every session, task and parameter (version) of the hook, so the request is asked once, not per task or per call."""
    return {"kind": "hook", "tool": "", "scope": "hook", "pattern": hook["id"],
            "title": f"Хук «{hook['title']}» без питання (усі задачі й сесії, будь-які параметри)"}


def touches_update(tool: str) -> bool:
    """The direct update of the infobase from EDT that the hook «Оновлення бази» replaces."""
    return tool == "mcp__edt__update_database"


# 1.65.0: the sign-in is required - the agent sends the token of its session (env of its Claude Code)
AUTH = ' -H "Authorization: Bearer $AFTERTIME_SESSION_TOKEN"'


def prompt(session_id: str, api_base: str, hooks: list[dict[str, Any]]) -> str | None:
    """The paragraph of the agent's system prompt: which stages Aftertime runs and how to ask for them."""
    asked = [hook for hook in hooks if hook["event"] == "request"]
    if not asked:
        return None
    lines = ["Хуки задачі (Aftertime): штатні операції стадій виконує Aftertime, а не ти. Запит - одна команда без інших "
             "у тому ж рядку; відповідь містить id запуску, результат чекай командою "
             f"curl -s{AUTH} \"{api_base.rstrip('/')}/plugins/hooks/runs/<id>?wait=110\" (повторюй, доки status не success/failed). "
             "Заголовок з $AFTERTIME_SESSION_TOKEN (змінна середовища, задає Aftertime) обов'язковий: без нього - 401."]
    for hook in asked:
        url = run_path(api_base, session_id, hook["id"])
        kinds = {action.get("type") for action in hook["actions"]}
        if "edt_update" in kinds:
            body = '{"version": "<нова версія x.y.z.w>"}'
            lines.append(f"- «{hook['title']}»: базу НЕ оновлюй через EDT-MCP (update_database заборонено) і Apache не зупиняй - "
                         f"після змін і перевірки помилок EDT виконай curl -s -X POST \"{url}\"{AUTH} -H \"Content-Type: application/json\" "
                         f"-d '{body}'. Aftertime зупинить Apache, оновить базу, запустить Apache і звірить ConfigVersion. "
                         "Якщо базу вже оновлюють для іншої задачі, запит приєднається до того оновлення або стане в чергу "
                         "(відповідь має той самий формат; чекай результат за її id); ConfigVersion може бути новішою за "
                         "твою - це зміни інших задач того самого проєкту.")
        elif kinds & {"b24_time", "b24_comment", "b24_complete"}:
            body = '{"summary": "<що зроблено, 1-2 речення>", "comment": "<звіт для постановника>"}'
            lines.append(f"- «{hook['title']}»: коли людина сказала закрити задачу, не пиши час, коментар і не завершуй задачу сам "
                         f"через MCP bitrix24 - виконай curl -s -X POST \"{url}\"{AUTH} -H \"Content-Type: application/json\" -d '{body}' "
                         "(summary і comment необов'язкові: без них - стандартний шаблон хука). Закриття - лише після того, як "
                         "людина пройшла стадію «Перевірка» (кнопка «Пройдено» в панелі «Стадії»); якщо людина повернула задачу "
                         "у розробку, доопрацюй її, і після нового оновлення бази вона перевірить знову.")
        else:
            lines.append(f"- «{hook['title']}»: curl -s -X POST \"{url}\"{AUTH} -H \"Content-Type: application/json\" -d '{{}}'.")
        if hook.get("confirm"):
            lines[-1] += " Запит схвалює людина."
    return "\n".join(lines)


# ---------------------------------------------------------------- the order of the stages (1.35.0)

TASK_CONTROL, TASK_APPROVED = 4, 5  # Bitrix24: «Очікує на контроль», «Завершена» (the creator pressed «Затвердити»)
TASK_STATUS_NAMES = {1: "Нова", 2: "Чекає виконання", 3: "Виконується", 4: "Очікує на контроль", 5: "Завершена",
                     6: "Відкладена", 7: "Відхилена"}

EDT_WRITE = re.compile(r"^mcp__edt__(write_|modify_|create_|delete_|rename_|clone_|adopt_|apply_quick_fix|import_)")


def edt_changed(tool_names: list[str]) -> bool:
    """Whether the agent changed the configuration in EDT (calls after the last update of the infobase)."""
    return any(EDT_WRITE.match(str(name or "")) for name in tool_names)


def stage_access(last: dict[str, dict[str, Any] | None], changed_since_update: bool, has_update: bool,
                 developed: bool = True, reviewed: bool = False, archived: bool = False,
                 task_status: int | None = 5, status_problem: str = "") -> dict[str, dict[str, Any]]:
    """What a person may press now and how each stage looks (0.3.0, вимога користувача 30.11):
    - «Розробка» starts by itself with the session (``active`` - в роботі) and ends with the button «Завершено» (``done``);
    - «Оновлення» opens after the development is done, locks once the infobase is updated and opens again when EDT got
      new changes;
    - «Перевірка» (0.4.0) opens after a successful update that is still current (``review`` - на перевірці): «Пройдено»
      (``reviewed``) or «Повернути у розробку»;
    - «Закриття» opens after the check is passed and locks once the task is closed.
    - «Архівування» (0.8.0, вимога користувача 30.11) opens only when the creator approved the task in Bitrix24
      (``task_status`` 5 «Завершена» - «Затвердити»); until then it is ``control`` (на контролі, the icon blinks).
    ``completed`` - the stage is done (green, folded)."""
    def state(stage: str) -> str:
        return str((last.get(stage) or {}).get("status") or "pending")

    out: dict[str, dict[str, Any]] = {}
    if developed:
        out["development"] = {"state": "done", "available": False, "completed": True, "note": ""}
    else:
        out["development"] = {"state": "active", "available": True, "completed": False,
                              "note": "Агент працює над задачею. Натисніть «Завершено», коли розробку закінчено"}
    update, close = state("update"), state("close")
    updated = update == "success" and not changed_since_update
    if update == "running":
        out["update"] = {"available": False, "note": "Оновлення виконується"}
    elif update == "queued":
        out["update"] = {"available": False, "note": "Оновлення в черзі: чекає завершення оновлення бази для іншої задачі"}
    elif updated:
        out["update"] = {"available": False, "note": "Базу оновлено. Кнопка відкриється, коли в EDT з'являться нові зміни"}
    elif not developed:
        out["update"] = {"available": False, "note": "Спершу завершіть розробку (стадія «Розробка»)"}
    elif update == "success":
        out["update"] = {"available": True, "note": "Після оновлення в EDT є нові зміни - оновіть базу знову"}
    else:
        out["update"] = {"available": True, "note": ""}
    out["update"].update(state=update if not (update == "success" and changed_since_update) else "pending", completed=updated)
    # 0.4.0: «Перевірка» - between the update and the closing
    not_ready = None
    if not developed:
        not_ready = "Спершу завершіть розробку (стадія «Розробка»)"
    elif has_update and not updated:
        not_ready = ("Після оновлення в EDT є нові зміни - спершу оновіть базу" if update == "success"
                     else "Спершу оновіть базу (стадія «Оновлення»)")
    passed = close == "success" or (reviewed and not not_ready)
    if passed:
        out["review"] = {"state": "done", "available": False, "completed": True, "note": "Перевірку пройдено"}
    elif not_ready:
        out["review"] = {"state": "pending", "available": False, "completed": False, "note": not_ready}
    else:
        out["review"] = {"state": "review", "available": True, "completed": False,
                         "note": "Перевірте задачу в оновленій базі: «Пройдено» відкриє «Закриття», «Повернути у розробку» - "
                                 "задача повертається агенту"}
    if close == "running":
        out["close"] = {"available": False, "note": "Закриття виконується"}
    elif close == "success":
        out["close"] = {"available": False, "note": "Задачу закрито"}
    elif not_ready:
        out["close"] = {"available": False, "note": not_ready}
    elif not passed:
        out["close"] = {"available": False, "note": "Спершу пройдіть перевірку (стадія «Перевірка»)"}
    else:
        out["close"] = {"available": True, "note": ""}
    out["close"].update(state=close, completed=close == "success")
    # 0.5.0 (вимога користувача 30.11): the session goes to the archive only here, after the task is closed
    if archived:
        out["archive"] = {"state": "done", "available": False, "completed": True, "note": "Сесію заархівовано"}
    elif close == "success" and task_status == TASK_APPROVED:
        out["archive"] = {"state": "pending", "available": True, "completed": False,
                          "note": "Задачу затверджено в Bitrix24 - сесію агента можна заархівувати"}
    elif close == "success":
        # 0.8.0: closed by the hook, but not approved yet - «В архів» waits for «Затвердити» of the creator
        if task_status is None:
            note = (f"Статус задачі в Bitrix24 не прочитано ({status_problem or 'немає відповіді'}). "
                    "«В архів» відкриється, коли постановник затвердить задачу")
        elif task_status == TASK_CONTROL:
            note = ("Задача очікує на контроль постановника в Bitrix24. «В архів» відкриється, коли постановник "
                    "натисне «Затвердити»")
        else:
            note = (f"Задачу не затверджено: у Bitrix24 статус «{TASK_STATUS_NAMES.get(task_status, task_status)}». "
                    "«В архів» відкриється після «Затвердити» постановника")
        out["archive"] = {"state": "control", "available": False, "completed": False, "note": note}
    else:
        out["archive"] = {"state": "pending", "available": False, "completed": False,
                          "note": "Спершу закрийте задачу (стадія «Закриття»)"}
    return out
