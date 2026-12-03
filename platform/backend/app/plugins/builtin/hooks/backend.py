"""Plugin «Хуки задач» (hooks 0.1.0, Aftertime 1.32.0): the standard operations of the stages of a task are done by
Aftertime, not by the agent.

- «Розробка»: an agent session is created for a task -> the task moves to the stage «Розробка» in Bitrix24.
- «Оновлення бази»: the agent asks Aftertime (``POST /plugins/hooks/sessions/<id>/run/update``) instead of calling
  ``update_database`` of EDT-MCP: Aftertime stops Apache on the host (through the bridge, a job like a local pipeline job),
  updates the infobase through EDT-MCP, starts Apache again and compares ``ConfigVersion`` with the expected version.
- «Закриття задачі»: time entries by day (from the activity of the session), a report comment, the control of the task
  creator and «Завершити».

Hooks are kept in ``center_snapshots['hooks-config']``, every run in ``center_snapshots['hooks-run:<id>']``; a run is done
by a thread of the API process, its steps are visible in the panel «Стадії» of the agent session and as notices in the
conversation. The plugin decides two kinds of agent calls (extension point ``agent_policy``): the direct update of the
infobase is denied, a request to run a hook is allowed or put to a person (``confirm``).
"""

from __future__ import annotations

import copy
import secrets
import threading
import time
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app import secret_store
from app.db import SessionLocal, get_db
from app.models import CenterSnapshot, LabPipelineJob, LabPipelineRun, LabSecret
from app.plugins import hooks as points

from . import engine

CONFIG_KEY = "hooks-config"
RUN_PREFIX = "hooks-run:"
HOST_CLAIM_S = 90  # the bridge takes a pipeline job within seconds; longer means it is not running
_active: set[str] = set()
_guard = threading.Lock()
_join = threading.Lock()  # 0.9.0: a request joins a run of the update / the run starts updating - one at a time
QUEUE_POLL_S = 3.0


class HookError(Exception):
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


# ---------------------------------------------------------------- hooks and runs


def load_hooks(db: Session) -> list[dict[str, Any]]:
    row = db.get(CenterSnapshot, CONFIG_KEY)
    stored = (row.data or {}).get("hooks") if row else None
    return stored if stored else engine.defaults()


def save_hooks(db: Session, items: list[dict[str, Any]]) -> None:
    row = db.get(CenterSnapshot, CONFIG_KEY)
    if row is None:
        db.add(CenterSnapshot(id=CONFIG_KEY, data={"hooks": items}, received_at=_now()))
    else:
        row.data, row.received_at = {"hooks": items}, _now()


def find_hook(db: Session, hook_id: str) -> dict[str, Any] | None:
    return next((item for item in load_hooks(db) if item["id"] == hook_id), None)


