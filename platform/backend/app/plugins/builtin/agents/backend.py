"""Agents plugin (Aftertime 1.12.0, docs/developer-portal.md §5): Claude agents per Bitrix24 task.

Aftertime keeps the sessions, their turns, events and the tool calls waiting for a person. The agent itself runs on the
host (``platform/agent-runner``, Claude Agent SDK): the runner signs in with the token of an Aftertime agent
(``Authorization: Bearer``), claims a queued turn, streams its events back, asks here before every call that is not
auto-allowed and stops when the person stops the turn. The Anthropic API key is given only to such a runner.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import secret_store
from app.api.agent import require_runner as require_agent  # 1.106.0: only runner tokens here
from app.db import get_db
from app.models import CenterSnapshot, LabAgent, LabEnvironment, LabSecret
from app.plugins import hooks

from . import connections as conns
from . import logic
from . import policy, policy_store
from . import limits as lim
from . import images as pics
from .models import AgentApproval, AgentDecision, AgentEvent, AgentRule, AgentSession, AgentTurn

RUNNER_KEY = "agents-runner"  # 1.12.0: one runner; since 1.14.0 every runner has «agents-runner:<name>»
RUNNER_PREFIX = "agents-runner:"
CONNECTIONS_KEY = "agents-connections"
SECRET_PREFIX = "plugin.agents.conn."
ACTIVE = ("queued", "running")
RUNNER_STALE = timedelta(seconds=90)
# 1.46.0 (вимога користувача 30.11): messages written while the agent works wait in the queue of the session, as in Claude
QUEUE_MAX = 10


# ------------------------------------------------------------------ connections and runners

def load_connections(db: Session) -> dict[str, Any]:
    """Stored connections; the defaults (Claude Code with the runner user's login, Anthropic API) until edited."""
    row = db.get(CenterSnapshot, CONNECTIONS_KEY)
    if row is None or not (row.data or {}).get("items"):
        return {"items": [conns.normalize(item)[0] for item in conns.DEFAULTS], "default": conns.DEFAULTS[0]["id"]}
    return dict(row.data)


def save_connections(db: Session, data: dict[str, Any]) -> None:
    row = db.get(CenterSnapshot, CONNECTIONS_KEY)
    if row is None:
        db.add(CenterSnapshot(id=CONNECTIONS_KEY, data=data, received_at=_now()))
    else:
        row.data, row.received_at = data, _now()


def connection_secrets(db: Session, conn_id: str) -> dict[str, str]:
    prefix = f"{SECRET_PREFIX}{conn_id}."
    return {name.removeprefix(prefix): value for name, value in secret_store.get_many(db, prefix=prefix).items()}   # 1.67.0


def find_connection(db: Session, conn_id: str | None) -> dict[str, Any] | None:
    data = load_connections(db)
    wanted = conn_id or data.get("default")
    return next((item for item in data["items"] if item["id"] == wanted), None)


def runners(db: Session) -> list[dict[str, Any]]:
    rows = db.scalars(select(CenterSnapshot).where(CenterSnapshot.id.like(f"{RUNNER_PREFIX}%"))).all()
    out = []
    for row in rows:
        out.append({**(row.data or {}), "seen_at": row.received_at,
                    "online": bool(row.received_at and _now() - row.received_at < RUNNER_STALE)})
    return sorted(out, key=lambda item: str(item.get("runner") or ""))


def _now() -> datetime:
    return datetime.now(UTC)


def _text(value: Any, limit: int) -> str:
    return str(value or "").strip()[:limit]


# ------------------------------------------------------------------ helpers (also used by tests)

def add_event(db: Session, session: AgentSession, kind: str, data: dict[str, Any], turn_id: str | None = None,
              at: datetime | None = None) -> AgentEvent:
    """Next event of the session; the session row is locked so numbers never repeat."""
    db.flush()  # refresh would otherwise drop changes of the session not yet written
    db.refresh(session, with_for_update=True)
    session.last_seq += 1
    event = AgentEvent(session_id=session.id, turn_id=turn_id, seq=session.last_seq, kind=kind,
                       data=logic.clip(data), at=at or _now())
    db.add(event)
    return event


def hook_session(session: AgentSession) -> dict[str, Any]:
    """1.32.0: the session as plugins see it at the points ``agent_session_created`` and ``agent_policy``."""
    return {"id": session.id, "task_id": session.task_id, "task_url": session.task_url, "title": session.title,
            "contour": session.contour, "parent_id": session.parent_id}


def refresh_status(db: Session, session: AgentSession) -> str:
    turns = db.scalars(select(AgentTurn).where(AgentTurn.session_id == session.id)
                       .order_by(AgentTurn.created_at.desc()).limit(QUEUE_MAX + 5)).all()
    # 1.46.0: messages queued behind the running one are newer - the running turn decides the status
    active = next((turn for turn in turns if turn.status == "running"), None) or next((turn for turn in turns if turn.status in ACTIVE), None)
    turns = [turn for turn in turns if turn.status != "cancelled"]
    if active and active.status == "running":
        pending = db.scalar(select(func.count()).select_from(AgentApproval)
                            .where(AgentApproval.turn_id == active.id, AgentApproval.status == "pending"))
        status = "approval" if pending else "running"
    elif active:
        status = "queued"
    elif turns:
        status = {"done": "idle", "error": "error", "stopped": "stopped"}.get(turns[0].status, "idle")
    else:
        status = "idle"
    session.status = status
    session.updated_at = _now()
    return status


def contour_info(db: Session, contour: str) -> tuple[str, bool]:
    row = db.get(LabEnvironment, contour)
    if row is None:
        return contour.upper(), contour != "dev"
    return row.title, bool((row.model or {}).get("readonly"))


def profile_for(db: Session, settings: dict[str, Any], contour: str) -> dict[str, Any]:
    _, readonly = contour_info(db, contour)
    try:
        return logic.contour_profile(contour, readonly, settings)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


def wait_kind(waiting: str | None) -> str | None:
    """1.30.0: what a queued turn waits for - ``limit`` (the limit of Claude: of the connection, or of every account of
    the pool) or ``queue`` (a runner, a free account, a resource); the icon is orange or yellow."""
    if not waiting:
        return None
    if waiting.startswith("Чекає відновлення ліміту"):
        return "limit"
    if waiting.startswith("Чекає вільний обліковий запис"):
        reasons = waiting.split(":", 1)[1].split(";") if ":" in waiting else []
        if reasons and all("- ліміт до" in reason for reason in reasons):
            return "limit"
    return "queue"


def session_waits(db: Session, ids: list[str]) -> dict[str, str]:
    """The reason of the oldest queued turn of each session (sessions with no reason are not in the result)."""
    if not ids:
        return {}
    found: dict[str, str] = {}
    rows = db.execute(select(AgentTurn.session_id, AgentTurn.waiting).where(
        AgentTurn.session_id.in_(ids), AgentTurn.status == "queued", AgentTurn.waiting.is_not(None))
        .order_by(AgentTurn.created_at)).all()
    for session_id, waiting in rows:
        found.setdefault(session_id, waiting)
    return found


def _session_view(session: AgentSession, waiting: str | None = None) -> dict[str, Any]:
    queued = session.status == "queued"
    return {
        "waiting": waiting if queued else None, "wait": (wait_kind(waiting) or "queue") if queued else None,
        "id": session.id, "task_id": session.task_id, "task_url": session.task_url, "title": session.title,
        "contour": session.contour, "mode": session.mode, "model": session.model, "status": session.status,
        "connection": session.connection, "effort": session.effort,
        "parent_id": session.parent_id, "sdk_session": bool(session.sdk_session_id), "cost_usd": round(session.cost_usd or 0, 4),
        "input_tokens": session.input_tokens, "output_tokens": session.output_tokens,
        "cache_read_tokens": session.cache_read_tokens, "agent_turns": session.agent_turns,
        "last_error": session.last_error, "archived": session.archived, "has_context": bool(session.context),
        "created_at": session.created_at, "updated_at": session.updated_at, "last_seq": session.last_seq,
    }


def _turn_view(turn: AgentTurn) -> dict[str, Any]:
    return {"id": turn.id, "prompt": turn.prompt, "mode": turn.mode, "status": turn.status, "waiting": turn.waiting,
            "stop_requested": turn.stop_requested, "lock": turn.lock, "runner": turn.runner, "error": turn.error,
            "cost_usd": round(turn.cost_usd or 0, 4), "created_at": turn.created_at, "started_at": turn.started_at,
            "finished_at": turn.finished_at}


def _approval_view(item: AgentApproval) -> dict[str, Any]:
    return {"id": item.id, "turn_id": item.turn_id, "tool": item.tool, "tool_use_id": item.tool_use_id, "input": item.input,
            "description": item.description, "status": item.status, "message": item.message, "mode_after": item.mode_after,
            "created_at": item.created_at, "decided_at": item.decided_at, "policy": item.policy,
            # 1.63.0: «Дозволити все в запиті / для задачі» - not for questions, the plan, dangerous EDT and hooks
            "grantable": policy.grant_covers(item.tool) and not str((item.policy or {}).get("layer") or "").startswith("плагін")}


def _event_view(event: AgentEvent) -> dict[str, Any]:
    return {"seq": event.seq, "turn_id": event.turn_id, "at": event.at, "kind": event.kind, "data": event.data}


def queue_turn(db: Session, session: AgentSession, prompt: str, mode: str, images: Any = None, queue: bool = False,
               access: str = "write") -> AgentTurn:
    """A new message of the person. 1.46.0: with ``queue`` a message written while the agent works waits in the queue
    of the session (``user`` event with ``queued``) and starts after the turns before it, as in Claude; without - 409.
    1.109.0: ``access`` of the contour of the session - a write contour does not get the modes without approvals."""
    problem = logic.mode_error(mode, access)
    if problem:
        raise HTTPException(422, problem)
    active = db.scalar(select(func.count()).select_from(AgentTurn)
                       .where(AgentTurn.session_id == session.id, AgentTurn.status.in_(ACTIVE)))
    if active and not queue:
        raise HTTPException(409, "Агент ще працює над попереднім повідомленням: дочекайтеся або зупиніть його")
    if active and active > QUEUE_MAX:
        raise HTTPException(409, f"У черзі вже {QUEUE_MAX} повідомлень: дочекайтеся, поки агент їх візьме")
    turn = AgentTurn(session_id=session.id, prompt=prompt, mode=mode, status="queued")
    db.add(turn)
    db.flush()
    session.mode = mode
    stored = pics.store(session.id, images)  # 1.31.0: pictures of the message (clipboard, drop, attach)
    add_event(db, session, "user", {"text": prompt, "mode": mode, **({"images": stored} if stored else {}),
                                    **({"queued": True} if active else {})}, turn.id)
    refresh_status(db, session)
    return turn


def first_user_event(db: Session, turn_id: str) -> AgentEvent | None:
    return db.scalar(select(AgentEvent).where(AgentEvent.turn_id == turn_id, AgentEvent.kind == "user").order_by(AgentEvent.seq).limit(1))


def take_back(db: Session, session: AgentSession, turn: AgentTurn) -> dict[str, Any]:
    """1.46.0: a queued message taken out of the queue (cancel, edit, stop): the text, mode and pictures go back to the field."""
    turn.status, turn.finished_at, turn.waiting = "cancelled", _now(), None
    asked = first_user_event(db, turn.id)
    data = dict(asked.data or {}) if asked else {}
    images = [{"name": item["name"], "media_type": item.get("media_type") or "image/png", "data": item["data"]}
              for item in pics.for_runner(session.id, list(data.get("images") or []))]
    add_event(db, session, "queue", {"action": "cancelled", "turn_id": turn.id}, turn.id)
    return {"turn_id": turn.id, "prompt": turn.prompt, "mode": turn.mode, "images": images}


def deny_pending(db: Session, turn_id: str, message: str) -> int:
    count = 0
    for item in db.scalars(select(AgentApproval).where(AgentApproval.turn_id == turn_id, AgentApproval.status == "pending")):
        item.status, item.message, item.decided_at = "deny", message, _now()
        count += 1
    return count


# 1.63.0 (вимога користувача 02.12): a person allows every operation of the agent for the request being processed (the
# turn) or for the whole task (all its sessions; a session without a task - this session). Kept as center snapshots
# (the id is 40 characters: a prefix and the id without dashes); the grant of a turn is dropped when the turn ends.
GRANT_PREFIX = "agg:"
GRANT_TITLES = {"turn": "усі операції в цьому запиті", "task": "усі операції задачі"}


def grant_key(scope: str, session: AgentSession, turn_id: str | None = None) -> str | None:
    if scope == "turn":
        return f"{GRANT_PREFIX}t:{str(turn_id or '').replace('-', '')[:32]}" if turn_id else None
    if scope == "task":
        return f"{GRANT_PREFIX}k:{session.task_id}" if session.task_id else f"{GRANT_PREFIX}s:{session.id.replace('-', '')[:32]}"
    return None


def grants_of(db: Session, session: AgentSession, turn_ids: list[str]) -> list[dict[str, Any]]:
    """The grants in force for a session: of the task (or the session) and of the given running turns."""
    found = []
    keys = [("task", grant_key("task", session), None)] + [("turn", grant_key("turn", session, turn), turn) for turn in turn_ids]
    for scope, key, turn in keys:
        row = db.get(CenterSnapshot, key) if key else None
        if row is not None:
            title = GRANT_TITLES[scope] if scope == "turn" or not session.task_id else f"усі операції задачі #{session.task_id}"
            if scope == "task" and not session.task_id:
                title = "усі операції цієї сесії"
            found.append({"scope": scope, "turn_id": turn, "task_id": session.task_id, "at": row.received_at, "title": title})
    return found


def grant_for(db: Session, session: AgentSession | None, turn_id: str) -> dict[str, Any] | None:
    if session is None:
        return None
    grants = grants_of(db, session, [turn_id])
    if not grants:
        return None
    one = next((item for item in grants if item["scope"] == "turn"), grants[0])
    return {**one, "title": f"Дозвіл людини: {one['title']}"}


def put_grant(db: Session, key: str, data: dict[str, Any]) -> None:
    row = db.get(CenterSnapshot, key)
    if row is None:
        db.add(CenterSnapshot(id=key, data=data, received_at=_now()))
    else:
        row.data, row.received_at = data, _now()


def drop_grant(db: Session, key: str | None) -> bool:
    row = db.get(CenterSnapshot, key) if key else None
    if row is None:
        return False
    db.delete(row)
    return True


def expire_approvals(db: Session, timeout_min: float) -> None:
    limit = _now() - timedelta(minutes=max(1.0, float(timeout_min or 60)))
    for item in db.scalars(select(AgentApproval).where(AgentApproval.status == "pending", AgentApproval.created_at < limit)):
        item.status, item.message, item.decided_at = "deny", "Час на схвалення минув", _now()


def fail_queued(db: Session, turn: AgentTurn, session: AgentSession, error: str) -> None:
    turn.status, turn.error, turn.finished_at, turn.waiting = "error", error, _now(), None
    session.last_error = error
    add_event(db, session, "error", {"text": error}, turn.id)
    refresh_status(db, session)


def release_call_lock(db: Session, session: AgentSession, turn: AgentTurn, tool_use_id: str, values: dict[str, Any]) -> None:
    """1.28.0: the lock taken by a call (mode «calls») is given back when the result of that call comes."""
    profile = profile_for(db, values, session.contour)
    if profile.get("lock_mode") == "turn":
        return
    uses = db.scalars(select(AgentEvent).where(AgentEvent.session_id == session.id, AgentEvent.turn_id == turn.id,
                                               AgentEvent.kind == "tool_use").order_by(AgentEvent.seq.desc()).limit(200)).all()
    use = next((item for item in uses if str((item.data or {}).get("id") or "") == tool_use_id), None)
    if use is not None and logic.lock_call(profile, str((use.data or {}).get("name") or "")):
        turn.lock = None


def claim_turn(db: Session, runner: str, settings: dict[str, Any], runner_info: dict[str, Any] | None = None) -> AgentTurn | None:
    """The oldest queued turn this runner can run and whose resource is free.

    A turn waits (and says why) when its resource is held or its connection needs another runner or a sign-in the
    runner user has not done; it fails when its connection is gone, off, lacks secrets or is an untrusted CLI agent.
    """
    info = {"runner": runner, "engines": {"claude": True}, "claude_login": True, **(runner_info or {})}
    busy = {turn.lock: turn for turn in db.scalars(select(AgentTurn).where(AgentTurn.status == "running", AgentTurn.lock.is_not(None)))}
    # 1.46.0: one turn of a session at a time, in the order of the queue - a queued message waits for the running one
    # and for the messages queued before it (also when those wait for a limit or a resource)
    seen = set(db.scalars(select(AgentTurn.session_id).where(AgentTurn.status == "running")))
    queued = db.scalars(select(AgentTurn).where(AgentTurn.status == "queued").order_by(AgentTurn.created_at)
                        .with_for_update(skip_locked=True)).all()
    for turn in queued:
        if turn.session_id in seen:
            continue
        seen.add(turn.session_id)
        session = db.get(AgentSession, turn.session_id)
        if session is None:
            turn.status, turn.error = "error", "Сесію не знайдено"
            continue
        conn = find_connection(db, session.connection)
        if conn is None or not conn.get("enabled"):
            fail_queued(db, turn, session, f"Підключення «{session.connection or 'типове'}» немає або вимкнене: «Розробка → Налаштування агентів»")
            continue
        if conn.get("pool"):  # 1.28.0: the best account of the pool that is not at its limit and that this runner can run
            chosen, reasons = None, []
            for item in conns.pool_order(load_connections(db)["items"], conn):
                held = lim.blocked_until(dict(row.data or {}) if (row := db.get(CenterSnapshot, lim.snapshot_id(item["id"]))) else None, _now())
                problem = conns.runner_problem(item, info) or (
                    "бракує " + ", ".join(conns.environment(item, connection_secrets(db, item["id"]))[1])
                    if conns.environment(item, connection_secrets(db, item["id"]))[1] else None)
                if held:
                    reasons.append(f"«{item['title']}» - ліміт до {local_time(held, settings)}")
                elif problem:
                    reasons.append(f"«{item['title']}» - {problem}")
                else:
                    chosen = item
                    break
            if chosen is None:
                turn.waiting = "Чекає вільний обліковий запис Claude: " + "; ".join(reasons)
                continue
            if chosen["id"] != conn["id"]:
                account = conns.account_of(chosen, info) or {}
                add_event(db, session, "notice", {"text": f"Обліковий запис Claude: «{conn['title']}» → «{chosen['title']}»"
                                                          f"{' (' + account['email'] + ')' if account.get('email') else ''} - "
                                                          + ("ліміт попереднього вичерпано" if any(conn["title"] in reason for reason in reasons) else "пріоритетніший знову вільний")},
                          turn.id)
                session.connection = chosen["id"]
                if session.model and chosen.get("models") and session.model not in chosen["models"]:
                    session.model = chosen.get("default_model") or chosen["models"][0]
                conn = chosen
        if conn["engine"] == "command" and not conn.get("trusted"):
            fail_queued(db, turn, session, f"Підключення «{conn['title']}» (команда CLI) не контролює окремі виклики: позначте його довіреним, якщо це прийнятно")
            continue
        _, missing = conns.environment(conn, connection_secrets(db, conn["id"]))
        if missing:
            fail_queued(db, turn, session, f"Підключенню «{conn['title']}» бракує: {', '.join(missing)} («Налаштування агентів»)")
            continue
        problem = conns.runner_problem(conn, info)
        if problem:
            turn.waiting = f"Чекає ранер: {problem}"
            continue
        limit_row = db.get(CenterSnapshot, lim.snapshot_id(conn["id"]))
        until = lim.blocked_until(dict(limit_row.data or {}) if limit_row else None, _now())
        if until:
            turn.waiting = f"Чекає відновлення ліміту Claude: {local_time(until, settings)}"
            continue
        profile = profile_for(db, settings, session.contour)
        lock = profile.get("lock") if profile.get("lock_mode") == "turn" else None  # 1.28.0: mode «calls» locks per call
        if lock and lock in busy:
            holder = db.get(AgentSession, busy[lock].session_id)
            turn.waiting = f"Чекає ресурс {lock}: його змінює сесія «{holder.title if holder else busy[lock].session_id}»"
            continue
        turn.status, turn.lock, turn.runner, turn.started_at, turn.waiting = "running", lock, runner, _now(), None
        asked = first_user_event(db, turn.id)
        if asked is not None and (asked.data or {}).get("queued"):  # 1.46.0: the queued message enters the conversation now
            add_event(db, session, "user", {**{k: v for k, v in (asked.data or {}).items() if k != "queued"}, "from_queue": True}, turn.id)
        add_event(db, session, "status", {"status": "running", "runner": runner, "lock": lock}, turn.id)
        refresh_status(db, session)
        return turn
    return None


def finish_turn(db: Session, turn: AgentTurn, body: dict[str, Any], values: dict[str, Any] | None = None) -> None:
    session = db.get(AgentSession, turn.session_id)
    status = body.get("status") if body.get("status") in ("done", "error", "stopped") else "error"
    if turn.stop_requested and status in ("done", "error"):  # 1.46.0: an interrupt Claude Code reports as an error is a stop
        status = "stopped"
    turn.status, turn.finished_at = status, _now()
    turn.result = _text(body.get("result"), 20000) or None
    turn.error = _text(body.get("error"), 4000) or None
    reported = float(body.get("cost_usd") or 0)
    deny_pending(db, turn.id, "Повідомлення завершено")
    if session is not None:  # 1.63.0: the request is processed - its «усі операції» ends with it
        drop_grant(db, grant_key("turn", session, turn.id))
    if session is None:
        turn.cost_usd = reported
        return
    # 1.22.0: Claude Code reports the total of the conversation - the turn costs the difference to the previous total
    same_chain = not body.get("sdk_session_id") or not session.sdk_session_id or body.get("sdk_session_id") == session.sdk_session_id
    turn.cost_usd = round(lim.cost_delta(reported, last_cost_total(db, session), same_chain, cost_totals(db, session)), 6)
    usage = body.get("usage") or {}
    session.cost_usd = (session.cost_usd or 0) + turn.cost_usd
    session.input_tokens = (session.input_tokens or 0) + int(usage.get("input_tokens") or 0)
    session.output_tokens = (session.output_tokens or 0) + int(usage.get("output_tokens") or 0)
    session.cache_read_tokens = (session.cache_read_tokens or 0) + int(usage.get("cache_read_input_tokens") or 0)
    session.agent_turns = (session.agent_turns or 0) + int(body.get("num_turns") or 0)
    if body.get("sdk_session_id"):
        session.sdk_session_id, session.fork_pending = _text(body["sdk_session_id"], 80), False
    session.last_error = turn.error if status == "error" else None
    add_event(db, session, "finish", {"status": status, "error": turn.error, "cost_usd": turn.cost_usd, "cost_total": reported,
                                      "usage": usage, "num_turns": body.get("num_turns"), "duration_ms": body.get("duration_ms"),
                                      "api_error_status": body.get("api_error_status")}, turn.id)
    resume_after_limit(db, session, turn, body, values)
    refresh_status(db, session)


def last_cost_total(db: Session, session: AgentSession) -> float | None:
    """The total Claude Code reported at the end of the previous turn of the session (None - none yet)."""
    for data in db.scalars(select(AgentEvent.data).where(AgentEvent.session_id == session.id, AgentEvent.kind == "finish")
                           .order_by(AgentEvent.seq.desc()).limit(20)):
        value = float((data or {}).get("cost_total", (data or {}).get("cost_usd")) or 0)
        if value > 0:
            return value
    return None


def cost_totals(db: Session, session: AgentSession) -> list[float]:
    """1.78.0: the totals Claude Code reported at the end of the earlier turns of the session, oldest first."""
    totals = []
    for data in db.scalars(select(AgentEvent.data).where(AgentEvent.session_id == session.id, AgentEvent.kind == "finish")
                           .order_by(AgentEvent.seq)):
        value = float((data or {}).get("cost_total", (data or {}).get("cost_usd")) or 0)
        if value > 0:
            totals.append(value)
    return totals


def local_time(moment: datetime, settings: dict[str, Any]) -> str:
    try:
        from zoneinfo import ZoneInfo
        moment = moment.astimezone(ZoneInfo(str(settings.get("timezone") or "Europe/Kyiv")))
    except Exception:  # noqa: BLE001 - no tz data: UTC is still a right answer
        pass
    return moment.strftime("%d.%m %H:%M")


def resume_after_limit(db: Session, session: AgentSession, turn: AgentTurn, body: dict[str, Any], values: dict[str, Any] | None = None) -> None:
    """1.22.0: a turn stopped by the Claude limit - the session continues by itself after the reset."""
    row = db.get(CenterSnapshot, lim.snapshot_id(session.connection or ""))
    data = dict(row.data or {}) if row else {}
    until = lim.limit_hit({**body, "status": turn.status}, data, _now())
    if until is None:
        return
    data = {**data, "hit_until": until.isoformat()}
    if row is None:
        db.add(CenterSnapshot(id=lim.snapshot_id(session.connection or ""), data=data))
    else:
        row.data = data
    values = values or {}
    if values.get("auto_resume") is False:
        add_event(db, session, "notice", {"text": f"Ліміт Claude вичерпано, відновлення {local_time(until, values)}; автопродовження вимкнене"}, turn.id)
        return
    resume = AgentTurn(session_id=session.id, prompt=lim.RESUME_PROMPT, mode=turn.mode, status="queued",
                       waiting=f"Чекає відновлення ліміту Claude: {local_time(until, values)}")
    first = db.scalar(select(func.min(AgentTurn.created_at)).where(AgentTurn.session_id == session.id, AgentTurn.status == "queued"))
    if first is not None:  # 1.46.0: the interrupted work goes on before the messages the person queued meanwhile
        resume.created_at = first - timedelta(milliseconds=1)
    db.add(resume)
    db.flush()
    add_event(db, session, "notice", {"text": f"Ліміт Claude вичерпано: робота продовжиться сама після відновлення ліміту ({local_time(until, values)})",
                                      "resume_at": until.isoformat(), "kind": "limit"}, turn.id)
    add_event(db, session, "user", {"text": lim.RESUME_PROMPT, "mode": turn.mode, "auto": "limit"}, resume.id)
    session.last_error = None


# ------------------------------------------------------------------ router

def router(ctx: Any) -> APIRouter:
    api = APIRouter()

    def settings(db: Session) -> dict[str, Any]:
        return ctx.settings(db)

    def get_session(db: Session, session_id: str) -> AgentSession:
        session = db.get(AgentSession, session_id)
        if session is None:
            raise HTTPException(404, "Сесію не знайдено")
        return session

    def read_task(db: Session, task_id: int) -> dict[str, Any]:
        """Title, description and link of a task through the webhook of the «Задачі Bitrix24» plugin (read only)."""
        webhook = secret_store.get(db, "plugin.devportal.webhook")       # 1.67.0
        if not webhook:
            return {"error": "вебхук плагіна «Задачі Bitrix24» не задано"}
        from app.plugins.builtin.devportal.backend import B24Client, B24Error, clean_title

        try:
            b24 = B24Client(webhook, timeout=15)
            task = (b24.call("tasks.task.get", {"taskId": task_id, "select": ["ID", "TITLE", "DESCRIPTION", "RESPONSIBLE_ID", "DEADLINE"]})
                    .get("result") or {}).get("task") or {}
        except B24Error as error:
            return {"error": str(error)}
        description = re.sub(r"\[/?[a-zA-Z*][^\]]*\]", "", str(task.get("description") or "")).strip()
        responsible = task.get("responsibleId") or 0
        return {"title": clean_title(str(task.get("title") or "")) or str(task.get("title") or ""), "raw_title": task.get("title"),
                "description": description[:8000],
                "url": f"{b24.portal}/company/personal/user/{responsible}/tasks/task/view/{task_id}/"}

    # ---------------------------------------------------------- 0.20.0 (Aftertime 1.108.0, AftertimeINFO/Aftertime--ENTERPRICE#4):
    # tasks of the agents that the task manager no longer has (deleted in Bitrix24) - shown in the column «і» of «Задачі»

    def existing_tasks(db: Session, ids: list[int]) -> set[int]:
        """The ids of these tasks that Bitrix24 still gives to the webhook (deleted or hidden ones are absent);
        B24Error / HTTPException 409 when Bitrix24 cannot answer - then nothing is called missing."""
        webhook = secret_store.get(db, "plugin.devportal.webhook")
        if not webhook:
            raise HTTPException(409, "Вебхук плагіна «Задачі Bitrix24» не задано")
        from app.plugins.builtin.devportal.backend import B24Client, B24Error

        found: set[int] = set()
        try:
            b24 = B24Client(webhook, timeout=15)
            for index in range(0, len(ids), 50):
                part = ids[index:index + 50]
                payload = b24.call("tasks.task.list", {"filter": {"ID": part}, "select": ["ID"], "start": 0})
                found.update(int(str(task.get("id"))) for task in (payload.get("result") or {}).get("tasks") or []
                             if str(task.get("id") or "").isdigit())
        except B24Error as error:
            raise HTTPException(502, str(error)) from None
        return found

    problems_cache: dict[str, Any] = {"at": None, "data": None}

    @api.get("/task-problems")
    def task_problems(refresh: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        """The tasks of the active agent sessions that Bitrix24 does not have: each with its sessions and the problem."""
        now = _now()
        if not refresh and problems_cache["at"] and now - problems_cache["at"] < timedelta(seconds=60):
            return problems_cache["data"]
        rows = db.scalars(select(AgentSession).where(AgentSession.archived.is_(False), AgentSession.task_id.is_not(None))
                          .order_by(AgentSession.updated_at.desc())).all()
        ids = sorted({int(row.task_id) for row in rows})
        try:
            present = existing_tasks(db, ids) if ids else set()
        except HTTPException as error:
            return {"checked_at": now.isoformat(), "problem": str(error.detail), "items": []}
        items = []
        for task_id in [item for item in ids if item not in present]:
            own = [row for row in rows if int(row.task_id) == task_id]
            items.append({"task_id": task_id, "title": own[0].title, "url": own[0].task_url or "", "kind": "missing",
                          "problem": f"Задачі {task_id} немає в Bitrix24 (видалено або вебхук не має доступу), а агент до неї прив'язаний",
                          "sessions": [{"id": row.id, "title": row.title, "status": row.status} for row in own]})
        data = {"checked_at": now.isoformat(), "problem": "", "items": items}
        problems_cache.update(at=now, data=data)
        return data

    @api.post("/task-problems/{task_id}/resolve")
    def resolve_task_problem(task_id: int, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """«delete» - the sessions of the missing task go to the archive (it can be undone: «Архів» → back) and the task
        kept by «Задачі Bitrix24» is archived; «rebind» - the sessions are bound to the task ``target`` (it must exist in
        Bitrix24), then the missing task is archived the same way. Only a task that Bitrix24 really does not have."""
        action = str(body.get("action") or "")
        if action not in ("delete", "rebind"):
            raise HTTPException(422, "action: delete або rebind")
        rows = db.scalars(select(AgentSession).where(AgentSession.archived.is_(False), AgentSession.task_id == task_id)).all()
        if task_id in existing_tasks(db, [task_id]):
            raise HTTPException(409, f"Задача {task_id} є в Bitrix24: виправляти нічого")
        target = 0
        if action == "rebind":
            target = int(body["target"]) if str(body.get("target") or "").isdigit() else 0
            if not target or target == task_id:
                raise HTTPException(422, "Вкажіть номер іншої задачі")
            task = read_task(db, target)
            if task.get("error") or target not in existing_tasks(db, [target]):
                raise HTTPException(422, f"Задачу {target} не прочитано з Bitrix24: {task.get('error') or 'її немає'}")
            for row in rows:
                add_event(db, row, "notice", {"text": f"Задачі #{task_id} немає в Bitrix24: агента прив'язано до задачі #{target} «{task.get('title') or ''}»"})
                row.task_id, row.task_url = target, task.get("url")
                if not row.context and task.get("description"):
                    row.context = task["description"]
        else:
            for row in rows:
                add_event(db, row, "notice", {"text": f"Задачі #{task_id} немає в Bitrix24: сесію перенесено в архів (повернути - «Архів»)"})
                row.archived = True
        db.commit()
        from app.plugins.records import RecordStore

        stored = RecordStore(db, "devportal", "tasks")
        for key in [f"bitrix24:{task_id}"]:
            if stored.get(key) is not None:
                stored.archive(key, author="person")
        problems_cache.update(at=None, data=None)
        return {"ok": True, "action": action, "task_id": task_id, "target": target or None, "sessions": [row.id for row in rows]}

    # ---------------------------------------------------------- for the interface

    @api.get("/contours")
    def contours(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        values = settings(db)
        rows = db.scalars(select(LabEnvironment).order_by(LabEnvironment.position, LabEnvironment.id)).all()
        items = [(row.id, row.title) for row in rows] or [("dev", "DEV")]
        out = []
        for contour, title in items:
            profile = profile_for(db, values, contour)
            out.append({"id": contour, "title": title, "access": profile["access"], "lock": profile["lock"]})
        return out

    @api.get("/runner")
    def runner_state(db: Session = Depends(get_db)) -> dict[str, Any]:
        """Short state for the sessions view: runners on line, problems of the settings and connections, queue."""
        values = settings(db)
        problems = logic.bad_patterns(logic.lines(values.get("deny_patterns")) + logic.lines(values.get("read_deny_patterns"))
                                      + logic.lines(values.get("auto_allow")))
        try:
            logic.profiles_setting(values.get("profiles"))
        except ValueError as error:
            problems.append(str(error))
        found = runners(db)
        live = [item for item in found if item["online"]]
        default = find_connection(db, None)
        if default is None:
            problems.append("типове підключення не задано")
        elif live and all(conns.runner_problem(default, item) for item in live):
            problems.append(conns.runner_problem(default, live[0]) or "")
        return {"online": bool(live), "runners": found, "settings_problems": problems, "currency": lim.currency(values),
                "default_connection": default["title"] if default else None,
                "queued": db.scalar(select(func.count()).select_from(AgentTurn).where(AgentTurn.status == "queued")),
                "running": db.scalar(select(func.count()).select_from(AgentTurn).where(AgentTurn.status == "running"))}

    @api.post("/runners/token")
    def runner_token(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """A token for a new runner (an Aftertime agent); shown once, stored only as a hash."""
        import secrets as random_secrets

        from app.api.agent import _hash

        name = _text(body.get("name"), 120)
        if not re.match(r"^[\w.-]{2,120}$", name):
            raise HTTPException(422, "Назва ранера: літери, цифри, «.», «-», «_» (2-120 символів)")
        if db.scalar(select(LabAgent).where(LabAgent.name == name)):
            raise HTTPException(409, "Агент з такою назвою вже є: оберіть іншу назву або відкличте старий у «Тести → Агенти»")
        token = random_secrets.token_urlsafe(32)
        db.add(LabAgent(name=name, token_hash=_hash(token), machine=_text(body.get("machine"), 200) or None, kind="runner"))
        db.commit()
        return {"name": name, "token": token}

    # ---------------------------------------------------------- connections

    def connection_view(db: Session, conn: dict[str, Any], found: list[dict[str, Any]]) -> dict[str, Any]:
        stored = connection_secrets(db, conn["id"])
        _, missing = conns.environment(conn, stored)
        names = conns.secret_names(conn)
        return {**conn, "secrets": {name: bool(stored.get(name)) for name in names}, "missing": missing,
                "runners": {item.get("runner"): conns.runner_problem(conn, item) for item in found},
                "accounts": {item.get("runner"): conns.account_of(conn, item) for item in found}}

    @api.get("/connections")
    def list_connections(db: Session = Depends(get_db)) -> dict[str, Any]:
        data = load_connections(db)
        found = runners(db)
        return {"default": data.get("default"), "items": [connection_view(db, item, found) for item in data["items"]],
                "engines": conns.ENGINES, "auth": conns.AUTH, "auth_secrets": conns.AUTH_SECRETS,
                "auth_variables": conns.AUTH_VARIABLES, "efforts": conns.EFFORTS, "thinking": conns.THINKING,
                "package_periods": conns.PACKAGE_PERIODS, "currency": lim.currency(settings(db))}

    @api.put("/connections/{conn_id}")
    def save_connection(conn_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        conn, errors = conns.normalize({**body, "id": conn_id})
        if errors:
            raise HTTPException(422, "; ".join(errors))
        data = load_connections(db)
        items = [item for item in data["items"] if item["id"] != conn_id]
        position = next((index for index, item in enumerate(data["items"]) if item["id"] == conn_id), len(items))
        items.insert(position, conn)
        data["items"] = items
        if body.get("make_default") or not data.get("default"):
            data["default"] = conn_id
        save_connections(db, data)
        db.commit()
        return connection_view(db, conn, runners(db))

    @api.delete("/connections/{conn_id}")
    def delete_connection(conn_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        data = load_connections(db)
        if not any(item["id"] == conn_id for item in data["items"]):
            raise HTTPException(404, "Підключення не знайдено")
        if db.scalar(select(func.count()).select_from(AgentSession).where(AgentSession.connection == conn_id, AgentSession.status.in_(("queued", "running", "approval")))):
            raise HTTPException(409, "Ним працюють сесії: спершу зупиніть їх")
        data["items"] = [item for item in data["items"] if item["id"] != conn_id]
        if data.get("default") == conn_id:
            data["default"] = data["items"][0]["id"] if data["items"] else None
        save_connections(db, data)
        for name in secret_store.names(db, prefix=f"{SECRET_PREFIX}{conn_id}."):
            secret_store.delete(db, name)
        db.commit()
        return {"deleted": conn_id, "default": data.get("default")}

    @api.put("/connections/{conn_id}/secrets")
    def save_secrets(conn_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """Secrets of a connection: a value replaces, ``null`` removes, an empty string keeps; values are never returned."""
        conn = find_connection(db, conn_id)
        if conn is None:
            raise HTTPException(404, "Підключення не знайдено")
        allowed = set(conns.secret_names(conn))
        unknown = sorted(set(body) - allowed)
        if unknown:
            raise HTTPException(422, f"Підключення не має секретів {', '.join(unknown)} (додайте їх у «Секретні змінні»)")
        for name, value in body.items():
            key = f"{SECRET_PREFIX}{conn_id}.{name}"
            if value is None:
                secret_store.delete(db, key)
            elif str(value).strip():
                secret_store.put(db, key, str(value).strip(),
                                 None if secret_store.exists(db, key) else f"Агенти ШІ, підключення {conn['title']}: {name}")
        db.commit()
        return connection_view(db, conn, runners(db))

    @api.get("/guide")
    def guide() -> dict[str, Any]:
        from pathlib import Path

        path = Path(__file__).with_name("GUIDE.md")
        return {"markdown": path.read_text(encoding="utf-8") if path.is_file() else "Інструкції немає."}

    @api.get("/sessions")
    def sessions(task: int | None = None, archived: bool = False, limit: int = 100, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        query = select(AgentSession).where(AgentSession.archived.is_(archived))
        if task:
            query = query.where(AgentSession.task_id == task)
        rows = db.scalars(query.order_by(AgentSession.updated_at.desc()).limit(max(1, min(limit, 500)))).all()
        waits = session_waits(db, [row.id for row in rows if row.status == "queued"])
        return [_session_view(row, waits.get(row.id)) for row in rows]

    @api.post("/sessions")
    def create_session(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        prompt = _text(body.get("prompt"), 50000)
        if not prompt and not body.get("images"):
            raise HTTPException(422, "Напишіть, що має зробити агент")
        pics.check(body.get("images"))  # 1.31.0: a bad picture creates no session
        values = settings(db)
        contour = _text(body.get("contour"), 80) or "dev"
        access = profile_for(db, values, contour)["access"]
        conn = find_connection(db, _text(body.get("connection"), 40) or None)
        if conn is None or not conn.get("enabled"):
            raise HTTPException(422, "Підключення немає або воно вимкнене («Налаштування агентів»)")
        effort = str(body.get("effort") or conn.get("effort") or "")
        if effort not in conns.EFFORTS:
            raise HTTPException(422, f"Effort: {', '.join(item for item in conns.EFFORTS if item)}")
        task_id = int(body["task_id"]) if str(body.get("task_id") or "").isdigit() else None
        task: dict[str, Any] = read_task(db, task_id) if task_id else {}
        session = AgentSession(task_id=task_id, task_url=task.get("url"), contour=contour,
                               title=_text(body.get("title"), 300) or task.get("title") or prompt[:120] or "Картинка",
                               context=task.get("description") or None, connection=conn["id"], effort=effort,
                               model=_text(body.get("model"), 80) or conn.get("default_model") or "",
                               mode=str(body.get("mode") or "plan"), status="queued")
        db.add(session)
        db.flush()
        if task.get("error"):
            add_event(db, session, "notice", {"text": f"Задачу #{task_id} не прочитано: {task['error']}"})
        queue_turn(db, session, prompt, session.mode, body.get("images"), access=access)
        db.commit()
        if task_id:  # 1.32.0: hooks of the task (e.g. «Розробка» - the task moves to the stage of development)
            hooks.agent_session_created(db, hook_session(session))
        return _session_view(session)

    @api.get("/sessions/{session_id}")
    def session_detail(session_id: str, after: int = 0, db: Session = Depends(get_db)) -> dict[str, Any]:
        session = get_session(db, session_id)
        expire_approvals(db, float(settings(db).get("approval_timeout_min") or 60))
        events = db.scalars(select(AgentEvent).where(AgentEvent.session_id == session.id, AgentEvent.seq > max(0, after))
                            .order_by(AgentEvent.seq).limit(1000)).all()
        tools = db.execute(select(AgentEvent.kind, AgentEvent.data, AgentEvent.at)
                           .where(AgentEvent.session_id == session.id, AgentEvent.kind.in_(("tool_use", "tool_result")))
                           .order_by(AgentEvent.seq)).all()
        moments = db.scalars(select(AgentEvent.at).where(AgentEvent.session_id == session.id).order_by(AgentEvent.seq)).all()
        turns = db.scalars(select(AgentTurn).where(AgentTurn.session_id == session.id).order_by(AgentTurn.created_at)).all()
        approvals = db.scalars(select(AgentApproval).where(AgentApproval.session_id == session.id, AgentApproval.status == "pending")
                               .order_by(AgentApproval.created_at)).all()
        children = db.scalars(select(AgentSession).where(AgentSession.parent_id == session.id)).all()
        title, _ = contour_info(db, session.contour)
        db.commit()
        return {
            "session": {**_session_view(session, session_waits(db, [session.id]).get(session.id)), "contour_title": title, "context": session.context},
            "events": [_event_view(event) for event in events],
            "more": len(events) == 1000,
            "turns": [_turn_view(turn) for turn in turns],
            "approvals": [_approval_view(item) for item in approvals],
            "files": logic.changed_files([{"kind": kind, "data": data, "at": at} for kind, data, at in tools]),
            "time": logic.time_drafts(moments, str(settings(db).get("timezone") or "Europe/Kyiv")),
            "forks": [_session_view(child) for child in children],
            "limits": session_limits(db, session),
            "work_dir": logic.work_dir(settings(db).get("task_root"), {"id": session.id, "task_id": session.task_id}),
            "models": (find_connection(db, session.connection) or {}).get("models") or [],
            "subscription": (find_connection(db, session.connection) or {}).get("auth") == "subscription",
            "currency": lim.currency(settings(db)),
            # 1.63.0: «усі операції» a person allowed - for the running request or the task
            "grants": grants_of(db, session, [turn.id for turn in turns if turn.status in ("running", "approval")]),
        }

    def session_limits(db: Session, session: AgentSession) -> dict[str, Any]:
        row = db.get(CenterSnapshot, lim.snapshot_id(session.connection or ""))
        data = dict(row.data or {}) if row else {}
        until = lim.blocked_until(data, _now())
        return {"windows": lim.limits_view(data, _now()), "blocked_until": until.isoformat() if until else None,
                "updated_at": data.get("updated_at")}

    @api.get("/limits")
    def all_limits(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        rows = db.scalars(select(CenterSnapshot).where(CenterSnapshot.id.like(lim.SNAPSHOT_PREFIX + "%"))).all()
        out = []
        for row in rows:
            until = lim.blocked_until(dict(row.data or {}), _now())
            out.append({"connection": row.id[len(lim.SNAPSHOT_PREFIX):], "windows": lim.limits_view(dict(row.data or {}), _now()),
                        "blocked_until": until.isoformat() if until else None, "updated_at": (row.data or {}).get("updated_at")})
        return out

    STATS_PERIODS = {"5h": timedelta(hours=5), "24h": timedelta(hours=24), "7d": timedelta(days=7), "30d": timedelta(days=30)}

    @api.get("/stats")
    def runner_stats(db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.76.0: the window «Статистика ранера» - runners on line, the queue, the limits of the Claude accounts with the
        used part, the turns / cost / tokens for 5 h, 24 h, 7 and 30 days per model, and the coefficients of the cost
        (the price table and how many turns match it)."""
        now = _now()
        found = runners(db)
        items = load_connections(db)["items"]
        titles = {item["id"]: item.get("title") or item["id"] for item in items}
        limits = []
        for row in db.scalars(select(CenterSnapshot).where(CenterSnapshot.id.like(lim.SNAPSHOT_PREFIX + "%"))).all():
            conn = row.id[len(lim.SNAPSHOT_PREFIX):]
            until = lim.blocked_until(dict(row.data or {}), now)
            limits.append({"connection": conn, "title": titles.get(conn, conn), "windows": lim.limits_view(dict(row.data or {}), now),
                           "blocked_until": until.isoformat() if until else None, "updated_at": (row.data or {}).get("updated_at")})
        since = now - max(STATS_PERIODS.values())
        default_conn = (find_connection(db, None) or {}).get("id") or ""
        finishes = [(event.at, model or "", dict(event.data or {}), conn or default_conn) for event, model, conn in db.execute(
            select(AgentEvent, AgentSession.model, AgentSession.connection).join(AgentSession, AgentSession.id == AgentEvent.session_id)
            .where(AgentEvent.kind == "finish", AgentEvent.at >= since)).all()]
        count = lambda status: db.scalar(select(func.count()).select_from(AgentTurn).where(AgentTurn.status == status))  # noqa: E731
        return {"now": now.isoformat(),
                "runners": [{key: item.get(key) for key in ("runner", "host", "online", "seen_at", "slots", "active", "runner_version",
                                                             "bundled_cli", "sdk_version", "python", "os_user", "claude_login", "claude_auth",
                                                             "claude_email", "claude_plan", "sdk_error", "engines")} for item in found],
                "queue": {"queued": count("queued"), "running": count("running"),
                          "max_parallel": int(settings(db).get("max_parallel") or 2)},
                "connections": [{"id": item["id"], "title": item.get("title") or item["id"], "auth": item.get("auth"),
                                 "engine": item.get("engine"), "package_price": item.get("package_price"),
                                 "package_period": item.get("package_period") or "month"} for item in items],
                "limits": limits,
                "usage": lim.usage_summary(finishes, now, STATS_PERIODS, {item["id"]: item for item in items}),
                "currency": lim.currency(settings(db)),
                "prices": {"source": lim.PRICES_SOURCE, "rows": lim.price_rows(), "cache_write_5m": lim.CACHE_WRITE_5M,
                           "cache_write_1h": lim.CACHE_WRITE_1H,
                           "note": "Вартість ходу рахує сам Claude Code (total_cost_usd) за своїми цінами; Aftertime бере лише різницю "
                                   "з попереднім підсумком розмови. Таблиця - довідка й перевірка: «за таблицею» - ходи, де звіт "
                                   "Claude Code збігся з розрахунком (запис кешу - 1 год, 2× ціни вводу)."}}

    @api.post("/limits/{conn_id}/release")
    def release_limit(conn_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.28.0: «Спробувати зараз» - the queued turns of the connection go to the runner before the noted reset."""
        row = db.get(CenterSnapshot, lim.snapshot_id(conn_id))
        if row is None:
            raise HTTPException(404, "Для цього підключення ліміт не зафіксовано")
        row.data = lim.released(dict(row.data or {}), _now())
        for turn in db.scalars(select(AgentTurn).where(AgentTurn.status == "queued")).all():
            if (turn.waiting or "").startswith("Чекає відновлення ліміту"):
                turn.waiting = None
        db.commit()
        return {"connection": conn_id, "blocked_until": None}

    @api.post("/sessions/recount-costs")
    def recount_costs(db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.22.0: the costs of the existing sessions from their finish events (before, totals were added up)."""
        changed = 0
        for session in db.scalars(select(AgentSession)).all():
            finishes = db.scalars(select(AgentEvent).where(AgentEvent.session_id == session.id, AgentEvent.kind == "finish")
                                  .order_by(AgentEvent.seq)).all()
            costs = lim.recount([dict(event.data or {}) for event in finishes])
            total = 0.0
            for event, cost in zip(finishes, costs):
                data = dict(event.data or {})
                data.setdefault("cost_total", data.get("cost_usd") or 0)
                data["cost_usd"] = cost
                event.data = data
                if event.turn_id:
                    turn = db.get(AgentTurn, event.turn_id)
                    if turn is not None:
                        turn.cost_usd = cost
                total += cost
            if abs((session.cost_usd or 0) - total) > 1e-6:
                changed += 1
            session.cost_usd = round(total, 6)
        db.commit()
        return {"sessions_changed": changed}

    @api.post("/sessions/{session_id}/messages")
    def send(session_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        session = get_session(db, session_id)
        prompt = _text(body.get("prompt"), 50000)
        if not prompt and not body.get("images"):
            raise HTTPException(422, "Порожнє повідомлення")
        if session.archived:
            raise HTTPException(409, "Сесію заархівовано")
        model = _text(body.get("model"), 80)
        if model and model != session.model:  # 1.22.0: the model of the next messages
            allowed = (find_connection(db, session.connection) or {}).get("models") or []
            if allowed and model not in allowed:
                raise HTTPException(422, f"Модель {model} не дозволена підключенню: {', '.join(allowed)}")
            session.model = model
            add_event(db, session, "notice", {"text": f"Модель змінено: {model}"})
        turn = queue_turn(db, session, prompt, str(body.get("mode") or session.mode), body.get("images"), queue=True,
                          access=profile_for(db, settings(db), session.contour)["access"])
        db.commit()
        return _turn_view(turn)

    def queued_turn(db: Session, session: AgentSession, turn_id: str) -> AgentTurn:
        turn = db.get(AgentTurn, turn_id)
        if turn is None or turn.session_id != session.id:
            raise HTTPException(404, "Повідомлення не знайдено")
        if turn.status != "queued":
            raise HTTPException(409, "Агент уже взяв це повідомлення в роботу")
        return turn

    @api.post("/sessions/{session_id}/turns/{turn_id}/cancel")
    def cancel_queued(session_id: str, turn_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.46.0: a message out of the queue before the agent takes it («Редагувати», «Прибрати»): text, mode and pictures back."""
        session = get_session(db, session_id)
        back = take_back(db, session, queued_turn(db, session, turn_id))
        refresh_status(db, session)
        db.commit()
        return back

    @api.post("/sessions/{session_id}/turns/{turn_id}/now")
    def send_now(session_id: str, turn_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.46.0: «Надіслати зараз» - the running turn is interrupted and this queued message goes first, as in Claude."""
        session = get_session(db, session_id)
        turn = queued_turn(db, session, turn_id)
        first = db.scalar(select(func.min(AgentTurn.created_at)).where(AgentTurn.session_id == session.id, AgentTurn.status == "queued"))
        if first is not None and first < turn.created_at:
            turn.created_at = first - timedelta(milliseconds=1)
        interrupted = 0
        for running in db.scalars(select(AgentTurn).where(AgentTurn.session_id == session.id, AgentTurn.status == "running")):
            deny_pending(db, running.id, "Зупинено: людина надіслала повідомлення з черги")
            running.stop_requested = True
            interrupted += 1
        add_event(db, session, "queue", {"action": "now", "turn_id": turn.id, "interrupted": interrupted}, turn.id)
        if interrupted:
            add_event(db, session, "status", {"status": "stop_requested"})
        refresh_status(db, session)
        db.commit()
        return _turn_view(turn)

    @api.get("/sessions/{session_id}/images/{image_id}")
    def image(session_id: str, image_id: str, db: Session = Depends(get_db)) -> FileResponse:
        """1.31.0: a picture of a person's message (the conversation shows it, a click opens it whole)."""
        session = get_session(db, session_id)
        found = pics.path(session.id, image_id)
        if found is None:
            raise HTTPException(404, "Картинки немає")
        return FileResponse(found, media_type=pics.media_of(found), headers={"Cache-Control": "private, max-age=86400"})

    @api.post("/sessions/{session_id}/stop")
    def stop(session_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        session = get_session(db, session_id)
        stopped, restored = 0, []
        for turn in db.scalars(select(AgentTurn).where(AgentTurn.session_id == session.id, AgentTurn.status.in_(ACTIVE))
                               .order_by(AgentTurn.created_at)):
            deny_pending(db, turn.id, "Зупинено людиною")
            asked = first_user_event(db, turn.id) if turn.status == "queued" else None
            if asked is not None and (asked.data or {}).get("queued"):
                restored.append(take_back(db, session, turn))  # 1.46.0: as in Claude - the queue goes back to the field
            elif turn.status == "queued":
                turn.status, turn.finished_at = "stopped", _now()
            else:
                turn.stop_requested = True
            stopped += 1
        if not stopped:
            raise HTTPException(409, "Агент нічого не виконує")
        add_event(db, session, "status", {"status": "stop_requested"})
        refresh_status(db, session)
        db.commit()
        return {**_session_view(session), "restored": restored}

    @api.post("/sessions/{session_id}/fork")
    def fork(session_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """A new session that starts from this one's conversation (SDK fork); the original stays as it was."""
        parent = get_session(db, session_id)
        prompt = _text(body.get("prompt"), 50000)
        if not prompt and not body.get("images"):
            raise HTTPException(422, "Напишіть, що має зробити агент у новій гілці розмови")
        if not parent.sdk_session_id:
            raise HTTPException(409, "У сесії ще немає розмови агента, яку можна розгалузити")
        contour = _text(body.get("contour"), 80) or parent.contour
        access = profile_for(db, settings(db), contour)["access"]
        child = AgentSession(task_id=parent.task_id, task_url=parent.task_url, context=parent.context, contour=contour,
                             title=_text(body.get("title"), 300) or f"{parent.title} (гілка)", model=_text(body.get("model"), 80) or parent.model,
                             connection=parent.connection, effort=str(body.get("effort") or parent.effort or ""),
                             mode=str(body.get("mode") or parent.mode), sdk_session_id=parent.sdk_session_id,
                             parent_id=parent.id, fork_pending=True, status="queued")
        db.add(child)
        db.flush()
        add_event(db, child, "notice", {"text": f"Гілка сесії «{parent.title}»", "parent_id": parent.id})
        queue_turn(db, child, prompt, child.mode, body.get("images"), access=access)
        db.commit()
        return _session_view(child)

    @api.post("/sessions/{session_id}/archive")
    def archive(session_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        session = get_session(db, session_id)
        flag = bool(body.get("archived", True))
        if flag:
            # 0.14.0 (вимога користувача 30.11): to the archive - only the stage «Архівування» (plugin «Хуки задач»);
            # here a session only comes back from the archive
            raise HTTPException(409, "Сесію архівує лише стадія «Архівування» (панель «Стадії», після закриття задачі)")
        session.archived = flag
        db.commit()
        return _session_view(session)

    @api.post("/approvals/{approval_id}")
    def decide(approval_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        item = db.get(AgentApproval, approval_id)
        if item is None:
            raise HTTPException(404, "Запит на схвалення не знайдено")
        if item.status != "pending":
            raise HTTPException(409, f"Уже вирішено: {item.status}")
        decision = body.get("decision")
        if decision not in ("allow", "deny"):
            raise HTTPException(422, "decision: allow або deny")
        mode_after = body.get("mode_after") if body.get("mode_after") in ("default", "acceptEdits") else None
        answers, response = None, None
        if item.tool == "AskUserQuestion" and decision == "allow":
            # 0.2.2: the person's answers to the agent's questions; they reach Claude Code as the tool's input.
            # Checked before anything changes: a refused answer leaves the question open.
            try:
                answers, response = logic.question_answers(item.input, body.get("answers"), body.get("response"))
            except ValueError as error:
                raise HTTPException(422, str(error)) from None
        session = db.get(AgentSession, item.session_id)
        remembered = None
        if isinstance(body.get("remember"), dict):
            # 1.16.0: «Дозволити й запам'ятати» - the answer becomes a rule of the permission engine for next time
            try:
                rule_data = policy_store.clean_rule({"contour": session.contour if session else "*", "priority": 100,
                                                     **body["remember"], "decision": decision})
            except (ValueError, TypeError) as error:
                raise HTTPException(422, f"Правило: {error}") from None
            remembered = AgentRule(**rule_data, source="person")
            db.add(remembered)
            db.flush()
        item.status, item.decided_at = decision, _now()
        item.message = _text(body.get("message"), 4000) or None
        item.mode_after = mode_after if decision == "allow" else None
        if answers is not None:
            item.input = {**(item.input or {}), "answers": answers, **({"response": response} if response else {})}
        policy_store.record(db, item.tool, policy_store.subject(item.tool, item.input), {
            "decision": decision, "layer": "людина", "reason": item.message or ("запам'ятано правилом" if remembered else "рішення людини"),
            "rule_id": remembered.id if remembered else None, "steps": (item.policy or {}).get("steps") or []},
            contour=session.contour if session else "", session_id=item.session_id, turn_id=item.turn_id)
        if session is not None:
            if mode_after:
                session.mode = mode_after
            add_event(db, session, "approval", {"id": item.id, "tool": item.tool, "decision": decision,
                                                "message": item.message, "mode_after": item.mode_after,
                                                **({"answers": answers} if answers else {}),
                                                **({"response": response} if response else {})}, item.turn_id)
            refresh_status(db, session)
        granted, released = None, 0
        scope = body.get("grant")
        if scope in ("turn", "task") and decision == "allow" and session is not None and _approval_view(item)["grantable"]:
            granted, released = grant_all(db, session, item, scope)
        db.commit()
        return {**_approval_view(item), "rule": policy_store.rule_view(remembered) if remembered else None,
                "grant": granted, "released": released}

    def grant_all(db: Session, session: AgentSession, item: AgentApproval, scope: str) -> tuple[dict[str, Any], int]:
        """1.63.0: «Дозволити все в цьому запиті / для задачі»: the grant, and the other calls of the same request (or
        task) already waiting for a person and covered by it are allowed at once."""
        put_grant(db, grant_key(scope, session, item.turn_id) or "", {"scope": scope, "session_id": session.id, "turn_id": item.turn_id,
                                                                      "task_id": session.task_id, "approval_id": item.id})
        grant = grants_of(db, session, [item.turn_id])
        title = next((one["title"] for one in grant if one["scope"] == scope), GRANT_TITLES[scope])
        add_event(db, session, "notice", {"text": f"Дозвіл людини: {title} - агент не питатиме дозволу (крім питань, плану, "
                                                  "оновлення бази й небезпечних дій EDT)"}, item.turn_id)
        if scope == "turn":
            query = select(AgentApproval).where(AgentApproval.turn_id == item.turn_id)
        elif session.task_id:
            query = select(AgentApproval).join(AgentSession, AgentSession.id == AgentApproval.session_id).where(AgentSession.task_id == session.task_id)
        else:
            query = select(AgentApproval).where(AgentApproval.session_id == session.id)
        released = 0
        touched: dict[str, AgentSession] = {}
        for other in db.scalars(query.where(AgentApproval.status == "pending", AgentApproval.id != item.id)).all():
            if not _approval_view(other)["grantable"]:
                continue
            other.status, other.decided_at, other.message = "allow", _now(), None
            owner = touched.get(other.session_id) or db.get(AgentSession, other.session_id)
            policy_store.record(db, other.tool, policy_store.subject(other.tool, other.input), {
                "decision": "allow", "layer": "дозвіл людини", "reason": f"Дозвіл людини: {title}", "rule_id": None,
                "steps": (other.policy or {}).get("steps") or []}, contour=owner.contour if owner else "", session_id=other.session_id,
                turn_id=other.turn_id)
            if owner is not None:
                touched[owner.id] = owner
                add_event(db, owner, "approval", {"id": other.id, "tool": other.tool, "decision": "allow", "message": None,
                                                  "mode_after": None, "grant": scope}, other.turn_id)
            released += 1
        for owner in touched.values():
            refresh_status(db, owner)
        return {"scope": scope, "title": title}, released

    @api.delete("/sessions/{session_id}/grants/{scope}")
    def revoke_grant(session_id: str, scope: str, turn_id: str = "", db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.63.0: the person takes back «усі операції» of the request (``turn_id``) or of the task."""
        session = get_session(db, session_id)
        if scope not in ("turn", "task"):
            raise HTTPException(422, "scope: turn або task")
        if scope == "turn" and not turn_id:
            raise HTTPException(422, "turn_id: запит, дозвіл якого скасувати")
        if not drop_grant(db, grant_key(scope, session, turn_id)):
            raise HTTPException(404, "Такого дозволу немає")
        add_event(db, session, "notice", {"text": "Дозвіл людини на всі операції скасовано: агент знову питатиме"}, turn_id or None)
        db.commit()
        return {"revoked": scope}

    # ---------------------------------------------------------- permission engine (1.16.0): rules, a check, the audit

    @api.get("/policy/rules")
    def policy_rules(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        if policy_store.ensure_seeds(db):
            db.commit()
        rows = db.scalars(select(AgentRule).order_by(AgentRule.priority.desc(), AgentRule.kind, AgentRule.title))
        return [policy_store.rule_view(row) for row in rows]

    @api.post("/policy/rules")
    def policy_add(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        try:
            data = policy_store.clean_rule(body)
        except (ValueError, TypeError) as error:
            raise HTTPException(422, str(error)) from None
        row = AgentRule(**data, source="person")
        db.add(row)
        db.commit()
        return policy_store.rule_view(row)

    @api.put("/policy/rules/{rule_id}")
    def policy_save(rule_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        row = db.get(AgentRule, rule_id)
        if row is None:
            raise HTTPException(404, "Правило не знайдено")
        try:
            data = policy_store.clean_rule({**policy_store.rule_view(row), **body})
        except (ValueError, TypeError) as error:
            raise HTTPException(422, str(error)) from None
        for key, value in data.items():
            setattr(row, key, value)
        row.updated_at = _now()
        db.commit()
        return policy_store.rule_view(row)

    @api.delete("/policy/rules/{rule_id}")
    def policy_delete(rule_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        row = db.get(AgentRule, rule_id)
        if row is None:
            raise HTTPException(404, "Правило не знайдено")
        db.delete(row)
        db.commit()
        return {"deleted": rule_id}

    @api.post("/policy/rules/seed")
    def policy_seed(db: Session = Depends(get_db)) -> dict[str, Any]:
        added = policy_store.ensure_seeds(db, force=True)
        db.commit()
        return {"added": added}

    @api.post("/policy/check")
    def policy_check(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """What the engine would decide on a call, without the audit: for trying rules in the UI."""
        tool = str(body.get("tool") or "Bash")
        tool_input = body.get("input") if isinstance(body.get("input"), dict) else {"command": str(body.get("command") or "")}
        values = settings(db)
        profile = profile_for(db, values, str(body.get("contour") or "dev"))
        work = str(body.get("work_dir") or "") or None
        if not work and (body.get("task_id") or body.get("session_id")):
            work = logic.work_dir(values.get("task_root"), {"task_id": body.get("task_id"), "id": str(body.get("session_id") or "")})
        result = policy_store.decide(db, values, profile, tool, tool_input, cwd=str(body.get("cwd") or values.get("cwd") or "") or None, log=False,
                                     work_dir=work)
        db.commit()
        return result

    @api.get("/policy/decisions")
    def policy_decisions(limit: int = 200, decision: str | None = None, session: str | None = None, rule: str | None = None,
                         db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        query = select(AgentDecision).order_by(AgentDecision.id.desc()).limit(max(1, min(limit, 1000)))
        if decision:
            query = query.where(AgentDecision.decision == decision)
        if session:
            query = query.where(AgentDecision.session_id == session)
        if rule:
            query = query.where(AgentDecision.rule_id == rule)
        return [policy_store.decision_view(row) for row in db.scalars(query)]

    # ---------------------------------------------------------- for the runner on the host (token of an Aftertime agent)

    @api.post("/runner/hello")
    def hello(body: dict[str, Any], db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        running = {str(item) for item in body.get("running") or []}
        for turn in db.scalars(select(AgentTurn).where(AgentTurn.status == "running", AgentTurn.runner == agent.name)):
            if turn.id not in running:
                finish_turn(db, turn, {"status": "error", "error": "Ранер перезапущено, повідомлення перервано"})
        engines = body.get("engines") if isinstance(body.get("engines"), dict) else {"claude": body.get("sdk_version")} if body.get("sdk_version") else {}
        data = {"runner": agent.name, "host": _text(body.get("host"), 200), "sdk_version": _text(body.get("sdk_version"), 40),
                "cli_version": _text(body.get("cli_version"), 80), "cli_path": _text(body.get("cli_path"), 300),
                "bundled_cli": _text(body.get("bundled_cli"), 80), "python": _text(body.get("python"), 40),
                "runner_version": _text(body.get("version"), 40), "slots": body.get("slots"), "active": sorted(running),
                "sdk_error": _text(body.get("sdk_error"), 500) or None, "env_api_key": bool(body.get("env_api_key")),
                "os_user": _text(body.get("os_user"), 120), "claude_config_dir": _text(body.get("claude_config_dir"), 300),
                "claude_login": bool(body.get("claude_login")), "claude_auth": _text(body.get("claude_auth"), 40) or None,
                # 1.28.0: the accounts - of the runner user and of the account folders of the connections
                "claude_email": _text(body.get("claude_email"), 200) or None, "claude_plan": _text(body.get("claude_plan"), 40) or None,
                "claude_logins": {_text(key, 400): {"login": bool((value or {}).get("login")), "email": _text((value or {}).get("email"), 200) or None,
                                                    "plan": _text((value or {}).get("plan"), 40) or None, "missing": bool((value or {}).get("missing"))}
                                  for key, value in list((body.get("claude_logins") or {}).items())[:20] if isinstance(value, dict)},
                "home": _text(body.get("home"), 300),
                "engines": {str(key)[:20]: str(value or "")[:60] for key, value in engines.items()}}
        key = RUNNER_PREFIX + agent.name
        row = db.get(CenterSnapshot, key)
        if row is None:
            db.add(CenterSnapshot(id=key, data=data, received_at=_now()))
        else:
            row.data, row.received_at = data, _now()
        expire_approvals(db, float(settings(db).get("approval_timeout_min") or 60))
        db.commit()
        values = settings(db)
        # 1.28.0: the account folders of the connections - the runner reports who is signed in to each of them
        dirs = sorted({str(item.get("config_dir")) for item in load_connections(db)["items"] if item.get("config_dir")})
        return {"max_parallel": int(values.get("max_parallel") or 2), "config_dirs": dirs}

    @api.post("/runner/claim")
    def claim(db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any] | None:
        values = settings(db)
        row = db.get(CenterSnapshot, RUNNER_PREFIX + agent.name)
        turn = claim_turn(db, agent.name, values, dict(row.data or {}) if row else None)
        if turn is None:
            db.commit()
            return None
        session = db.get(AgentSession, turn.session_id)
        title, _ = contour_info(db, session.contour)
        profile = profile_for(db, values, session.contour)
        conn = find_connection(db, session.connection)
        env, _ = conns.environment(conn, connection_secrets(db, conn["id"]))
        session_data = {"id": session.id, "task_id": session.task_id, "task_url": session.task_url, "title": session.title, "context": session.context}
        work = logic.work_dir(values.get("task_root"), session_data)
        if work:
            env = {**env, "TEMP": work, "TMP": work}
        # 1.65.0: with the sign-in required the agent's curl to the hooks of its session needs this token
        from app.auth import session_token  # noqa: PLC0415
        env = {**env, "AFTERTIME_SESSION_TOKEN": session_token(session.id)}
        add_event(db, session, "notice", {"text": f"Підключення «{conn['title']}» · модель {session.model or 'типова'}"
                                                  + (f" · effort {session.effort}" if session.effort else "")}, turn.id)
        db.commit()
        sources = [part for part in re.split(r"[\s,;]+", str(values.get("setting_sources") or "")) if part in ("user", "project", "local")]
        asked = db.scalar(select(AgentEvent).where(AgentEvent.turn_id == turn.id, AgentEvent.kind == "user").order_by(AgentEvent.seq).limit(1))
        turn_images = pics.for_runner(session.id, list(((asked.data or {}) if asked else {}).get("images") or []))
        # 1.39.0: files of other plugins (extension point agent_files), e.g. the attachments of the Bitrix24 task;
        # the runner keeps them in <task folder>\attachments, the system prompt names them
        task_files = hooks.agent_files(db, {**session_data, "contour": session.contour}) if work else []
        extra = hooks.agent_prompt(db, {**session_data, "contour": session.contour}, profile)
        if task_files:
            extra = [logic.files_paragraph(task_files, work), *extra]
        return {
            # 1.109.0: a contour that became writable after the message was queued does not run it without approvals
            "turn_id": turn.id, "session_id": session.id, "prompt": turn.prompt,
            "mode": "default" if logic.mode_error(turn.mode, profile.get("access") or "read") else turn.mode,
            "model": session.model or conn.get("default_model") or None, "resume": session.sdk_session_id, "fork": session.fork_pending,
            "cwd": values.get("cwd"), "setting_sources": sources, "profile": profile,
            # 1.20.0: paragraphs of other plugins (extension point agent_prompt), e.g. the mockups of the task
            "system_append": logic.system_append(session_data, title, profile, work, extra),
            "work_dir": work,
            "files": task_files,  # 1.39.0: {name, size, data (base64)} - copies into <work_dir>\attachments
            "images": turn_images,  # 1.31.0: base64 pictures of the message - image blocks of the prompt
            "max_turns": int(values.get("max_turns") or 80),
            "approval_timeout_s": int(float(values.get("approval_timeout_min") or 60) * 60),
            "connection": {key: conn.get(key) for key in ("id", "title", "engine", "auth", "fallback_model", "thinking",
                                                          "max_budget_usd", "cli_path", "command", "trusted")},
            "effort": session.effort or None,
            "env": env,
        }

    def runner_turn(db: Session, turn_id: str, agent: LabAgent) -> AgentTurn:
        turn = db.get(AgentTurn, turn_id)
        if turn is None or turn.runner != agent.name:
            raise HTTPException(404, "Повідомлення не знайдено або його виконує інший ранер")
        return turn

    @api.post("/runner/turns/{turn_id}/events")
    def events(turn_id: str, body: dict[str, Any], db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        turn = runner_turn(db, turn_id, agent)
        session = db.get(AgentSession, turn.session_id)
        for item in (body.get("events") or [])[:500]:
            kind = _text(item.get("kind"), 30) or "system"
            at = None
            if item.get("at"):
                try:
                    at = datetime.fromisoformat(str(item["at"]).replace("Z", "+00:00"))
                except ValueError:
                    at = None
            data = item.get("data") if isinstance(item.get("data"), dict) else {"value": item.get("data")}
            add_event(db, session, kind, data, turn.id, at)
            if kind == "tool_result" and turn.lock and data.get("tool_use_id"):
                release_call_lock(db, session, turn, str(data["tool_use_id"]), settings(db))
            if kind == "limit":  # 1.22.0: rate_limit_event of Claude Code - the latest per connection
                row = db.get(CenterSnapshot, lim.snapshot_id(session.connection or ""))
                merged = lim.merge_limit(dict(row.data or {}) if row else None, data, session.id, _now())
                if row is None:
                    db.add(CenterSnapshot(id=lim.snapshot_id(session.connection or ""), data=merged))
                else:
                    row.data = merged
        if body.get("sdk_session_id"):
            session.sdk_session_id, session.fork_pending = _text(body["sdk_session_id"], 80), False
        if turn.status == "running":
            refresh_status(db, session)
        db.commit()
        return {"stop": turn.stop_requested or turn.status != "running"}

    @api.post("/runner/turns/{turn_id}/approvals")
    def ask(turn_id: str, body: dict[str, Any], db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        turn = runner_turn(db, turn_id, agent)
        if turn.status != "running" or turn.stop_requested:
            return {"id": None, "status": "deny", "message": "Повідомлення зупинено", "stop": True}
        item = AgentApproval(session_id=turn.session_id, turn_id=turn.id, tool=_text(body.get("tool"), 200),
                             tool_use_id=_text(body.get("tool_use_id"), 80) or None,
                             input=logic.clip(body.get("input") if isinstance(body.get("input"), dict) else {"value": body.get("input")}),
                             description=_text(body.get("description"), 2000) or None,
                             policy=logic.clip(body.get("policy")) if isinstance(body.get("policy"), dict) else None)
        db.add(item)
        db.flush()
        session = db.get(AgentSession, turn.session_id)
        add_event(db, session, "approval_request", {"id": item.id, "tool": item.tool, "tool_use_id": item.tool_use_id}, turn.id)
        refresh_status(db, session)
        db.commit()
        return {"id": item.id, "status": "pending"}

    @api.post("/runner/turns/{turn_id}/decide")
    def runner_decide(turn_id: str, body: dict[str, Any], db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        """1.16.0: the permission engine decides a call before a person is asked (``allow``/``deny``/``ask``)."""
        turn = runner_turn(db, turn_id, agent)
        session = db.get(AgentSession, turn.session_id)
        values = settings(db)
        profile = profile_for(db, values, session.contour if session else "dev")
        tool = _text(body.get("tool"), 200)
        if logic.lock_call(profile, tool):  # 1.28.0: one session at a time for calls that touch everybody
            holder = db.scalars(select(AgentTurn).where(AgentTurn.status == "running", AgentTurn.lock == profile["lock"],
                                                        AgentTurn.id != turn.id)).first()
            if holder is not None:
                other = db.get(AgentSession, holder.session_id)
                reason = (f"ресурс {profile['lock']} зайнятий: такий виклик зараз виконує сесія «{other.title if other else holder.session_id}». "
                          "Зроби іншу частину роботи й повтори виклик пізніше")
                add_event(db, session, "policy", {"tool": tool, "decision": "deny", "layer": "lock", "reason": reason}, turn.id)
                db.commit()
                return {"decision": "deny", "layer": "lock", "reason": reason, "rule_id": None, "rule": None, "steps": [], "suggest": None, "analysis": None}
            turn.lock = profile["lock"]
        if session is not None:  # 1.32.0: a plugin decides first (hooks: the update of the infobase goes through Aftertime)
            own = hooks.agent_policy(db, hook_session(session), tool, body.get("input"))
            if own is not None:
                if own["decision"] == "deny" and logic.lock_call(profile, tool):
                    turn.lock = None
                reason = _text(own.get("reason"), 2000) or f"рішення плагіна {own['plugin']}"
                layer = f"плагін {own['plugin']}"
                # 1.45.0: the plugin asks a person - a rule saved earlier («Дозволити й запам'ятати») answers for every task
                hook_id = str(own.get("hook") or "")
                rule = policy_store.remembered(db, profile, hook_id) if own["decision"] == "ask" and hook_id else None
                if rule is not None:
                    steps = [policy.step(layer, tool, "ask", reason), policy.step("правило", tool, rule["decision"], f"хук {hook_id}", rule)]
                    result = {"decision": rule["decision"], "layer": "правило", "reason": f"{reason}; вирішено правилом «{rule['title']}»",
                              "rule_id": rule["id"], "rule": rule["title"], "steps": steps}
                    if rule["decision"] == "deny" and logic.lock_call(profile, tool):
                        turn.lock = None
                    policy_store.record(db, tool, policy_store.subject(tool, body.get("input")), result, contour=profile.get("contour") or "",
                                        session_id=turn.session_id, turn_id=turn.id)
                    add_event(db, session, "policy", {"tool": tool, "decision": result["decision"], "layer": "правило", "reason": result["reason"]}, turn.id)
                    db.commit()
                    return {**result, "suggest": None, "analysis": None}
                add_event(db, session, "policy", {"tool": tool, "decision": own["decision"], "layer": layer, "reason": reason}, turn.id)
                db.commit()
                suggest = [{**draft, "decision": "allow", "priority": 100} for draft in own.get("suggest") or [] if isinstance(draft, dict)]
                return {"decision": own["decision"], "layer": layer, "reason": reason, "rule_id": None, "rule": None,
                        "steps": [policy.step(layer, tool, own["decision"], reason)], "suggest": suggest or None, "analysis": None}
        files = {str(path): str(text)[:policy.MAX_SCRIPT] for path, text in (body.get("files") or {}).items()} if isinstance(body.get("files"), dict) else None
        work =logic.work_dir(values.get("task_root"), {"id": session.id, "task_id": session.task_id}) if session else None
        result = policy_store.decide(db, values, profile, _text(body.get("tool"), 200), body.get("input"), cwd=body.get("cwd") or None,
                                     files=files, temp=[str(item) for item in body.get("temp") or []], session_id=turn.session_id, turn_id=turn.id,
                                     work_dir=work, grant=grant_for(db, session, turn.id))
        if result.get("decision") == "deny" and logic.lock_call(profile, tool):
            turn.lock = None
        db.commit()
        return {key: result[key] for key in ("decision", "layer", "reason", "rule_id", "rule", "steps", "suggest", "analysis")}

    @api.get("/runner/approvals/{approval_id}")
    def approval_state(approval_id: str, db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        item = db.get(AgentApproval, approval_id)
        if item is None:
            raise HTTPException(404, "Запит на схвалення не знайдено")
        turn = runner_turn(db, item.turn_id, agent)
        expire_approvals(db, float(settings(db).get("approval_timeout_min") or 60))
        db.commit()
        return {"id": item.id, "status": item.status, "message": item.message, "mode_after": item.mode_after,
                "answers": (item.input or {}).get("answers") if item.tool == "AskUserQuestion" else None,
                "response": (item.input or {}).get("response") if item.tool == "AskUserQuestion" else None,
                "stop": turn.stop_requested or turn.status != "running"}

    @api.post("/runner/turns/{turn_id}/finish")
    def finish(turn_id: str, body: dict[str, Any], db: Session = Depends(get_db), agent: LabAgent = Depends(require_agent)) -> dict[str, Any]:
        turn = runner_turn(db, turn_id, agent)
        if turn.status != "running":
            return _turn_view(turn)
        finish_turn(db, turn, body, settings(db))
        db.commit()
        return _turn_view(turn)

    return api
