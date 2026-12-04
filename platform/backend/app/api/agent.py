"""The agent API: a machine under test reports its test runs to Aftertime (ski_hire/DEV/env_ai_dev#34).

The agent (``platform/agent``) runs where the tests run (the VM, the host of the web tests). It keeps its clock in step
with ``GET /agent/time`` and sends every executed step as it happens; Aftertime derives the run's phases (BPMN), its
timeline (video replay) and the statuses of its scenario lines from these events.

Writes of the agent need ``Authorization: Bearer <token>`` of an agent created in Aftertime (``POST /lab/agents``; the
token is shown once and kept only as a hash).
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import LabAgent, LabE2eRun, LabStepEvent, LabTestScenario
from app.services import step_events

router = APIRouter(prefix="/api/v1", tags=["agent"])

MAX_EVENTS = 500
FINISHED = {"passed", "failed", "stopped", "error"}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def require_agent(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> LabAgent:
    """The agent of a machine under test (1.106.0: not the runner of the AI agents)."""
    agent = agent_by_token(authorization, db)
    if agent.kind == "runner":
        raise HTTPException(403, "Токен ранера агентів ШІ не діє для адрес агента машини")
    return agent


def require_runner(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> LabAgent:
    """1.106.0: the runner of the AI agents (its claim gives the keys of the connections) - not the agent of a VM."""
    agent = agent_by_token(authorization, db)
    if agent.kind == "vm":
        raise HTTPException(403, "Токен агента машини не діє для адрес ранера агентів ШІ")
    return agent


def agent_by_token(authorization: str | None, db: Session) -> LabAgent:
    token = (authorization or "").removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "Потрібен токен агента (Authorization: Bearer ...)")
    agent = db.scalar(select(LabAgent).where(LabAgent.token_hash == _hash(token), LabAgent.revoked_at.is_(None)))
    if not agent:
        raise HTTPException(401, "Токен агента недійсний або відкликаний")
    agent.last_seen = datetime.now(UTC)
    db.commit()
    return agent


# ------------------------------------------------------------------ agents (managed from the Aftertime UI)

def _agent_view(agent: LabAgent) -> dict[str, Any]:
    return {"id": agent.id, "name": agent.name, "machine": agent.machine, "created_at": agent.created_at,
            "last_seen": agent.last_seen, "revoked_at": agent.revoked_at}


@router.get("/lab/agents")
def list_agents(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return [_agent_view(agent) for agent in db.scalars(select(LabAgent).order_by(LabAgent.created_at))]


@router.post("/lab/agents")
def create_agent(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """A new agent; the reply carries its token once (it is stored only as a hash)."""
    name = str(body.get("name") or "").strip()
    if not name or len(name) > 120:
        raise HTTPException(422, "Потрібна назва агента (до 120 символів)")
    if db.scalar(select(LabAgent).where(LabAgent.name == name)):
        raise HTTPException(409, "Агент з такою назвою вже є")
    token = secrets.token_urlsafe(32)
    agent = LabAgent(name=name, token_hash=_hash(token), machine=str(body.get("machine") or "")[:200] or None, kind="vm")
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return {**_agent_view(agent), "token": token}


@router.delete("/lab/agents/{agent_id}")
def revoke_agent(agent_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    agent = db.get(LabAgent, agent_id)
    if not agent:
        raise HTTPException(404, "Агента не знайдено")
    agent.revoked_at = agent.revoked_at or datetime.now(UTC)
    db.commit()
    return _agent_view(agent)


# ------------------------------------------------------------------ the agent itself

@router.get("/agent/time")
def server_time() -> dict[str, Any]:
    """The server clock: the agent keeps its timestamps on it (the clock of the machine under test may be shifted)."""
    now = datetime.now(UTC)
    return {"now": now.isoformat(), "epoch_ms": int(now.timestamp() * 1000)}


def _scenario_of(db: Session, test_id: str, version: int | None) -> LabTestScenario | None:
    query = select(LabTestScenario).where(LabTestScenario.test_id == test_id)
    if version:
        query = query.where(LabTestScenario.version == version)
    return db.scalar(query.order_by(LabTestScenario.version.desc()).limit(1))


@router.get("/agent/gate")
def agent_gate(case: str = "", agent: LabAgent = Depends(require_agent), db: Session = Depends(get_db)) -> dict[str, Any]:
    """env_ai_dev#35: the runner on the agent's machine asks before every test whether the run is paused or stopped."""
    from app.api.e2e import run_gate
    return run_gate(db, case)


@router.get("/agent/case-run")
def case_run(case: str, agent: LabAgent = Depends(require_agent), db: Session = Depends(get_db)) -> dict[str, Any]:
    """The run of a test now going on (opened when the test began): where its step events go.

    The scenario version the stand runs is fixed on the run at the first lookup: line numbers point into it.
    """
    # a run that ended a moment ago still takes the steps the agent had not sent yet (the end of a case comes first)
    recent = datetime.now(UTC) - timedelta(minutes=15)
    runs = db.scalars(select(LabE2eRun).where(LabE2eRun.kind == "binding")
                      .where((LabE2eRun.status == "running") | (LabE2eRun.finished_at >= recent))
                      .order_by(LabE2eRun.created_at.desc()).limit(50))
    run = next((item for item in runs if (item.target or {}).get("case") == case), None)
    if not run:
        raise HTTPException(404, f"Прогону тесту {case} зараз немає")
    target = dict(run.target or {})
    if "scenario_version" not in target:
        scenario = _scenario_of(db, case, None)
        target["scenario_version"] = scenario.version if scenario else None
        target["agent"] = agent.name
        run.target = target
        db.commit()
    return {"id": run.id, "case": case, "scenario_version": target.get("scenario_version")}


