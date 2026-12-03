"""Rules and the audit of the permission engine (Aftertime 1.16.0) in the database; the engine itself is ``policy.py``."""

from __future__ import annotations

import ntpath

import json
import random
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models import CenterSnapshot

from . import logic, policy
from .models import AgentDecision, AgentRule

SCRATCH_KEY = "agents-policy-scratch"  # the TEMP folders the runners reported: a check in the UI uses them too
KEEP_DAYS = 60
FIELDS = ("title", "contour", "tool", "kind", "pattern", "decision", "priority", "enabled", "note", "tests")


def _now() -> datetime:
    return datetime.now(UTC)


def rule_view(rule: AgentRule) -> dict[str, Any]:
    return {"id": rule.id, "title": rule.title, "contour": rule.contour, "tool": rule.tool, "kind": rule.kind, "pattern": rule.pattern,
            "decision": rule.decision, "priority": rule.priority, "enabled": rule.enabled, "note": rule.note, "tests": rule.tests or {},
            "source": rule.source, "seed_key": rule.seed_key, "hits": rule.hits, "last_hit_at": rule.last_hit_at,
            "created_at": rule.created_at, "updated_at": rule.updated_at}


def ensure_seeds(db: Session, force: bool = False) -> int:
    """The default rules: on the first use (no rules at all) or on request (``force``: only the missing ones)."""
    if not force and db.scalar(select(func.count()).select_from(AgentRule)):
        return 0
    present = set(db.scalars(select(AgentRule.seed_key).where(AgentRule.seed_key.is_not(None))))
    added = 0
    for seed in policy.SEEDS:
        if seed["seed_key"] in present:
            continue
        values = {key: seed[key] for key in FIELDS if key in seed}
        values.setdefault("contour", "*")
        values.setdefault("tests", {})
        db.add(AgentRule(**values, seed_key=seed["seed_key"], source="seed"))
        added += 1
    db.flush()
    return added


def clean_rule(body: dict[str, Any]) -> dict[str, Any]:
    """A rule from the UI checked by the engine (its own examples too); ``ValueError`` with every problem."""
    data = {
        "title": str(body.get("title") or "").strip()[:200],
        "contour": str(body.get("contour") or "*").strip()[:80] or "*",
        "tool": str(body.get("tool") or "").strip()[:400],
        "kind": str(body.get("kind") or "").strip(),
        "pattern": str(body.get("pattern") or "").strip(),
        "decision": str(body.get("decision") or "").strip(),
        "priority": int(body.get("priority") if body.get("priority") not in (None, "") else 100),
        "enabled": bool(body.get("enabled", True)),
        "note": (str(body.get("note")).strip() or None) if body.get("note") else None,
        "tests": {key: [str(item) for item in ((body.get("tests") or {}).get(key) or []) if str(item).strip()] for key in ("match", "not_match")},
    }
    if not data["title"]:
        data["title"] = f"{data['kind']}: {(policy.lines(data['pattern']) or [data['tool']])[0]}"[:200]
    problems = policy.validate_rule(data)
    if problems:
        raise ValueError("; ".join(problems))
    return data


def scratch_roots(db: Session, settings: dict[str, Any], reported: list[str] | None = None) -> list[str]:
    """Folders an agent may write to without asking: the plugin setting and the TEMP of the runners."""
    row = db.get(CenterSnapshot, SCRATCH_KEY)
    known = list((row.data or {}).get("roots") or []) if row else []
    fresh = [str(item) for item in reported or [] if item]
    if fresh and any(item not in known for item in fresh):
        known = sorted(set(known) | set(fresh))[:20]
        if row is None:
            db.add(CenterSnapshot(id=SCRATCH_KEY, data={"roots": known}, received_at=_now()))
        else:
            row.data, row.received_at = {"roots": known}, _now()
    # 1.28.0: the TEMP of each runner user by its long name (%LOCALAPPDATA%\Temp next to the runner folder): the runner
    # reported the short one (C:\Users\KONSTI~1.KOV\...), an agent writes by the long one - the paths did not meet
    for runner in db.scalars(select(CenterSnapshot).where(CenterSnapshot.id.like("agents-runner:%"))).all():
        home = str((runner.data or {}).get("home") or "")
        if home and "~" not in home:
            known.append(ntpath.join(ntpath.dirname(home.rstrip("\\/")), "Temp"))
    return logic.lines(settings.get("scratch_roots")) + list(dict.fromkeys(known))