def run_rows(db: Session, session_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    query = select(CenterSnapshot).where(CenterSnapshot.id.like(RUN_PREFIX + "%"))
    if session_id:
        # 0.9.0: a shared update belongs to every task it covers (``sessions``), not only to the one that started it
        query = query.where(or_(CenterSnapshot.data["session_id"].astext == session_id,
                                CenterSnapshot.data["sessions"].contains([session_id])))
    rows = db.scalars(query.order_by(CenterSnapshot.received_at.desc()).limit(max(1, min(limit, 500)))).all()
    return [settle(db, row) for row in rows]


def settle(db: Session, row: CenterSnapshot) -> dict[str, Any]:
    """A run as stored; one marked running that no thread of this process does was cut by a restart of the API."""
    data = dict(row.data or {})
    if data.get("status") in engine.ACTIVE and data.get("id") not in _active:
        steps = [{**step, "status": "failed" if step.get("status") == "running" else step.get("status")} for step in data.get("steps") or []]
        data.update(status="failed", steps=steps, error="перервано перезапуском Aftertime", finished_at=_iso(_now()))
        row.data = data
        db.commit()
    return data


def mark_key(session_id: str) -> str:
    """0.3.0: marks of a session's stages (``development_done_at``); the id fits ``center_snapshots.id`` (40)."""
    return "hkm:" + session_id.replace("-", "")[:36]


def get_mark(db: Session, session_id: str) -> dict[str, Any]:
    row = db.get(CenterSnapshot, mark_key(session_id))
    return dict(row.data or {}) if row else {}


def set_mark(db: Session, session_id: str, values: dict[str, Any]) -> dict[str, Any]:
    row = db.get(CenterSnapshot, mark_key(session_id))
    data = {**(dict(row.data or {}) if row else {}), **values, "session_id": session_id}
    if row is None:
        db.add(CenterSnapshot(id=mark_key(session_id), data=data, received_at=_now()))
    else:
        row.data, row.received_at = data, _now()
    db.commit()
    return data


def developed(mark: dict[str, Any], runs: list[dict[str, Any]]) -> bool:
    """The development is over: a person pressed «Завершено», or the update was already asked for (by the agent or a
    person - nobody updates the infobase in the middle of the work it is for)."""
    if "development_done_at" in mark:  # set by «Завершено», by a request to update, or cleared by «Повернути в розробку»
        return bool(mark["development_done_at"])
    return any(item.get("stage") == "update" and item.get("status") in ("running", "queued", "success") for item in runs)


def reviewed(mark: dict[str, Any], updated: dict[str, Any] | None) -> bool:
    """0.4.0: a person pressed «Пройдено» after the last successful update (a check of an older infobase does not count)."""
    passed = mark.get("review_passed_at")
    if not passed:
        return False
    finished = (updated or {}).get("finished_at")
    if not finished:
        return True
    try:
        return datetime.fromisoformat(str(passed)) >= datetime.fromisoformat(str(finished))
    except ValueError:
        return False


def write_run(db: Session, data: dict[str, Any]) -> None:
    row = db.get(CenterSnapshot, RUN_PREFIX + data["id"])
    if row is None:
        db.add(CenterSnapshot(id=RUN_PREFIX + data["id"], data=data, received_at=_now()))
    else:
        row.data = copy.deepcopy(dict(data))
        flag_modified(row, "data")
    db.commit()


def note(db: Session, session_id: str, text: str) -> None:
    """A notice in the conversation of the agent session (best effort: the run goes on without it)."""
    try:
        from app.plugins.builtin.agents.backend import add_event
        from app.plugins.builtin.agents.models import AgentSession

        session = db.get(AgentSession, session_id)
        if session is not None:
            add_event(db, session, "notice", {"text": text})
            db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()


# ---------------------------------------------------------------- Bitrix24


def b24(db: Session):
    from app.plugins.builtin.devportal.backend import B24Client

    webhook = secret_store.get(db, "plugin.devportal.webhook")       # 1.67.0
    if not webhook:
        raise HookError("вебхук плагіна «Задачі Bitrix24» не задано")
    return B24Client(webhook, timeout=30)


def b24_call(client: Any, method: str, params: dict[str, Any]) -> Any:
    from app.plugins.builtin.devportal.backend import B24Error

    try:
        return client.call(method, params).get("result")
    except B24Error as error:
        raise HookError(str(error)) from None


def b24_task(client: Any, task_id: int, fields: list[str]) -> dict[str, Any]:
    task = (b24_call(client, "tasks.task.get", {"taskId": task_id, "select": ["ID", *fields]}) or {}).get("task") or {}
    if not task:
        raise HookError(f"задачу {task_id} не знайдено")
    return task


def pick(task: dict[str, Any], *names: str) -> Any:
    for name in names:
        if name in task:
            return task[name]
    return None


def do_stage(db: Session, run: dict[str, Any], action: dict[str, Any]) -> str:
    client = b24(db)
    task = b24_task(client, run["task_id"], ["GROUP_ID", "STAGE_ID"])
    group, current = int(pick(task, "groupId", "GROUP_ID") or 0), int(pick(task, "stageId", "STAGE_ID") or 0)
    stages = b24_call(client, "task.stages.get", {"entityId": group, "isAdmin": False}) or {}
    items = [{"id": int(item["ID"]), "title": str(item.get("TITLE") or "")} for item in (stages.values() if isinstance(stages, dict) else stages)]
    want = str(action["stage"]).strip().lower()
    target = next((item for item in items if item["title"].strip().lower() == want), None) \
        or next((item for item in items if want in item["title"].lower()), None)
    if target is None:
        raise HookError(f"стадії «{action['stage']}» немає; є: {', '.join(item['title'] for item in items)}")
    before = next((item["title"] for item in items if item["id"] == current), str(current))
    if current == target["id"]:
        return f"задача вже в стадії «{target['title']}»"
    b24_call(client, "task.stages.movetask", {"id": run["task_id"], "stageId": target["id"]})
    after = int(pick(b24_task(client, run["task_id"], ["STAGE_ID"]), "stageId", "STAGE_ID") or 0)
    if after != target["id"]:
        raise HookError(f"Bitrix24 не перевів задачу: стадія {after}")
    return f"«{before}» -> «{target['title']}»"


def recorded_minutes(db: Session, session_id: str, run_id: str) -> dict[str, int]:
    """Minutes already written to Bitrix24 by earlier closing runs of this session, by day."""
    done: dict[str, int] = {}
    for item in run_rows(db, session_id, 200):
        if item["id"] == run_id:
            continue
        for step in item.get("steps") or []:
            for day, minutes in ((step.get("data") or {}).get("recorded") or {}).items():
                done[day] = done.get(day, 0) + int(minutes)
    return done


def closing(db: Session, session_id: str, task_id: Any, title: str, params: dict[str, Any]) -> dict[str, Any]:
    """0.3.0: the values of the closing templates - the version is the one the last successful update confirmed."""
    version = params.get("version")
    for item in run_rows(db, session_id, 100):
        if item.get("stage") == "update" and item.get("status") == "success":
            version = version or (item.get("result") or {}).get("version") or (item.get("params") or {}).get("version")
            break
    date = datetime.now(ZoneInfo("Europe/Kyiv")).strftime("%d.%m.%Y")
    return engine.closing_values(task_id, title, str(params.get("summary") or ""), version, date)


def closing_texts(db: Session, hook: dict[str, Any] | None, session_id: str, task_id: Any, title: str, params: dict[str, Any]) -> dict[str, str]:
    values = closing(db, session_id, task_id, title, params)
    actions = {action["type"]: engine.action_view(action) for action in (hook or {}).get("actions") or []}
    out = {}
    if "b24_time" in actions:
        out["time"] = engine.render(actions["b24_time"].get("template"), values)
    if "b24_comment" in actions:
        out["comment"] = str(params.get("comment") or "").strip() or engine.render(actions["b24_comment"].get("template"), values)
    return out


def do_time(db: Session, run: dict[str, Any], action: dict[str, Any], step: dict[str, Any]) -> str:
    from app.plugins.builtin.agents import logic
    from app.plugins.builtin.agents.models import AgentEvent

    zone_name = "Europe/Kyiv"
    moments = db.scalars(select(AgentEvent.at).where(AgentEvent.session_id == run["session_id"]).order_by(AgentEvent.seq)).all()
    drafts = logic.time_drafts(moments, zone_name)
    done = recorded_minutes(db, run["session_id"], run["id"])
    text = engine.render(action.get("template"), closing(db, run["session_id"], run["task_id"], run.get("task_title") or "", run["params"]))
    client = b24(db)
    written: dict[str, int] = {}
    parts = []
    for day in drafts:
        minutes = day["minutes"] - done.get(day["date"], 0)
        if minutes <= 0:
            continue
        hour, minute = (int(value) for value in day["to"].split(":"))
        at = datetime.fromisoformat(day["date"]).replace(hour=hour, minute=minute, tzinfo=ZoneInfo(zone_name))
        b24_call(client, "task.elapseditem.add", {"TASKID": run["task_id"], "ARFIELDS": {
            "SECONDS": minutes * 60, "COMMENT_TEXT": text, "CREATED_DATE": at.isoformat()}})
        written[day["date"]] = minutes
        parts.append(f"{day['date']} {minutes // 60}:{minutes % 60:02d}")
        step["data"] = {"recorded": dict(written)}  # kept after each entry: a later failure does not write it twice
    if not parts:
        return "нового часу немає (уже записано або сесія без активності)"
    return "записано: " + ", ".join(parts)


def do_comment(db: Session, run: dict[str, Any], action: dict[str, Any]) -> str:
    text = str(run["params"].get("comment") or "").strip() or engine.render(
        action.get("template"), closing(db, run["session_id"], run["task_id"], run.get("task_title") or "", run["params"]))
    if not text:
        raise HookError("немає тексту звіту: порожній шаблон дії і не задано comment")
    client = b24(db)
    task = b24_task(client, run["task_id"], ["CHAT_ID"])
    chat = int(pick(task, "chatId", "CHAT_ID") or 0)
    if chat:
        message = b24_call(client, "im.message.add", {"DIALOG_ID": f"chat{chat}", "MESSAGE": text})
        return f"повідомлення {message} у чаті задачі"
    comment = b24_call(client, "task.commentitem.add", {"TASKID": run["task_id"], "FIELDS": {"POST_MESSAGE": text}})
    return f"коментар {comment}"


# 0.8.0 (вимога користувача 30.11): «Архівування» waits for «Затвердити» of the creator - the status of the task in
# Bitrix24, read at most once in APPROVAL_SECONDS per task (the panel «Стадії» asks every 15 s)
# 0.10.0 (вимога користувача 01.12): the panel no longer reads Bitrix24 by itself every 30 s - the status of a closed task is
# read by the background check once in CONTROL_POLL_S, or at once by the button «Оновити дані задачі» (``fresh``)
APPROVAL_SECONDS = 300.0
CONTROL_POLL_S = 300.0
APPROVAL: dict[int, tuple[float, int | None, str]] = {}


def task_status(db: Session, task_id: int, fresh: bool = False) -> tuple[int | None, str]:
    """The status of the task in Bitrix24 (5 - «Завершена», approved) or ``None`` and why it was not read."""
    hit = APPROVAL.get(task_id)
    if hit and not fresh and time.monotonic() - hit[0] < APPROVAL_SECONDS:
        return hit[1], hit[2]
    status: int | None
    try:
        # 0.10.0: ``realStatus`` first - ``status`` of Bitrix24 may be negative (overdue, not viewed)
        task = b24_task(b24(db), task_id, ["STATUS", "REAL_STATUS"])
        status, problem = int(pick(task, "realStatus", "REAL_STATUS", "status", "STATUS") or 0), ""
    except HookError as error:
        status, problem = None, str(error)
    except Exception as error:  # noqa: BLE001 - Bitrix24 unreachable: the stage stays locked, the panel still works
        status, problem = None, f"Bitrix24 недоступний: {error}"[:300]
    APPROVAL[task_id] = (time.monotonic(), status, problem)
    return status, problem


def current_close(mark: dict[str, Any], last: dict[str, Any] | None) -> dict[str, Any] | None:
    """0.10.0: the closing still in force - a closing before the creator returned the task (``reopened_at``) does not count."""
    since = mark.get("reopened_at")
    if not last or not since:
        return last
    try:
        return last if datetime.fromisoformat(str(last.get("created_at"))) >= datetime.fromisoformat(str(since)) else None
    except (TypeError, ValueError):
        return last


def returned(status: int | None) -> bool:
    """0.10.0: the creator returned the closed task (in Bitrix24 «Повернути на доопрацювання»): neither on control nor approved."""
    return status is not None and status not in (engine.TASK_CONTROL, engine.TASK_APPROVED)


def reopen(ctx: Any, db: Session, session: dict[str, Any], status: int, by: str) -> None:
    """0.10.0 (вимога користувача 01.12): the task came back from the creator - «Розробка» is in work again (the closing, the
    check and the update are to be done anew) and the task moves to the stage «Розробка» in Bitrix24."""
    now = _iso(_now())
    set_mark(db, session["id"], {"reopened_at": now, "reopened_status": status, "development_done_at": None,
                                 "development_done_by": "returned", "review_passed_at": None, "review_returned_at": now,
                                 "review_comment": "Постановник повернув задачу на доопрацювання в Bitrix24"})
    name = engine.TASK_STATUS_NAMES.get(status, status)
    note(db, session["id"], f"Постановник повернув задачу на доопрацювання (статус у Bitrix24 «{name}») - стадія «Розробка» "
                            "знову в роботі; причину див. у коментарях задачі")
    start = next((hook for hook in load_hooks(db) if hook.get("stage") == "development"
                  and engine.applies(hook, str(session.get("contour") or "dev"))), None)
    if start:
        try:
            start_run(ctx, db, start, session, {}, by)
        except HTTPException as error:  # the hook «Розробка» is running already
            note(db, session["id"], f"Хук «{start['title']}» не запущено: {error.detail}")


def sync_task(ctx: Any, db: Session, session_id: str, fresh: bool, by: str = "auto") -> dict[str, Any]:
    """0.10.0: the status of a closed task, not approved yet, from Bitrix24; a returned task goes back to «Розробка»."""
    from app.plugins.builtin.agents.backend import hook_session
    from app.plugins.builtin.agents.models import AgentSession

    row = db.get(AgentSession, session_id)
    if row is None:
        raise HTTPException(404, "Сесію агента не знайдено")
    session = hook_session(row)
    out: dict[str, Any] = {"session_id": session_id, "task_id": session.get("task_id"), "status": None, "status_title": "",
                           "problem": "", "returned": False, "checked": False}
    if not session.get("task_id"):
        return out
    if fresh:
        APPROVAL.pop(int(session["task_id"]), None)
    closed = current_close(get_mark(db, session_id),
                           next((item for item in run_rows(db, session_id, 50) if item.get("stage") == "close"), None))
    if row.archived or not closed or closed.get("status") != "success":
        return out  # the task is not closed by the hook (or already archived) - nothing waits for the creator
    status, problem = task_status(db, int(session["task_id"]), fresh)
    out.update(status=status, status_title=engine.TASK_STATUS_NAMES.get(status, "") if status is not None else "",
               problem=problem, checked=True)
    if returned(status):
        reopen(ctx, db, session, int(status), by)
        out["returned"] = True
    return out


def control_tick(ctx: Any, db: Session) -> int:
    """0.10.0: one pass of the background check - the sessions whose task is closed but not approved; returns how many
    tasks came back."""
    from app.plugins.builtin.agents.models import AgentSession

    if not ctx.state(db).get("enabled") or not secret_store.exists(db, "plugin.devportal.webhook"):
        return 0
    ids = db.scalars(select(AgentSession.id).where(AgentSession.archived.is_(False), AgentSession.task_id.is_not(None),
                                                   AgentSession.parent_id.is_(None))).all()
    count = 0
    for session_id in ids:
        try:
            count += bool(sync_task(ctx, db, session_id, fresh=True)["returned"])
        except Exception:  # noqa: BLE001 - one task (or Bitrix24) failing does not stop the others
            db.rollback()
    return count


STATUS_NAMES = {2: "Чекає виконання", 3: "Виконується", 4: "Очікує на контроль", 5: "Завершена", 6: "Відкладена"}


def do_complete(db: Session, run: dict[str, Any], action: dict[str, Any]) -> str:
    client = b24(db)
    task = b24_task(client, run["task_id"], ["STATUS", "TASK_CONTROL"])
    parts = []
    if action.get("control", True) and str(pick(task, "taskControl", "TASK_CONTROL") or "N") != "Y":
        b24_call(client, "tasks.task.update", {"taskId": run["task_id"], "fields": {"TASK_CONTROL": "Y"}})
        parts.append("увімкнено «Проконтролювати після завершення»")
    b24_call(client, "tasks.task.complete", {"taskId": run["task_id"]})
    after = b24_task(client, run["task_id"], ["STATUS", "TASK_CONTROL"])
    status = int(pick(after, "status", "STATUS") or 0)
    parts.append(f"статус «{STATUS_NAMES.get(status, status)}»")
    if action.get("control", True) and status != 4:
        raise HookError("; ".join(parts) + " - очікувався «Очікує на контроль»")
    return "; ".join(parts)


# ---------------------------------------------------------------- host (bridge) and EDT


def do_host(db: Session, run: dict[str, Any], action: dict[str, Any], step: dict[str, Any]) -> str:
    """A job for the bridge on the host, the same way as a job of a local pipeline (``/lab/pipelines/agent/claim``)."""
    lines = engine.host_script(action, run["params"])
    limit = int(action.get("timeout_s") or 600)
    title = f"Хук «{run['title']}» #{run.get('task_id') or ''}: {action['title']}"
    pipe = LabPipelineRun(source="local", event="hook", title=title[:300], status="running", variables={}, project="aftertime-hooks",
                          ref=str(run.get("task_id") or ""))
    db.add(pipe)
    db.flush()
    job = LabPipelineJob(run_id=pipe.id, name=action["type"], stage="hook", stage_index=0, position=0, status="pending", mode="script",
                         when="on_success", reason=f"хук {run['hook']}", script=lines, variables={}, timeout_s=limit + 30)
    db.add(job)
    db.commit()
    step["job_id"] = job.id
    started = time.monotonic()
    while True:
        time.sleep(2)
        db.expire_all()
        job = db.get(LabPipelineJob, step["job_id"])
        if job.status in ("success", "failed", "canceled", "skipped"):
            break
        if job.status == "pending" and time.monotonic() - started > HOST_CLAIM_S:
            job.status, job.finished_at = "canceled", _now()
            pipe = db.get(LabPipelineRun, job.run_id)
            pipe.status, pipe.finished_at = "canceled", _now()
            db.commit()
            raise HookError("міст на хості не забрав завдання за 90 с - чи запущений e2e-bridge (пайплайни)?")
        if time.monotonic() - started > limit + 120:
            raise HookError(f"завдання на хості не завершилось за {limit} с")
    log = (job.log or "").strip()
    tail = "\n".join(line for line in log.splitlines()[-12:] if not line.startswith("$ "))
    step["log"] = log[-4000:]
    if job.status != "success":
        raise HookError(f"код {job.exit_code}: {tail[-600:]}")
    if action["type"] == "version_check":
        version = engine.found_version(log)
        run["result"] = {**(run.get("result") or {}), "version": version}
        expected = run["params"].get("version")
        if not expected:
            return f"ConfigVersion {version}"
        return f"ConfigVersion {version} " + ("= очікуваній " if version == expected else ">= очікуваної ") + str(expected)
    return tail[-600:] or "виконано"


def edt_client(ctx: Any, db: Session, project: str, timeout: float):
    from app.plugins.builtin.mockups.edt import EdtClient

    url = str(ctx.settings(db).get("edt_mcp_url") or "http://host.docker.internal:8765/mcp")
    return EdtClient(url, project, timeout=timeout, client_name="aftertime-hooks")


def edt_data(client: Any, tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """The data of an EDT-MCP answer: ``structuredContent`` (the text is only a summary), else the text as JSON."""
    import json

    text = client.call(tool, args)
    data = getattr(client, "structured", None)
    if isinstance(data, dict):
        return {**data, "_text": text}
    try:
        parsed = json.loads(text) if str(text or "").lstrip().startswith("{") else None
    except ValueError:
        parsed = None
    return {**parsed, "_text": text} if isinstance(parsed, dict) else {"_text": text}


def application(client: Any, project: str, wanted: str = "") -> dict[str, Any]:
    """The infobase of the project (``get_applications``): the one named in the action, else the default one, else the
    only one. 0.1.1: EDT-MCP called from outside the agent needs ``applicationId`` for ``update_database``."""
    data = edt_data(client, "get_applications", {"projectName": project})
    apps = data.get("applications") or []
    want = wanted or data.get("defaultApplicationId") or ""
    found = next((item for item in apps if want and want in (item.get("id"), item.get("name"))), None)
    if found is None and len(apps) == 1 and not wanted:
        found = apps[0]
    if found is None:
        names = ", ".join(f"{item.get('name')} ({item.get('id')})" for item in apps) or "немає"
        raise HookError(f"у проєкті {project} не визначено базу для оновлення{f' «{wanted}»' if wanted else ''}; бази: {names}")
    return found


def update_state(client: Any, project: str, app_id: str = "") -> str:
    return str(application(client, project, app_id).get("updateState") or "")


def lock_holder(db: Session, project: str, session_id: str | list[str]) -> str | None:
    """An agent session that holds the resource of the project now (an EDT call that touches everybody); the sessions
    the update is for (0.9.0: all the tasks it covers) do not count."""
    from app.plugins.builtin.agents.models import AgentSession, AgentTurn

    own = [session_id] if isinstance(session_id, str) else list(session_id)
    turn = db.scalars(select(AgentTurn).where(AgentTurn.status == "running", AgentTurn.lock == f"edt:{project}",
                                              AgentTurn.session_id.notin_(own))).first()
    if turn is None:
        return None
    other = db.get(AgentSession, turn.session_id)
    return other.title if other else turn.session_id


def do_edt_update(ctx: Any, db: Session, run: dict[str, Any], action: dict[str, Any]) -> str:
    from app.plugins.builtin.mockups.edt import EdtError

    project = str(action.get("project") or "CORE_DEV")
    holder = lock_holder(db, project, run.get("sessions") or [run["session_id"]])
    if holder:
        raise HookError(f"ресурс edt:{project} зайнятий сесією «{holder}» - повторіть пізніше")
    try:
        app = application(edt_client(ctx, db, project, timeout=60), project, str(action.get("application") or ""))
    except (EdtError, ValueError) as error:
        raise HookError(str(error)) from None
    args: dict[str, Any] = {"projectName": project, "applicationId": app["id"], "confirm": True}
    if action.get("full_update"):
        args["fullUpdate"] = True
    if action.get("external_changes"):
        args["externalInfobaseChanges"] = str(action["external_changes"])
    client = edt_client(ctx, db, project, timeout=300)
    answer, result = "", {}
    try:
        result = edt_data(client, "update_database", args)
        answer = str(result.pop("_text", ""))
    except EdtError as error:
        text = str(error)
        if "timed out" not in text.lower() and "timeout" not in text.lower():
            raise HookError(text) from None
        answer = "EDT-MCP не відповів за 5 хв - чекаю завершення за станом застосунку"
    deadline = time.monotonic() + float(action.get("wait_min") or 40) * 60
    state = ""
    # 0.9.0: EDT answered - its own result decides. The state of the application is polled only when the call timed out:
    # other sessions change the same EDT project meanwhile, and «INCREMENTAL_UPDATE_REQUIRED» after a done update kept the
    # run waiting 40 min with Apache stopped (30.11, #26126)
    if result.get("success") is not None or result.get("stateAfter"):
        state = str(result.get("stateAfter") or ("UPDATED" if result.get("success") else "?"))
        deadline = 0
    while time.monotonic() < deadline:
        try:
            state = update_state(edt_client(ctx, db, project, timeout=60), project, app["id"])
        except (EdtError, ValueError, HookError):
            state = "?"
        if state and state != "?" and "REQUIRED" not in state and "UPDATING" not in state and "PROGRESS" not in state:
            break
        time.sleep(10)
    else:
        if deadline:
            raise HookError(f"база не оновилась за {action.get('wait_min') or 40} хв (стан {state}); {answer[:300]}")
    if result.get("success") is False or (result.get("stateAfter") and result["stateAfter"] != "UPDATED"):
        raise HookError(f"{result.get('error') or result.get('message') or answer[:500]} (стан {state})")
    kind = result.get("updateType") or ("FULL" if action.get("full_update") else "INCREMENTAL")
    return f"база {app.get('name') or app['id']}: {kind}, стан {result.get('stateBefore') or '?'} -> {state}"         + (f"; {result['message'][:200]}" if result.get("message") else "" if result else f"; {answer[:300]}")


# ---------------------------------------------------------------- a run


def sessions_of(run: dict[str, Any]) -> list[str]:
    """0.9.0: the sessions (tasks) a run is for: the one that started it and the ones that joined it."""
    return list(dict.fromkeys([run["session_id"], *(run.get("sessions") or [])]))


def refresh_joins(db: Session, run: dict[str, Any]) -> None:
    """The tasks that joined the run while it waited (a request thread wrote them into the row)."""
    db.expire_all()
    row = db.get(CenterSnapshot, RUN_PREFIX + run["id"])
    stored = dict(row.data or {}) if row else {}
    for key in ("covers", "sessions"):
        if key in stored:
            run[key] = copy.deepcopy(stored[key])
    if stored.get("params"):
        run["params"] = {**(run.get("params") or {}), **copy.deepcopy(stored["params"])}


def other_running(db: Session, run: dict[str, Any]) -> dict[str, Any] | None:
    """Another run of the same hook that is updating the stand now (a queued run waits for it)."""
    return next((item for item in run_rows(db, None, 100) if item["id"] != run["id"] and item.get("hook") == run["hook"]
                 and item.get("status") == "running"), None)


def wait_turn(ctx: Any, db: Session, run: dict[str, Any]) -> None:
    """0.9.0: a queued update starts when the update of the other task is over. If that update already brought the
    infobase up to date (EDT has no changes since), Apache is not stopped and the infobase is not updated again: only
    the version is checked."""
    waited = None
    while True:
        busy = other_running(db, run)
        if busy is None:
            break
        waited = busy
        db.rollback()
        time.sleep(QUEUE_POLL_S)
    with _join:
        refresh_joins(db, run)
        run.update(status="running", started_at=_iso(_now()))
        write_run(db, run)
    for session_id in sessions_of(run):
        note(db, session_id, f"Хук «{run['title']}»: черга дійшла - починаю" + (f" (після запуску {waited['id']})" if waited else ""))
    edt = next((action for action in run["actions"] if action["type"] == "edt_update"), None)
    if waited is None or edt is None:
        return
    project = str(edt.get("project") or "CORE_DEV")
    try:
        state = update_state(edt_client(ctx, db, project, timeout=60), project, str(edt.get("application") or ""))
    except Exception:  # noqa: BLE001 - EDT does not answer: the whole update is done
        return
    if state != "UPDATED":
        return
    with _join:
        refresh_joins(db, run)
        for index, action in enumerate(run["actions"]):
            if action["type"] in ("apache_stop", "edt_update", "apache_start"):
                run["steps"][index].update(status="skipped", detail=f"база вже актуальна (оновлено запуском {waited['id']}, стан {state})")
        write_run(db, run)


def adopt(db: Session, run: dict[str, Any]) -> list[dict[str, Any]]:
    """0.9.0: tasks whose latest update failed (e.g. the stand was busy) and whose version the infobase has now are
    covered by this update too: their stage «Оновлення» is done and «Перевірка» opens."""
    actual = (run.get("result") or {}).get("version")
    if not engine.version_key(actual):
        return []
    taken = set(sessions_of(run))
    found: list[dict[str, Any]] = []
    for item in run_rows(db, None, 200):  # the newest first: only the latest update of each task decides
        if item.get("hook") != run["hook"] or item["id"] == run["id"]:
            continue
        for session_id in sessions_of(item):
            if session_id in taken:
                continue
            taken.add(session_id)
            cover = next((one for one in item.get("covers") or [] if one.get("session_id") == session_id), {})
            version = cover.get("version") or (item.get("params") or {}).get("version")
            if item.get("status") != "failed" or not engine.version_key(version) or not engine.covered(version, actual):
                continue
            from app.plugins.builtin.agents.models import AgentSession

            session = db.get(AgentSession, session_id)
            if session is None or session.archived or not session.task_id:
                continue
            found.append({"session_id": session_id, "task_id": session.task_id, "task_title": session.title or "",
                          "version": version, "by": "covered", "at": _iso(_now()), "after": item["id"]})
    if found:
        with _join:
            refresh_joins(db, run)
            run["covers"] = [*(run.get("covers") or []), *found]
            run["sessions"] = list(dict.fromkeys([*(run.get("sessions") or []), *(cover["session_id"] for cover in found)]))
            write_run(db, run)
    return found


def save(db: Session, run: dict[str, Any]) -> None:
    """0.9.0: every write of a running update keeps the tasks that joined it meanwhile (a request thread adds them)."""
    with _join:
        refresh_joins(db, run)
        write_run(db, run)


def execute(ctx: Any, run_id: str) -> None:
    with SessionLocal() as db:
        row = db.get(CenterSnapshot, RUN_PREFIX + run_id)
        run = copy.deepcopy(dict(row.data))
        failed = False
        if run.get("status") == "queued":
            wait_turn(ctx, db, run)
        for index, action in enumerate(run["actions"]):
            step = run["steps"][index]
            if step.get("status") == "skipped":
                continue
            if failed and not action.get("always"):
                step.update(status="skipped", detail="пропущено: попередня дія не вдалася")
                save(db, run)
                continue
            step.update(status="running", started_at=_iso(_now()))
            save(db, run)  # 0.9.0: once the update starts, no other task joins this run
            try:
                kind = action["type"]
                if kind == "b24_stage":
                    detail = do_stage(db, run, action)
                elif kind == "b24_time":
                    detail = do_time(db, run, action, step)
                elif kind == "b24_comment":
                    detail = do_comment(db, run, action)
                elif kind == "b24_complete":
                    detail = do_complete(db, run, action)
                elif kind == "edt_update":
                    detail = do_edt_update(ctx, db, run, action)
                elif kind in engine.HOST_ACTIONS:
                    detail = do_host(db, run, action, step)
                else:
                    raise HookError(f"невідома дія {kind}")
                step.update(status="success", detail=detail)
            except HookError as error:
                db.rollback()
                step.update(status="failed", detail=str(error))
                failed = True
            except Exception as error:  # noqa: BLE001 - a broken action must not leave the run hanging
                db.rollback()
                step.update(status="failed", detail=f"{type(error).__name__}: {error}")
                failed = True
            step["finished_at"] = _iso(_now())
            save(db, run)
        run.update(status="failed" if failed else "success", finished_at=_iso(_now()))
        if failed:
            run["error"] = next((f"{step['title']}: {step.get('detail')}" for step in run["steps"] if step["status"] == "failed"), "")
        save(db, run)
        adopted = adopt(db, run) if not failed and run.get("stage") == "update" else []
        summary = "; ".join(f"{step['title']} - {step.get('detail') or step['status']}" for step in run["steps"])
        tasks = [cover for cover in run.get("covers") or [] if cover.get("task_id")]
        together = (" Одне оновлення для задач: " + ", ".join(
            f"#{cover['task_id']}" + (f" ({cover['version']})" if cover.get("version") else "") for cover in tasks) + ".") if len(tasks) > 1 else ""
        for session_id in sessions_of(run):
            later = next((cover for cover in adopted if cover["session_id"] == session_id), None)
            head = (f"Базу оновлено запуском {run['id']} задачі #{run.get('task_id')}: версія {(run.get('result') or {}).get('version')} "
                    f"містить і цю задачу (версія {later['version']})" if later
                    else f"Хук «{run['title']}» {'не вдався' if failed else 'виконано'}")
            note(db, session_id, f"{head}: {summary}.{together}"[:3000])
    with _guard:
        _active.discard(run_id)
    if not failed and run.get("stage") == "update":
        for session_id in sessions_of(run):  # 0.9.0: every task the update covered goes to «Перевірка»
            with SessionLocal() as db:
                open_stage(ctx, db, session_id, "review")


def agent_session(db: Session, session_id: str) -> dict[str, Any] | None:
    from app.plugins.builtin.agents.backend import hook_session
    from app.plugins.builtin.agents.models import AgentSession

    row = db.get(AgentSession, session_id)
    return hook_session(row) if row is not None else None


def open_stage(ctx: Any, db: Session, session_id: str, stage: str) -> None:
    """0.7.0: the stage opened (``review`` - the infobase is updated, the task is handed over for the check): Aftertime runs
    the hooks of the event ``stage_opened`` of that stage in the contour of the session (best effort - the update is done)."""
    try:
        session = agent_session(db, session_id)
        if session is None or not session.get("task_id"):
            return
        for hook in load_hooks(db):
            if hook["event"] == "stage_opened" and hook.get("stage") == stage and engine.applies(hook, str(session.get("contour") or "dev")):
                start_run(ctx, db, hook, session, {}, "auto")
    except Exception as error:  # noqa: BLE001
        db.rollback()
        note(db, session_id, f"Хуки стадії «{dict(engine.STAGES).get(stage, stage)}» не запущено: {type(error).__name__}: {error}"[:1000])


def cover_of(session: dict[str, Any], params: dict[str, Any], by: str) -> dict[str, Any]:
    """0.9.0: a task an update is for (``covers`` of the run): its session, task and the version it expects."""
    return {"session_id": session["id"], "task_id": session.get("task_id"), "task_title": session.get("title") or "",
            "version": params.get("version"), "by": by, "at": _iso(_now())}


def join_run(db: Session, item: dict[str, Any], session: dict[str, Any], params: dict[str, Any], by: str) -> dict[str, Any]:
    """0.9.0: the request of a task joins a run of the update that has not started updating yet: one update of the
    infobase for all of them; the version checked is the newest of the expected ones."""
    row = db.get(CenterSnapshot, RUN_PREFIX + item["id"])
    data = copy.deepcopy(dict(row.data or {}))
    covers = data.get("covers") or [cover_of({"id": data["session_id"], "task_id": data.get("task_id"), "title": data.get("task_title")},
                                             data.get("params") or {}, data.get("by") or "")]
    mine = next((cover for cover in covers if cover["session_id"] == session["id"]), None)
    if mine is None:
        covers.append(cover_of(session, params, by))
    elif params.get("version"):
        mine["version"] = params["version"]
    data["covers"] = covers
    data["sessions"] = list(dict.fromkeys([data["session_id"], *(cover["session_id"] for cover in covers)]))
    expected = engine.newest([cover.get("version") for cover in covers])
    if expected:
        data["params"] = {**(data.get("params") or {}), "version": expected}
    row.data = data
    flag_modified(row, "data")
    db.commit()
    tasks = ", ".join(f"#{cover['task_id']}" for cover in covers if cover.get("task_id"))
    note(db, session["id"], f"Хук «{data['title']}»: запит приєднано до запуску {data['id']} (задача #{data.get('task_id')}, "
                            f"{'у черзі' if data.get('status') == 'queued' else 'ще не оновлює базу'}) - одне оновлення бази для задач {tasks}"
                            + (f", очікувана версія щонайменше {expected}" if expected else ""))
    if mine is None and data["session_id"] != session["id"]:
        note(db, data["session_id"], f"Хук «{data['title']}»: до оновлення приєдналась задача #{session.get('task_id')}"
                                     + (f" (версія {params['version']})" if params.get("version") else ""))
    return {**data, "joined": True}


def start_run(ctx: Any, db: Session, hook: dict[str, Any], session: dict[str, Any], params: dict[str, Any], by: str) -> dict[str, Any]:
    kinds = {action["type"] for action in hook["actions"]}
    shared = bool(kinds & ({"edt_update"} | set(engine.HOST_ACTIONS)))  # one at a time on the whole stand
    update = "edt_update" in kinds
    with _join:
        queued = None
        for item in run_rows(db, None if shared else session["id"], 100):
            if item.get("hook") != hook["id"] or item.get("status") not in engine.ACTIVE:
                continue
            # 0.9.0 (вимога користувача 30.11): the update of the infobase covers several tasks - a request joins the
            # run that has not started updating yet, otherwise it waits in the queue (it was 409 «уже виконується»)
            if update and engine.joinable(item, hook["id"]):
                if hook.get("stage") == "update" and not get_mark(db, session["id"]).get("development_done_at"):
                    set_mark(db, session["id"], {"development_done_at": _iso(_now()), "development_done_by": by})
                return join_run(db, item, session, params, by)
            if update:
                queued = item
                continue
            raise HTTPException(409, f"Хук «{hook['title']}» уже виконується (запуск {item['id']}, задача #{item.get('task_id')})")
        if hook.get("stage") == "update" and not get_mark(db, session["id"]).get("development_done_at"):
            set_mark(db, session["id"], {"development_done_at": _iso(_now()), "development_done_by": by})  # asking to update = done
        run_id = secrets.token_hex(8)
        actions = [engine.action_view(action) for action in hook["actions"]]
        run = {"id": run_id, "hook": hook["id"], "title": hook["title"], "stage": hook.get("stage") or "", "session_id": session["id"],
               "task_id": session.get("task_id"), "task_title": session.get("title") or "", "by": by, "params": params,
               "status": "queued" if queued else "running", "created_at": _iso(_now()),
               "finished_at": None, "error": None, "result": {}, "actions": actions,
               "steps": [{"type": action["type"], "title": action["title"], "status": "pending", "detail": None} for action in actions]}
        if update:
            run["covers"], run["sessions"] = [cover_of(session, params, by)], [session["id"]]
        with _guard:
            _active.add(run_id)  # before the row exists: a reader must not take it for a run cut by a restart
        write_run(db, run)
    who = {"agent": "запит агента", "person": "людина", "auto": "автоматично"}.get(by, by)
    note(db, session["id"], f"Хук «{hook['title']}» запущено ({who}): " + ", ".join(action["title"] for action in actions)
         + (f". У черзі: базу зараз оновлює запуск {queued['id']} (задача #{queued.get('task_id')}); інші задачі, що попросять "
            "оновлення до старту, приєднаються до цього запуску" if queued else ""))
    threading.Thread(target=execute, args=(ctx, run_id), daemon=True, name=f"hook-{run_id}").start()
    return run


# ---------------------------------------------------------------- the router


def router(ctx: Any) -> APIRouter:
    api = APIRouter()

    def api_base(db: Session) -> str:
        return str(ctx.settings(db).get("api_base") or "http://127.0.0.1:8000/api/v1")

    def session_of(db: Session, session_id: str) -> dict[str, Any]:
        from app.plugins.builtin.agents.backend import hook_session
        from app.plugins.builtin.agents.models import AgentSession

        row = db.get(AgentSession, session_id)
        if row is None:
            raise HTTPException(404, "Сесію агента не знайдено")
        return hook_session(row)

    # ---------------------------------------------------------- extension points

    def prompt(db: Session, session: dict[str, Any], profile: dict[str, Any]) -> str | None:
        if not session.get("task_id"):
            return None
        active = [hook for hook in load_hooks(db) if engine.applies(hook, str(session.get("contour") or "dev"))]
        return engine.prompt(str(session["id"]), api_base(db), active)

    def created(db: Session, session: dict[str, Any]) -> None:
        if not session.get("task_id") or session.get("parent_id"):
            return
        for hook in load_hooks(db):
            if hook["event"] == "session_created" and engine.applies(hook, str(session.get("contour") or "dev")):
                start_run(ctx, db, hook, session, {}, "auto")

    def decide(db: Session, session: dict[str, Any], tool: str, tool_input: Any) -> dict[str, Any] | None:
        active = [hook for hook in load_hooks(db) if engine.applies(hook, str(session.get("contour") or "dev"))]
        if engine.touches_update(tool):
            hook = next((item for item in active if item["event"] == "request"
                         and any(action["type"] == "edt_update" for action in item["actions"])), None)
            if hook:
                url = engine.run_path(api_base(db), str(session["id"]), hook["id"])
                return {"decision": "deny", "reason": f"оновлення бази виконує Aftertime (хук «{hook['title']}»), не EDT-MCP: "
                        f"curl -s -X POST \"{url}\"{engine.AUTH} -H \"Content-Type: application/json\" -d '{{\"version\": \"<x.y.z.w>\"}}', "
                        "потім чекай результат за id запуску"}
            return None
        asked = engine.requested_hook(tool, tool_input)
        if asked is None:
            return None
        session_id, hook_id = asked
        if session_id != str(session["id"]):
            return {"decision": "deny", "reason": "запит хука іншої сесії: використовуй id своєї сесії"}
        hook = next((item for item in active if item["id"] == hook_id and item["event"] == "request"), None)
        if hook is None:
            return {"decision": "deny", "reason": f"хука «{hook_id}» немає, він вимкнений або не діє в цьому контурі"}
        what = "; ".join(engine.action_view(action)["title"] for action in hook["actions"])
        if hook.get("confirm"):
            # 1.45.0: a person may answer once with a rule for all the sessions (agents decides it with the stored rules)
            return {"decision": "ask", "reason": f"хук «{hook['title']}» (виконує Aftertime): {what}", "hook": hook["id"],
                    "suggest": [engine.rule_draft(hook)]}
        return {"decision": "allow", "reason": f"хук «{hook['title']}» без схвалення: {what}"}

    points.register(ctx.id, "agent_prompt", prompt)
    points.register(ctx.id, "agent_session_created", created)
    points.register(ctx.id, "agent_policy", decide)

    # ---------------------------------------------------------- hooks

    @api.get("/hooks")
    def list_hooks(db: Session = Depends(get_db)) -> dict[str, Any]:
        row = db.get(CenterSnapshot, CONFIG_KEY)
        return {"hooks": load_hooks(db), "custom": bool(row and (row.data or {}).get("hooks")),
                "actions": engine.ACTIONS, "events": engine.EVENTS, "stages": dict(engine.STAGES),
                "template_fields": engine.TEMPLATE_FIELDS}

    @api.put("/hooks/{hook_id}")
    def save_hook(hook_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        hook, errors = engine.normalize({**body, "id": hook_id})
        if errors:
            raise HTTPException(422, "; ".join(errors))
        items = load_hooks(db)
        position = next((index for index, item in enumerate(items) if item["id"] == hook_id), len(items))
        items = [item for item in items if item["id"] != hook_id]
        items.insert(position, hook)
        save_hooks(db, items)
        db.commit()
        return hook

    @api.delete("/hooks/{hook_id}")
    def delete_hook(hook_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        items = load_hooks(db)
        if not any(item["id"] == hook_id for item in items):
            raise HTTPException(404, "Хука немає")
        save_hooks(db, [item for item in items if item["id"] != hook_id] or engine.defaults())
        db.commit()
        return {"deleted": hook_id}

    @api.post("/hooks/reset")
    def reset_hooks(db: Session = Depends(get_db)) -> dict[str, Any]:
        save_hooks(db, engine.defaults())
        db.commit()
        return {"hooks": load_hooks(db)}

    # ---------------------------------------------------------- stages of a session

    @api.get("/sessions/{session_id}/stages")
    def stages(session_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        session = session_of(db, session_id)
        runs = run_rows(db, session_id, 50)
        active = [hook for hook in load_hooks(db) if engine.applies(hook, str(session.get("contour") or "dev"))]
        mark = get_mark(db, session_id)
        # 0.3.0: «Розробка» starts by itself - also for a session created before the hooks (or while they were off)
        start = next((hook for hook in active if hook["event"] == "session_created"), None)
        if (start and session.get("task_id") and not session.get("parent_id") and not mark.get("auto_started")
                and not any(item.get("hook") == start["id"] for item in runs)):
            set_mark(db, session_id, {"auto_started": _iso(_now())})
            start_run(ctx, db, start, session, {}, "auto")
            runs = run_rows(db, session_id, 50)
        done = developed(mark, runs)
        from app.plugins.builtin.agents.models import AgentEvent

        lasts = {stage_id: next((item for item in runs if item.get("stage") == stage_id), None) for stage_id, _ in engine.STAGES}
        lasts["close"] = current_close(mark, lasts["close"])  # 0.10.0: a closing before the task was returned does not count
        # 1.35.0: the stages go in order - EDT changes after the last successful update open the update again
        updated = lasts.get("update") if (lasts.get("update") or {}).get("status") == "success" else None
        changed = False
        if updated and updated.get("finished_at"):
            names = db.scalars(select(AgentEvent.data["name"].astext).where(
                AgentEvent.session_id == session_id, AgentEvent.kind == "tool_use",
                AgentEvent.at > datetime.fromisoformat(updated["finished_at"]))).all()
            changed = engine.edt_changed(list(names))
        has_update = any(item.get("stage") == "update" and item["event"] == "request" for item in active)
        from app.plugins.builtin.agents.models import AgentSession

        row = db.get(AgentSession, session_id)
        archived = bool(row and row.archived)
        status, problem = engine.TASK_APPROVED, ""
        if not archived and (lasts.get("close") or {}).get("status") == "success" and session.get("task_id"):
            status, problem = task_status(db, int(session["task_id"]))  # 0.8.0: «В архів» - after «Затвердити»
            if returned(status):  # 0.10.0: the creator returned the task - «Розробка» again
                reopen(ctx, db, session, int(status), "auto")
                return stages(session_id, db)
        access = engine.stage_access(lasts, changed, has_update, done, reviewed(mark, updated), archived, status, problem)
        out = []
        for stage_id, title in engine.STAGES:
            hook = next((item for item in active if item.get("stage") == stage_id), None)
            last = lasts[stage_id]
            out.append({"id": stage_id, "title": title, "last": last, **access[stage_id],
                        "hook": {key: hook[key] for key in ("id", "title", "event", "confirm", "description")}
                        | {"actions": [engine.action_view(action)["title"] for action in hook["actions"]]} if hook else None})
        pending: list[dict[str, Any]] = []
        if session.get("task_id"):
            from app.plugins.builtin.agents import logic

            moments = db.scalars(select(AgentEvent.at).where(AgentEvent.session_id == session_id).order_by(AgentEvent.seq)).all()
            done = recorded_minutes(db, session_id, "")
            for day in logic.time_drafts(moments, "Europe/Kyiv"):
                left = day["minutes"] - done.get(day["date"], 0)
                if left > 0:
                    pending.append({"date": day["date"], "minutes": left})
        return {"session_id": session_id, "task_id": session.get("task_id"), "contour": session.get("contour"),
                "stages": out, "runs": runs, "time_pending": pending, "changed_since_update": changed,
                "development_done_at": mark.get("development_done_at"),
                "review_passed_at": mark.get("review_passed_at"), "review_returned_at": mark.get("review_returned_at"),
                "review_comment": mark.get("review_comment"), "archived_at": mark.get("archived_at"),
                "reopened_at": mark.get("reopened_at"),
                # 0.3.0: what the standard closing writes when nothing is typed (the templates of the hook «Закриття»)
                "close_preview": closing_texts(db, next((item for item in active if item.get("stage") == "close"), None),
                                               session_id, session.get("task_id"), session.get("title") or "", {})}

    @api.post("/sessions/{session_id}/development")
    def development(session_id: str, body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.3.0: a person ends the stage «Розробка» (``{"done": true}``, the button «Завершено») or returns to it."""
        session = session_of(db, session_id)
        done = bool((body or {}).get("done", True))
        values: dict[str, Any] = {"development_done_at": _iso(_now()) if done else None, "development_done_by": "person"}
        if not done:
            values["review_passed_at"] = None  # 0.4.0: the check passed before goes with the development it checked
        set_mark(db, session_id, values)
        note(db, session_id, "Стадію «Розробка» завершено (людина) - далі «Оновлення»" if done else "Стадію «Розробка» відновлено (людина)")
        return {"session_id": session["id"], "development_done": done}

    @api.post("/sessions/{session_id}/review")
    def review(session_id: str, body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.4.0: a person ends the stage «Перевірка»: ``{"passed": true}`` (the button «Пройдено») opens «Закриття»;
        ``{"passed": false, "comment": "…"}`` («Повернути у розробку») - «Розробка» is in work again, the comment (what is
        wrong) goes to the conversation of the agent session."""
        session = session_of(db, session_id)
        passed = bool((body or {}).get("passed", True))
        comment = str((body or {}).get("comment") or "").strip()[:2000]
        now = _iso(_now())
        if passed:
            set_mark(db, session_id, {"review_passed_at": now, "review_comment": comment or None})
            note(db, session_id, "Стадію «Перевірка» пройдено (людина) - далі «Закриття»" + (f": {comment}" if comment else ""))
        else:
            set_mark(db, session_id, {"review_passed_at": None, "review_returned_at": now, "review_comment": comment or None,
                                      "development_done_at": None, "development_done_by": "review"})
            note(db, session_id, "Перевірку не пройдено - задачу повернуто у розробку (людина)" + (f": {comment}" if comment else ""))
            # 0.7.0: the task was handed over for the check («Тестування» in Bitrix24) - it goes back to «Розробка»
            handed = next((item for item in run_rows(db, session_id, 50) if item.get("stage") == "review"), None)
            start = next((hook for hook in load_hooks(db) if hook.get("stage") == "development"
                          and engine.applies(hook, str(session.get("contour") or "dev"))), None)
            if handed and start:
                start_run(ctx, db, start, session, {}, "person")
        return {"session_id": session["id"], "review_passed": passed}

    @api.post("/sessions/{session_id}/archive")
    def archive(session_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.5.0 (вимога користувача 30.11): the stage «Архівування» - the only way a session goes to the archive; it opens
        once the task is closed (the hook «Закриття задачі» succeeded) and the agent does nothing."""
        from app.plugins.builtin.agents.models import AgentSession

        session = session_of(db, session_id)
        row = db.get(AgentSession, session_id)
        if row.archived:
            raise HTTPException(409, "Сесію вже заархівовано")
        closed = current_close(get_mark(db, session_id),
                               next((item for item in run_rows(db, session_id, 50) if item.get("stage") == "close"), None))
        if not closed or closed.get("status") != "success":
            raise HTTPException(409, "Архівування - лише після закриття задачі (стадія «Закриття»)")
        if row.status in ("queued", "running", "approval"):
            raise HTTPException(409, "Спершу зупиніть агента")
        # 0.8.0 (вимога користувача 30.11): only a task the creator approved in Bitrix24 (status 5 «Завершена»)
        status, problem = task_status(db, int(session.get("task_id") or 0), fresh=True)
        if status != engine.TASK_APPROVED:
            raise HTTPException(409, "Архівування - лише після затвердження задачі постановником у Bitrix24 («Затвердити»): "
                                + (f"статус не прочитано ({problem})" if status is None
                                   else f"зараз статус «{engine.TASK_STATUS_NAMES.get(status, status)}»"))
        if returned(status):  # 0.10.0
            reopen(ctx, db, session, int(status), "person")
            raise HTTPException(409, "Постановник повернув задачу на доопрацювання - стадія «Розробка» знову в роботі")
        row.archived = True
        db.commit()
        set_mark(db, session_id, {"archived_at": _iso(_now())})
        note(db, session_id, "Стадія «Архівування»: сесію заархівовано (людина)")
        return {"session_id": session["id"], "archived": True}

    @api.post("/sessions/{session_id}/sync")
    def sync(session_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """0.10.0 (вимога користувача 01.12): the button «Оновити дані задачі» - the status of the task is read from Bitrix24
        now; a task the creator returned goes back to «Розробка»."""
        return sync_task(ctx, db, session_id, fresh=True, by="person")

    def control_loop() -> None:
        while True:
            time.sleep(CONTROL_POLL_S)
            try:
                with SessionLocal() as db:
                    control_tick(ctx, db)
            except Exception:  # noqa: BLE001 - the database or Bitrix24 is down: the next pass tries again
                pass

    api.add_event_handler("startup", lambda: threading.Thread(target=control_loop, daemon=True, name="hooks-control").start())

    @api.post("/sessions/{session_id}/run/{hook_id}")
    def run_hook(session_id: str, hook_id: str, body: dict[str, Any] | None = None, by: str = "agent",
                 db: Session = Depends(get_db)) -> dict[str, Any]:
        """Run a hook of the stage: the agent (its request was decided by the permission engine) or a person (``by=person``)."""
        session = session_of(db, session_id)
        if not session.get("task_id"):
            raise HTTPException(409, "Сесія без задачі: хуків стадій немає")
        hook = find_hook(db, hook_id)
        # the agent asks only for «request» hooks; a person may also repeat an automatic one (e.g. «Розробка»)
        if hook is None or (hook["event"] != "request" and by != "person") or not engine.applies(hook, str(session.get("contour") or "dev")):
            raise HTTPException(404, f"Хука «{hook_id}» немає, він вимкнений або не діє в контурі {session.get('contour')}")
        params, errors = engine.check_params(hook, body or {})
        if errors:
            raise HTTPException(422, "; ".join(errors))
        run = start_run(ctx, db, hook, session, params, "person" if by == "person" else "agent")
        # 0.9.0: ``joined`` - the request joined the update of another task (the same id to wait for); ``tasks`` - the tasks
        # the update covers
        return {"id": run["id"], "status": run["status"], "hook": hook["id"], "title": hook["title"],
                "joined": bool(run.get("joined")), "tasks": [cover.get("task_id") for cover in run.get("covers") or []],
                "wait": f"{api_base(db)}/plugins/hooks/runs/{run['id']}?wait=110"}

    @api.get("/runs")
    def runs(session: str | None = None, limit: int = 50, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        return run_rows(db, session, limit)

    @api.get("/runs/{run_id}")
    def run_detail(run_id: str, wait: int = 0, db: Session = Depends(get_db)) -> dict[str, Any]:
        """A run; with ``wait`` (s, up to 120) the answer waits until the run ends - the agent polls it without a sleep."""
        until = time.monotonic() + max(0, min(int(wait or 0), 120))
        while True:
            db.expire_all()
            row = db.get(CenterSnapshot, RUN_PREFIX + run_id)
            if row is None:
                raise HTTPException(404, "Запуску хука немає")
            data = settle(db, row)
            if data.get("status") in engine.FINAL or time.monotonic() >= until:
                return data
            db.rollback()
            time.sleep(2)

    return api
