"""CI/CD pipelines in Aftertime: the .gitlab-ci.yml of the stand, local runs by the bridge, GitLab health and sync."""

from __future__ import annotations

import os
import threading
import time
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import LabPipelineDefinition, LabPipelineJob, LabPipelineRun, LabSecret, LabServiceCheck
from app import secret_store
from app.services import gitlab, pipelines

router = APIRouter(prefix="/api/v1/lab", tags=["pipelines"])


# 1.106.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): the definition of the pipeline (.gitlab-ci.yml: its scripts run on
# the host through the bridge, its GitLab address gets the GitLab tokens) and the jobs given to the bridge - only the
# bridge itself (service account aftertime-bridge) or an administrator of the stand; a person of the section
# «Пайплайни» starts and watches runs, but does not write what the host runs.
BRIDGE_CLIENTS = {"aftertime-bridge"}


def bridge_only(request: Request) -> None:
    from app.auth import permissions as _permissions  # noqa: PLC0415 - auth imports the API

    identity = getattr(request.state, "identity", None)
    if identity is None:
        return                                       # no sign-in (AUTH_MODE off/optional): as before
    if getattr(identity, "kind", "") == "service" and identity.username in BRIDGE_CLIENTS:
        return
    if getattr(identity, "kind", "") == "user" and not getattr(identity, "preview", None) and _permissions.is_stand_admin(identity.roles):
        return
    raise HTTPException(403, "Визначення пайплайна й завдання для хоста - лише міст (aftertime-bridge) або адміністратор стенда")


BRIDGE = [Depends(bridge_only)]

LOG_LIMIT = 2_000_000
CHECK_SECONDS = int(os.environ.get("GITLAB_CHECK_SECONDS", "60"))
SYNC_SECONDS = int(os.environ.get("GITLAB_SYNC_SECONDS", "180"))


def _now() -> datetime:
    return datetime.now(UTC)


def _secret(db: Session, name: str) -> str | None:
    return secret_store.get(db, name)       # 1.67.0


def _definition(db: Session) -> LabPipelineDefinition | None:
    return db.scalar(select(LabPipelineDefinition).order_by(LabPipelineDefinition.received_at.desc()).limit(1))


def _parsed(row: LabPipelineDefinition | None) -> dict[str, Any] | None:
    if not row:
        return None
    try:
        return pipelines.parse(row.source)
    except pipelines.PipelineError:
        return None


def _gitlab_state(db: Session) -> dict[str, Any]:
    last = db.scalar(select(LabServiceCheck).where(LabServiceCheck.service == "gitlab").order_by(LabServiceCheck.checked_at.desc()).limit(1))
    if not last:
        return {"status": "unknown", "checked_at": None, "ms": None, "detail": "ще не перевірявся"}
    since = db.scalar(select(LabServiceCheck.checked_at).where(LabServiceCheck.service == "gitlab", LabServiceCheck.status != last.status)
                      .order_by(LabServiceCheck.checked_at.desc()).limit(1))
    return {"status": last.status, "checked_at": last.checked_at, "ms": last.ms, "detail": last.detail, "changed_after": since}


# ---------------------------------------------------------------- definition