def _parse_at(value: Any) -> datetime | None:
    try:
        at = datetime.fromisoformat(str(value))
    except ValueError:
        return None
    return at if at.tzinfo else at.replace(tzinfo=UTC)


def refresh_from_steps(db: Session, run: LabE2eRun) -> None:
    """Phases and phase timeline of a run with step events, derived from the events (overrides any inference)."""
    if not (run.target or {}).get("steps"):
        return
    events = [{"at": row.at, "phase": row.phase, "status": row.status}
              for row in db.scalars(select(LabStepEvent).where(LabStepEvent.run_id == run.id).order_by(LabStepEvent.at, LabStepEvent.seq))]
    outcome = run.status if run.status in FINISHED else None
    states, timeline = step_events.derive(list(run.states or []), events, outcome)
    run.states = states
    run.timeline = step_events.merge_timeline(run.timeline or [], timeline)


@router.post("/agent/runs/{run_id}/steps")
def add_steps(run_id: str, body: dict[str, Any], agent: LabAgent = Depends(require_agent),
              db: Session = Depends(get_db)) -> dict[str, Any]:
    """Step events of a test run (idempotent by ``seq``): ``{"events": [{seq, event, at, line, file, text, status, error, context}]}``."""
    run = db.get(LabE2eRun, run_id)
    if not run:
        raise HTTPException(404, "Прогін не знайдено")
    items = [item for item in body.get("events") or [] if isinstance(item, dict)][:MAX_EVENTS]
    target = dict(run.target or {})
    scenario_row = _scenario_of(db, str(target.get("case") or ""), target.get("scenario_version"))
    scenario = ({"header": scenario_row.header, "scenario": scenario_row.scenario, "blocks": scenario_row.blocks}
                if scenario_row else None)
    known = set(db.scalars(select(LabStepEvent.seq).where(LabStepEvent.run_id == run.id)))
    stored = 0
    for item in items:
        try:
            seq = int(item.get("seq"))
        except (TypeError, ValueError):
            continue
        at = _parse_at(item.get("at"))
        if seq in known or at is None:
            continue
        kind = "start" if item.get("event") == "start" else "end"
        try:
            line = int(item.get("line")) if str(item.get("line") or "").strip() else None
        except ValueError:
            line = None
        block_index, step_index, phase = step_events.locate(scenario, line)
        db.add(LabStepEvent(
            run_id=run.id, seq=seq, event=kind, at=at, status=step_events.normalize_status(kind, item.get("status")),
            line=line, file=str(item.get("file") or "")[:500] or None, text=str(item.get("text") or "")[:2000] or None,
            error=str(item.get("error") or "")[:4000] or None, context=bool(item.get("context")),
            scenario_version=scenario_row.version if scenario_row else None,
            block_index=block_index, step_index=step_index, phase=phase,
        ))
        known.add(seq)
        stored += 1
    if stored:
        if not target.get("steps"):
            target["steps"] = True
            run.target = target
        db.flush()
        refresh_from_steps(db, run)
    db.commit()
    return {"stored": stored, "states": run.states}


@router.get("/lab/e2e-runs/{run_id}/steps")
def run_steps(run_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """The steps of a test run: one entry per executed scenario line (start and end merged), in time order."""
    run = db.get(LabE2eRun, run_id)
    if not run:
        raise HTTPException(404, "Прогін не знайдено")
    rows = list(db.scalars(select(LabStepEvent).where(LabStepEvent.run_id == run_id).order_by(LabStepEvent.at, LabStepEvent.seq)))
    # Aftertime 1.15.0 (B24 26027): the merging lives in step_events.merge_steps and gives every step its duration_ms
    steps = step_events.merge_steps(rows, run.status, run.finished_at)
    target = run.target or {}
    return {"run_id": run.id, "case": target.get("case"), "scenario_version": target.get("scenario_version"), "steps": steps}


@router.get("/lab/tests/{test_id}/step-durations")
def test_step_durations(test_id: str, version: int | None = None, runs: int = 10, db: Session = Depends(get_db)) -> dict[str, Any]:
    """How long every scenario line of a test takes (Aftertime 1.15.0, B24 26027): over the latest ``runs`` runs of the
    test with step events for one scenario version (the given one, else the version of its newest such run)."""
    runs = max(1, min(int(runs), 50))
    candidates = list(db.scalars(select(LabE2eRun).where(LabE2eRun.kind == "binding")
                                 .order_by(LabE2eRun.claimed_at.desc().nullslast()).limit(400)))
    chosen: list[LabE2eRun] = []
    for run in candidates:
        target = run.target or {}
        if target.get("case") != test_id or not target.get("steps"):
            continue
        if version is None:
            version = target.get("scenario_version")
        if target.get("scenario_version") != version:
            continue
        chosen.append(run)
        if len(chosen) >= runs:
            break
    merged = []
    for run in chosen:
        rows = list(db.scalars(select(LabStepEvent).where(LabStepEvent.run_id == run.id).order_by(LabStepEvent.at, LabStepEvent.seq)))
        merged.append(step_events.merge_steps(rows, run.status, run.finished_at))
    return {"test_id": test_id, "scenario_version": version, "runs": [run.id for run in chosen],
            "lines": step_events.step_durations(merged)}