def decide(db: Session, settings: dict[str, Any], profile: dict[str, Any], tool: str, tool_input: Any, *, cwd: str | None = None,
           files: dict[str, str] | None = None, temp: list[str] | None = None, session_id: str | None = None,
           turn_id: str | None = None, log: bool = True, work_dir: str | None = None,
           grant: dict[str, Any] | None = None) -> dict[str, Any]:
    """Decides one call with the stored rules and the contour profile; logs it and counts the rules that decided.

    ``grant`` (1.63.0): a person allowed everything for the request or the task - a call the engine asks about goes
    through (``policy.grant_covers``), a denial stays a denial."""
    ensure_seeds(db)
    rules = [rule_view(rule) for rule in db.scalars(select(AgentRule).where(AgentRule.enabled.is_(True)))]
    # the plugin setting «Схвалювати без питання» keeps working as a rule of its own
    rules += [{"id": None, "title": "Налаштування: «Схвалювати без питання»", "contour": "*", "tool": pattern, "kind": "tool",
               "pattern": "", "decision": "allow", "priority": 5, "enabled": True} for pattern in profile.get("auto_allow") or []]
    result = policy.decide(tool, tool_input, profile.get("contour") or "", profile.get("access") or "read", rules, profile=profile,
                           # 1.28.0: universal - the task folder AND the TEMP of the runners AND the whole root of the task
                           # folders (before, a session with a task lost the TEMP: «Temp\b26089» asked every time)
                           scratch=list(dict.fromkeys(([work_dir] if work_dir else []) + scratch_roots(db, settings, temp)
                                                      + ([str(settings["task_root"])] if settings.get("task_root") else []))),
                           cwd=cwd, files=files)
    if grant and result["decision"] == "ask" and policy.grant_covers(tool):
        reason = f"{grant.get('title') or 'дозвіл людини на всі операції'}"
        result = {**result, "decision": "allow", "layer": "дозвіл людини", "reason": reason, "rule_id": None, "rule": None,
                  "steps": result["steps"] + [policy.step("дозвіл людини", tool, "allow", reason)], "suggest": []}
    if log:
        used = {item["rule_id"] for item in result["steps"] if item.get("rule_id")}
        if used:
            db.execute(update(AgentRule).where(AgentRule.id.in_(used)).values(hits=AgentRule.hits + 1, last_hit_at=_now()))
        record(db, tool, subject(tool, tool_input), result, contour=profile.get("contour") or "", session_id=session_id, turn_id=turn_id)
    return result


def remembered(db: Session, profile: dict[str, Any], hook_id: str) -> dict[str, Any] | None:
    """1.45.0 (вимога користувача 30.11): a plugin asks a person about a hook of a task - a rule of kind «хук задачі» a
    person saved earlier answers instead, for every task, session and parameter. Only such rules: a general rule like
    «Команда curl» must not silence a hook that asks on purpose."""
    ensure_seeds(db)
    rules = [rule_view(rule) for rule in db.scalars(select(AgentRule).where(AgentRule.enabled.is_(True), AgentRule.kind == "hook"))]
    contour, access = profile.get("contour") or "", profile.get("access") or "read"
    rule = policy.best(rule for rule in rules if policy.applies(rule, contour, access) and policy.hook_matches(rule, hook_id))
    if rule is None or rule["decision"] == "ask":
        return None
    db.execute(update(AgentRule).where(AgentRule.id == rule["id"]).values(hits=AgentRule.hits + 1, last_hit_at=_now()))
    return rule


def subject(tool: str, tool_input: Any) -> str:
    data = tool_input if isinstance(tool_input, dict) else {}
    for key in ("command", "file_path", "notebook_path", "url", "pattern", "query"):
        if data.get(key):
            return str(data[key])[:4000]
    return json.dumps(data, ensure_ascii=False, default=str)[:4000]


def record(db: Session, tool: str, text: str, result: dict[str, Any], *, contour: str, session_id: str | None, turn_id: str | None) -> None:
    db.add(AgentDecision(session_id=session_id, turn_id=turn_id, contour=contour, tool=tool[:200], subject=text,
                         decision=result["decision"], layer=str(result.get("layer") or "")[:40], reason=str(result.get("reason") or "")[:2000],
                         rule_id=result.get("rule_id"), steps=logic.clip(result.get("steps") or [])))
    if random.random() < 0.02:  # the audit keeps two months
        db.execute(delete(AgentDecision).where(AgentDecision.at < _now() - timedelta(days=KEEP_DAYS)))


def decision_view(row: AgentDecision) -> dict[str, Any]:
    return {"id": row.id, "at": row.at, "session_id": row.session_id, "turn_id": row.turn_id, "contour": row.contour, "tool": row.tool,
            "subject": row.subject, "decision": row.decision, "layer": row.layer, "reason": row.reason, "rule_id": row.rule_id, "steps": row.steps}