@router.put("/pipelines/definition", dependencies=BRIDGE)
def receive_definition(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """The bridge sends the .gitlab-ci.yml it reads; a new text becomes a new version, the same one changes nothing."""
    source = str(body.get("source") or "")
    if not source.strip():
        raise HTTPException(400, "Порожній файл пайплайна")
    try:
        pipelines.parse(source)
        problem = None
    except pipelines.PipelineError as error:
        problem = str(error)
    key = pipelines.digest(source)
    row = db.get(LabPipelineDefinition, key)
    if row is None:
        db.add(LabPipelineDefinition(id=key, path=str(body.get("path") or ""), source=source, git=body.get("git") or {}))
    else:
        row.git = body.get("git") or row.git
    db.commit()
    return {"id": key, "new": row is None, "problem": problem}


@router.get("/pipelines/definition")
def get_definition(db: Session = Depends(get_db)) -> dict[str, Any]:
    row = _definition(db)
    if not row:
        return {"configured": False}
    try:
        parsed = pipelines.parse(row.source)
        problem = None
    except pipelines.PipelineError as error:
        parsed, problem = None, str(error)
    return {"configured": True, "id": row.id, "path": row.path, "git": row.git, "received_at": row.received_at,
            "source": row.source, "pipeline": parsed, "problem": problem}


@router.post("/pipelines/plan")
def plan_run(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """Which jobs an event starts, how each runs locally and which rule decided - before anything is run."""
    parsed = _parsed(_definition(db))
    if not parsed:
        raise HTTPException(409, "Міст ще не передав .gitlab-ci.yml або файл має помилки")
    variables = _variables(parsed, body)
    try:
        jobs = pipelines.plan(parsed, variables, _gitlab_state(db)["status"] == "up")
    except pipelines.PipelineError as error:
        raise HTTPException(400, str(error)) from error
    return {"variables": variables, "jobs": jobs}


def _variables(parsed: dict[str, Any], body: dict[str, Any]) -> dict[str, str]:
    event = next((item for item in parsed["events"] if item["id"] == body.get("event")), None)
    if body.get("event") and not event:
        raise HTTPException(400, f"Подію {body.get('event')} не описано в .aftertime-local.events")
    return {**(event["variables"] if event else {}), **{str(key): str(value) for key, value in (body.get("variables") or {}).items()}}


# ---------------------------------------------------------------- runs


def _job(row: LabPipelineJob, log: bool = False) -> dict[str, Any]:
    data = {"id": row.id, "name": row.name, "stage": row.stage, "stage_index": row.stage_index, "status": row.status, "mode": row.mode,
            "when": row.when, "reason": row.reason, "exit_code": row.exit_code, "web_url": row.web_url, "started_at": row.started_at,
            "finished_at": row.finished_at, "script": row.script, "log_size": len(row.log or "")}
    if log:
        data["log"] = row.log
    return data


def _run(db: Session, row: LabPipelineRun, jobs: bool = True) -> dict[str, Any]:
    data = {"id": row.id, "source": row.source, "event": row.event, "title": row.title, "status": row.status, "ref": row.ref,
            "sha": row.sha, "project": row.project, "gitlab_id": row.gitlab_id, "web_url": row.web_url, "gitlab_offline": row.gitlab_offline,
            "pushed": row.pushed, "variables": row.variables, "definition_id": row.definition_id, "created_at": row.created_at,
            "started_at": row.started_at, "finished_at": row.finished_at}
    if jobs:
        rows = db.scalars(select(LabPipelineJob).where(LabPipelineJob.run_id == row.id).order_by(LabPipelineJob.stage_index, LabPipelineJob.position))
        data["jobs"] = [_job(job) for job in rows]
    return data


def _jobs(db: Session, run_id: str) -> list[LabPipelineJob]:
    return list(db.scalars(select(LabPipelineJob).where(LabPipelineJob.run_id == run_id).order_by(LabPipelineJob.stage_index, LabPipelineJob.position)))


def _refresh(db: Session, run: LabPipelineRun) -> None:
    jobs = _jobs(db, run.id)
    status = pipelines.settle(jobs)
    if status == "running" and not run.started_at:
        run.started_at = _now()
    if status != "running" and run.status == "running":
        run.finished_at = _now()
    if status == "running":
        run.finished_at = None
    run.status = status


@router.post("/pipelines/runs")
def start_local_run(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    definition = _definition(db)
    parsed = _parsed(definition)
    if not parsed:
        raise HTTPException(409, "Міст ще не передав .gitlab-ci.yml або файл має помилки")
    variables = _variables(parsed, body)
    gitlab_up = _gitlab_state(db)["status"] == "up"
    try:
        planned = pipelines.plan(parsed, variables, gitlab_up)
    except pipelines.PipelineError as error:
        raise HTTPException(400, str(error)) from error
    if not planned:
        raise HTTPException(400, "Для цієї події жоден job не підходить (rules)")
    event = next((item for item in parsed["events"] if item["id"] == body.get("event")), None)
    run = LabPipelineRun(source="local", event=str(body.get("event") or ""), title=str(body.get("title") or (event or {}).get("title") or "Локальний прогін"),
                         status="created", definition_id=definition.id, variables=variables, project=parsed["project"],
                         ref=variables.get("CI_COMMIT_BRANCH") or variables.get("CI_MERGE_REQUEST_TARGET_BRANCH_NAME") or "",
                         gitlab_offline=not gitlab_up)
    db.add(run)
    db.flush()
    for position, job in enumerate(planned):
        if job["mode"] in ("skip", "gitlab"):
            status = "skipped"
        else:
            status = "manual" if job["when"] == "manual" else "pending"
        db.add(LabPipelineJob(run_id=run.id, name=job["name"], stage=job["stage"], stage_index=job["stage_index"], position=position,
                              status=status, mode=job["mode"], when=job["when"], reason=f"{job['reason']} ({job['rule']})",
                              script=job["script"], variables=job["variables"], timeout_s=job["timeout_s"]))
    db.flush()
    _refresh(db, run)
    db.commit()
    return _run(db, run)


@router.get("/pipelines/runs")
def list_runs(source: str | None = None, limit: int = 40, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    query = select(LabPipelineRun).order_by(LabPipelineRun.created_at.desc()).limit(max(1, min(limit, 200)))
    if source:
        query = query.where(LabPipelineRun.source == source)
    return [_run(db, row) for row in db.scalars(query)]


@router.get("/pipelines/runs/{run_id}")
def get_run(run_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabPipelineRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    return _run(db, row)


@router.get("/pipelines/jobs/{job_id}")
def get_job(job_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabPipelineJob, job_id)
    if not row:
        raise HTTPException(404, "Job не знайдено")
    return _job(row, log=True)


@router.post("/pipelines/jobs/{job_id}/play")
def play_job(job_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Start a manual job, or run a finished one again."""
    row = db.get(LabPipelineJob, job_id)
    if not row:
        raise HTTPException(404, "Job не знайдено")
    if row.mode in ("skip", "gitlab"):
        raise HTTPException(409, f"Job {row.name} локально не виконується: {row.reason}")
    if row.status in ("running", "pending"):
        raise HTTPException(409, f"Job {row.name} уже {row.status}")
    row.status, row.exit_code, row.log, row.started_at, row.finished_at = "pending", None, "", None, None
    run = db.get(LabPipelineRun, row.run_id)
    run.status = "running"
    run.finished_at = None
    db.commit()
    return _job(row)


@router.post("/pipelines/jobs/{job_id}/cancel")
def cancel_job(job_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabPipelineJob, job_id)
    if not row:
        raise HTTPException(404, "Job не знайдено")
    if row.status in pipelines.FINAL:
        return _job(row)
    row.status, row.finished_at = "canceled", _now()
    run = db.get(LabPipelineRun, row.run_id)
    _refresh(db, run)
    db.commit()
    return _job(row)


@router.post("/pipelines/runs/{run_id}/cancel")
def cancel_run(run_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(LabPipelineRun, run_id)
    if not run or run.source != "local":
        raise HTTPException(404, "Локальний прогін не знайдено")
    for job in _jobs(db, run_id):
        if job.status not in pipelines.FINAL:
            job.status, job.finished_at = "canceled", _now()
    _refresh(db, run)
    db.commit()
    return _run(db, run)


# ---------------------------------------------------------------- the bridge runs the jobs


@router.post("/pipelines/agent/claim", dependencies=BRIDGE)
def claim_job(db: Session = Depends(get_db)) -> dict[str, Any] | None:
    """The next job the bridge should run, with everything it needs (script, variables, timeout)."""
    for run in db.scalars(select(LabPipelineRun).where(LabPipelineRun.source == "local", LabPipelineRun.status == "running")
                          .order_by(LabPipelineRun.created_at)):
        jobs = _jobs(db, run.id)
        job = pipelines.next_job(jobs)
        if not job:
            _refresh(db, run)
            continue
        job.status, job.started_at = "running", _now()
        run.started_at = run.started_at or _now()
        db.commit()
        definition = db.get(LabPipelineDefinition, run.definition_id) if run.definition_id else None
        parsed = _parsed(definition) or {"variables": {}, "local_variables": {}}
        variables = {**parsed["variables"], **parsed.get("local_variables", {}), **run.variables, **job.variables,
                     "CI": "true", "GITLAB_CI": "false", "AFTERTIME_LOCAL": "1", "CI_JOB_NAME": job.name, "CI_JOB_STAGE": job.stage,
                     "CI_PIPELINE_ID": run.id, "CI_JOB_ID": job.id, "CI_PROJECT_PATH": run.project}
        return {"run_id": run.id, "job_id": job.id, "name": job.name, "mode": job.mode, "script": job.script,
                "variables": variables, "timeout_s": job.timeout_s}
    db.commit()
    return None


@router.post("/pipelines/agent/jobs/{job_id}/log", dependencies=BRIDGE)
def job_log(job_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """Output of a running job; with ``exit_code`` the job ends. The answer says whether it was canceled meanwhile."""
    row = db.get(LabPipelineJob, job_id)
    if not row:
        raise HTTPException(404, "Job не знайдено")
    text = str(body.get("text") or "")
    if text:
        row.log = ((row.log or "") + text)[-LOG_LIMIT:]
    canceled = row.status == "canceled"
    if body.get("exit_code") is not None and not canceled:
        row.exit_code = int(body["exit_code"])
        row.status = "success" if row.exit_code == 0 else "failed"
        row.finished_at = _now()
        _refresh(db, db.get(LabPipelineRun, row.run_id))
    db.commit()
    return {"canceled": canceled}


# ---------------------------------------------------------------- GitLab


@router.get("/gitlab/status")
def gitlab_status(db: Session = Depends(get_db)) -> dict[str, Any]:
    parsed = _parsed(_definition(db)) or {}
    history = db.scalars(select(LabServiceCheck).where(LabServiceCheck.service == "gitlab").order_by(LabServiceCheck.checked_at.desc()).limit(60))
    return {**_gitlab_state(db), "url": parsed.get("gitlab") or "", "project": parsed.get("project") or "",
            "read_token": bool(_secret(db, "GITLAB_READ_TOKEN")), "status_token": bool(_secret(db, "GITLAB_STATUS_TOKEN")),
            "history": [{"status": row.status, "ms": row.ms, "checked_at": row.checked_at, "detail": row.detail} for row in history]}


def check_gitlab(db: Session) -> dict[str, Any] | None:
    parsed = _parsed(_definition(db))
    if not parsed or not parsed.get("gitlab"):
        return None
    result = gitlab.check(parsed["gitlab"], _secret(db, "GITLAB_READ_TOKEN"))
    db.add(LabServiceCheck(service="gitlab", **result))
    db.execute(delete(LabServiceCheck).where(LabServiceCheck.service == "gitlab", LabServiceCheck.checked_at < _now() - timedelta(days=14)))
    db.commit()
    return result


@router.post("/gitlab/check")
def gitlab_check_now(db: Session = Depends(get_db)) -> dict[str, Any]:
    result = check_gitlab(db)
    if result is None:
        raise HTTPException(409, "Адресу GitLab не задано (.aftertime-local.gitlab у .gitlab-ci.yml)")
    return gitlab_status(db)


def sync_gitlab(db: Session) -> dict[str, Any]:
    parsed = _parsed(_definition(db))
    token = _secret(db, "GITLAB_READ_TOKEN")
    if not parsed or not parsed.get("gitlab") or not parsed.get("project"):
        raise HTTPException(409, "Адресу або проєкт GitLab не задано (.aftertime-local)")
    if not token:
        raise HTTPException(409, "Секрет GITLAB_READ_TOKEN (read_api) не задано: Контури → Секрети")
    items = gitlab.pipelines(parsed["gitlab"], parsed["project"], token)
    for item in items:
        run = db.scalar(select(LabPipelineRun).where(LabPipelineRun.source == "gitlab", LabPipelineRun.gitlab_id == item["id"]))
        if run is None:
            run = LabPipelineRun(source="gitlab", gitlab_id=item["id"], project=parsed["project"])
            db.add(run)
            db.flush()
        run.status, run.ref, run.sha, run.web_url, run.event = item["status"], item["ref"], item["sha"], item["web_url"], item["source"]
        run.title = f"GitLab #{item['id']} · {item['ref']}"
        run.created_at, run.finished_at = item["created_at"] or run.created_at, item["updated_at"] if item["status"] in pipelines.FINAL else None
        db.execute(delete(LabPipelineJob).where(LabPipelineJob.run_id == run.id))
        stages = sorted({job["stage"] for job in item["jobs"]}, key=lambda stage: min(job["id"] for job in item["jobs"] if job["stage"] == stage))
        for position, job in enumerate(sorted(item["jobs"], key=lambda job: job["id"])):
            db.add(LabPipelineJob(run_id=run.id, name=job["name"], stage=job["stage"], stage_index=stages.index(job["stage"]), position=position,
                                  status=job["status"], mode="gitlab", gitlab_id=job["id"], web_url=job["web_url"],
                                  started_at=job["started_at"], finished_at=job["finished_at"]))
    db.commit()
    return {"pipelines": len(items)}


@router.post("/gitlab/sync")
def gitlab_sync_now(db: Session = Depends(get_db)) -> dict[str, Any]:
    try:
        return sync_gitlab(db)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(502, f"GitLab: {type(error).__name__}: {error}") from error


@router.post("/pipelines/runs/{run_id}/push")
def push_to_gitlab(run_id: str, body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Give the result of a local run to GitLab: a commit status ``aftertime-local/<job>`` for each job that ran."""
    run = db.get(LabPipelineRun, run_id)
    if not run or run.source != "local":
        raise HTTPException(404, "Локальний прогін не знайдено")
    parsed = _parsed(db.get(LabPipelineDefinition, run.definition_id) if run.definition_id else None) or _parsed(_definition(db)) or {}
    token = _secret(db, "GITLAB_STATUS_TOKEN")
    if not token:
        raise HTTPException(409, "Секрет GITLAB_STATUS_TOKEN (api) не задано: Контури → Секрети")
    if _gitlab_state(db)["status"] != "up":
        raise HTTPException(409, "GitLab недоступний: передати результат можна, коли він запрацює")
    sha = str((body or {}).get("sha") or run.sha or run.variables.get("CI_COMMIT_SHA") or "")
    if not sha:
        raise HTTPException(400, "Невідомий коміт прогону (sha)")
    pushed: dict[str, Any] = {}
    for job in _jobs(db, run.id):
        if job.status in ("created", "manual") or job.mode in ("skip", "gitlab"):
            continue
        try:
            gitlab.push_status(parsed["gitlab"], run.project or parsed["project"], token, sha, f"aftertime-local/{job.name}", job.status,
                               f"Локально в Aftertime: {job.reason}"[:255])
            pushed[job.name] = {"state": job.status, "at": _now().isoformat()}
        except Exception as error:
            pushed[job.name] = {"error": str(error)[:300]}
    run.sha, run.pushed = sha, pushed
    db.commit()
    return _run(db, run)


# ---------------------------------------------------------------- background


def _monitor() -> None:
    last_sync = 0.0
    while True:
        try:
            with SessionLocal() as db:
                result = check_gitlab(db)
                if result and result["status"] == "up" and _secret(db, "GITLAB_READ_TOKEN") and time.monotonic() - last_sync > SYNC_SECONDS:
                    last_sync = time.monotonic()
                    try:
                        sync_gitlab(db)
                    except Exception:
                        db.rollback()
        except Exception:
            pass
        time.sleep(CHECK_SECONDS)


def start_monitor() -> None:
    """Watch GitLab from the API process: one check a minute, a sync of its pipelines while it is up and a token is set."""
    with SessionLocal() as db:
        # a restart ends what the bridge was doing only if the bridge itself stopped: running jobs stay as they are
        for run in db.scalars(select(LabPipelineRun).where(LabPipelineRun.source == "local", LabPipelineRun.status == "created")):
            _refresh(db, run)
        db.commit()
    threading.Thread(target=_monitor, daemon=True, name="gitlab-monitor").start()
