"""Contours (their C4 model, entry points, secrets) and API tests written as templates, run without video."""

from __future__ import annotations

import json
import os
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import (
    LabApiRun, LabApiTemplate, LabApiTemplateVersion, LabEnvironment, LabEnvironmentVersion, LabSecret, LabTest,
)
from app.services import api_runner, c4
from app.services.reports import import_launch

router = APIRouter(prefix="/api/v1/lab", tags=["environments"])

API_SUITE = {"id": "api-templates", "title": "API-тести за шаблонами (Aftertime, без браузера й відео): http і https точок входу контуру, політики доступу"}


def _config_dir() -> Path:
    return Path(os.environ.get("AFTERTIME_CONFIG_DIR", "/config"))


# ---------------------------------------------------------------- contours


def _environment(row: LabEnvironment, full: bool = True) -> dict[str, Any]:
    model = row.model or {}
    endpoints = model.get("endpoints") or []
    data = {
        "id": row.id, "title": row.title, "description": row.description, "position": row.position,
        "revision": row.revision, "updated_at": row.updated_at, "readonly": bool(model.get("readonly")),
        "counts": {kind: len(model.get(kind) or []) for kind in ("people", "systems", "containers", "nodes", "relations", "endpoints")},
        "schemes": sorted({str(item.get("url", "")).split(":", 1)[0] for item in endpoints if isinstance(item, dict) and item.get("url")}),
    }
    if full:
        data["model"] = model
        data["problems"] = api_runner.validate_model(model)
    return data


@router.get("/environments")
def list_environments(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabEnvironment).order_by(LabEnvironment.position, LabEnvironment.id))
    return [_environment(row, full=False) for row in rows]


@router.get("/environments/{environment_id}")
def get_environment(environment_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    return _environment(row)


def _save_environment(db: Session, row: LabEnvironment | None, environment_id: str, body: dict[str, Any], note: str) -> LabEnvironment:
    model = body.get("model")
    if model is None and row is not None:
        model = row.model
    model = model or {}
    problems = api_runner.validate_model(model)
    if problems:
        raise HTTPException(400, {"errors": problems})
    title = str(body.get("title") or (row.title if row else environment_id)).strip()
    if row is None:
        row = LabEnvironment(id=environment_id, title=title, revision=1, position=int(body.get("position") or 0))
        db.add(row)
    else:
        if body.get("revision") is not None and int(body["revision"]) != row.revision:
            raise HTTPException(409, "Контур змінив хтось інший; оновіть сторінку й повторіть зміни")
        row.revision += 1
    row.title = title
    row.description = body.get("description", row.description)
    if body.get("position") is not None:
        row.position = int(body["position"])
    row.model = model
    db.flush()
    db.add(LabEnvironmentVersion(environment_id=row.id, revision=row.revision, title=row.title, description=row.description,
                                 model=model, note=note[:300]))
    return row


@router.post("/environments")
def create_environment(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    environment_id = str(body.get("id") or "").strip().lower()
    if not api_runner.TEMPLATE_ID.match(environment_id):
        raise HTTPException(400, "id контуру: латиниця, цифри, . _ -")
    if db.get(LabEnvironment, environment_id):
        raise HTTPException(409, "Контур з таким id уже є")
    row = _save_environment(db, None, environment_id, body, str(body.get("note") or "створено"))
    db.commit()
    return _environment(row)


@router.put("/environments/{environment_id}")
def save_environment(environment_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    _save_environment(db, row, environment_id, body, str(body.get("note") or ""))
    db.commit()
    return _environment(row)


@router.get("/environments/{environment_id}/c4.dsl")
def environment_dsl(environment_id: str, db: Session = Depends(get_db)) -> Response:
    """The contour as Structurizr DSL (System Context, Container, Deployment views) for Structurizr and the documentation."""
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    body = c4.to_structurizr({"id": row.id, "title": row.title, "description": row.description, "model": row.model or {}})
    return Response(body, media_type="text/plain; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="c4-{row.id}.dsl"'})


@router.get("/environments/{environment_id}/versions")
def environment_versions(environment_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabEnvironmentVersion).where(LabEnvironmentVersion.environment_id == environment_id)
                      .order_by(LabEnvironmentVersion.revision.desc()).limit(100))
    return [{"id": row.id, "revision": row.revision, "note": row.note, "saved_at": row.saved_at} for row in rows]


@router.get("/environment-versions/{version_id}")
def environment_version(version_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironmentVersion, version_id)
    if not row:
        raise HTTPException(404, "Версію не знайдено")
    return {"id": row.id, "environment_id": row.environment_id, "revision": row.revision, "title": row.title,
            "description": row.description, "model": row.model, "note": row.note, "saved_at": row.saved_at}


@router.post("/environments/import-config")
def import_config(body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Take contours (environments/*.json) and API templates (api-templates/*.yaml) from the settings folder.

    Only what Aftertime does not have yet is taken; ``force`` replaces it too (the previous state stays a version).
    """
    force = bool((body or {}).get("force"))
    root = _config_dir()
    taken: dict[str, list[str]] = {"environments": [], "templates": [], "skipped": [], "errors": []}
    for path in sorted((root / "environments").glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            environment_id = str(data.get("id") or path.stem)
            row = db.get(LabEnvironment, environment_id)
            if row and not force:
                taken["skipped"].append(environment_id)
                continue
            _save_environment(db, row, environment_id, {key: value for key, value in data.items() if key != "revision"},
                              f"з налаштувань: {path.name}")
            taken["environments"].append(environment_id)
        except (ValueError, HTTPException) as error:
            taken["errors"].append(f"{path.name}: {getattr(error, 'detail', error)}")
    for path in sorted((root / "api-templates").glob("*.y*ml")):
        try:
            source = path.read_text(encoding="utf-8")
            data = api_runner.parse_template(source)
            row = db.get(LabApiTemplate, data["id"])
            if row and not force:
                taken["skipped"].append(data["id"])
                continue
            _save_template(db, row, source, f"з налаштувань: {path.name}")
            taken["templates"].append(data["id"])
        except (api_runner.TemplateError, HTTPException) as error:
            taken["errors"].append(f"{path.name}: {getattr(error, 'detail', error)}")
    db.commit()
    return taken


# ---------------------------------------------------------------- secrets


@router.get("/secrets")
def list_secrets(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Names of the secrets and whether each is set: the values never leave Aftertime."""
    used: dict[str, list[str]] = {}
    for environment in db.scalars(select(LabEnvironment)):
        for endpoint in (environment.model or {}).get("endpoints") or []:
            name = ((endpoint or {}).get("auth") or {}).get("secret")
            if name:
                used.setdefault(name, []).append(f"{environment.id}.{endpoint.get('id')}")
    rows = {row.name: row for row in db.scalars(select(LabSecret))}
    names = sorted(set(rows) | set(used))
    return [{"name": name, "set": name in rows, "description": rows[name].description if name in rows else None,
             "updated_at": rows[name].updated_at if name in rows else None, "used_by": used.get(name, [])} for name in names]


@router.put("/secrets/{name}")
def save_secret(name: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    if not api_runner.TEMPLATE_ID.match(name.lower()) and not name.replace("_", "").isalnum():
        raise HTTPException(400, "Назва секрету: латиниця, цифри, _")
    value = str(body.get("value") or "")
    if not value:
        raise HTTPException(400, "Порожнє значення: щоб прибрати секрет, видаліть його")
    row = db.get(LabSecret, name)
    if row:
        row.value = value
        row.description = body.get("description", row.description)
    else:
        db.add(LabSecret(name=name, value=value, description=body.get("description")))
    db.commit()
    return {"name": name, "set": True}


@router.delete("/secrets/{name}")
def delete_secret(name: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabSecret, name)
    if row:
        db.delete(row)
        db.commit()
    return {"name": name, "set": False}


# ---------------------------------------------------------------- templates


def _template(row: LabApiTemplate, full: bool = True) -> dict[str, Any]:
    data = {"id": row.id, "title": row.title, "system": row.system, "revision": row.revision, "position": row.position,
            "archived": row.archived_at is not None, "updated_at": row.updated_at, "test_id": api_runner.test_id(row.id)}
    try:
        parsed = api_runner.parse_template(row.source)
        data.update(steps=len(parsed["steps"]), mutates=bool(parsed.get("mutates")), tags=parsed.get("tags") or [], problems=[])
    except api_runner.TemplateError as error:
        data.update(steps=0, mutates=False, tags=[], problems=[str(error)])
    if full:
        data["source"] = row.source
    return data


def _sync_test(db: Session, template: LabApiTemplate) -> None:
    """Every template is a test of Aftertime (made by hand, outside the stand catalog) that keeps its history."""
    test_id = api_runner.test_id(template.id)
    test = db.get(LabTest, test_id)
    if test is None:
        test = LabTest(id=test_id, suites=[API_SUITE], manual=True, active=True)
        db.add(test)
    test.title = template.title
    test.suites = [API_SUITE]
    test.manual = True
    test.active = template.archived_at is None and test.deleted_at is None
    test.description = f"API-тест за шаблоном {template.id} (система {template.system})"
    test.last_seen = datetime.now(UTC)


def _policy_test(db: Session, case: dict[str, Any]) -> None:
    """A check of an access policy of a contour is a test of its own, so its history is seen like any other."""
    test_id = api_runner.test_id(case["template"])
    test = db.get(LabTest, test_id)
    if test is None:
        test = LabTest(id=test_id, suites=[API_SUITE], manual=True, active=True)
        db.add(test)
    test.title = case["title"]
    test.description = f"Політика доступу точки входу {case['endpoint']}: {case['url']}"
    test.last_seen = datetime.now(UTC)


def _save_template(db: Session, row: LabApiTemplate | None, source: str, note: str, revision: int | None = None) -> LabApiTemplate:
    try:
        data = api_runner.parse_template(source)
    except api_runner.TemplateError as error:
        raise HTTPException(400, {"errors": str(error).split("; ")}) from error
    if row is None:
        row = db.get(LabApiTemplate, data["id"])
    if row is None:
        row = LabApiTemplate(id=data["id"], title=data["title"], system=str(data["system"]), source=source, revision=1)
        db.add(row)
    else:
        if data["id"] != row.id:
            raise HTTPException(400, f"id шаблону змінювати не можна ({row.id}); створіть новий шаблон")
        if revision is not None and revision != row.revision:
            raise HTTPException(409, "Шаблон змінив хтось інший; оновіть сторінку й повторіть зміни")
        row.revision += 1
        row.title, row.system, row.source = data["title"], str(data["system"]), source
        row.archived_at = None
    db.flush()
    db.add(LabApiTemplateVersion(template_id=row.id, revision=row.revision, source=source, note=note[:300]))
    _sync_test(db, row)
    return row


@router.get("/api-templates")
def list_templates(include_archived: bool = False, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    query = select(LabApiTemplate).order_by(LabApiTemplate.position, LabApiTemplate.id)
    if not include_archived:
        query = query.where(LabApiTemplate.archived_at.is_(None))
    return [_template(row, full=False) for row in db.scalars(query)]


@router.get("/api-templates/{template_id}")
def get_template(template_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    return _template(row)


@router.post("/api-templates/validate")
def validate_template(body: dict[str, Any]) -> dict[str, Any]:
    try:
        data = api_runner.parse_template(str(body.get("source") or ""))
    except api_runner.TemplateError as error:
        return {"ok": False, "errors": str(error).split("; ")}
    return {"ok": True, "errors": [], "id": data["id"], "title": data["title"], "steps": len(data["steps"])}


@router.post("/api-templates")
def create_template(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    source = str(body.get("source") or "")
    try:
        template_id = api_runner.parse_template(source)["id"]
    except api_runner.TemplateError as error:
        raise HTTPException(400, {"errors": str(error).split("; ")}) from error
    existing = db.get(LabApiTemplate, template_id)
    if existing and existing.archived_at is None:
        raise HTTPException(409, f"Шаблон {template_id} уже є")
    row = _save_template(db, existing, source, str(body.get("note") or "створено"))
    db.commit()
    return _template(row)


@router.put("/api-templates/{template_id}")
def save_template(template_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    _save_template(db, row, str(body.get("source") or ""), str(body.get("note") or ""), body.get("revision"))
    db.commit()
    return _template(row)


@router.delete("/api-templates/{template_id}")
def archive_template(template_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Archive: the template and its test leave the lists, the history and versions stay."""
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    row.archived_at = datetime.now(UTC)
    _sync_test(db, row)
    db.commit()
    return _template(row, full=False)


@router.get("/api-templates/{template_id}/versions")
def template_versions(template_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabApiTemplateVersion).where(LabApiTemplateVersion.template_id == template_id)
                      .order_by(LabApiTemplateVersion.revision.desc()).limit(100))
    return [{"id": row.id, "revision": row.revision, "note": row.note, "saved_at": row.saved_at, "source": row.source} for row in rows]


# ---------------------------------------------------------------- runs


def _run(row: LabApiRun, full: bool = True) -> dict[str, Any]:
    data = {"id": row.id, "environment_id": row.environment_id, "status": row.status, "request": row.request,
            "summary": row.summary, "error": row.error, "launch_id": row.launch_id, "created_at": row.created_at,
            "started_at": row.started_at, "finished_at": row.finished_at}
    if full:
        data["cases"] = row.cases
    return data


def _execute(run_id: str) -> None:
    """Run in a thread of its own: templates one after another, each on every entry point of its system."""
    with SessionLocal() as db:
        run = db.get(LabApiRun, run_id)
        environment = db.get(LabEnvironment, run.environment_id)
        run.status, run.started_at = "running", datetime.now(UTC)
        db.commit()
        try:
            model = environment.model or {}
            wanted = set(run.request.get("templates") or [])
            templates = []
            for row in db.scalars(select(LabApiTemplate).where(LabApiTemplate.archived_at.is_(None)).order_by(LabApiTemplate.position, LabApiTemplate.id)):
                if wanted and row.id not in wanted:
                    continue
                try:
                    templates.append(api_runner.parse_template(row.source))
                except api_runner.TemplateError:
                    continue
            context = api_runner.Context(
                secrets={row.name: row.value for row in db.scalars(select(LabSecret))},
                certificates={key: value for key, value in (model.get("certificates") or {}).items() if isinstance(value, str)},
                variables=model.get("variables") or {}, readonly=bool(model.get("readonly")), environment=environment.id,
            )
            only = set(run.request.get("endpoints") or []) or None
            pairs = api_runner.plan(templates, api_runner.endpoints_of(model), only)
            if not run.request.get("policies", True):
                pairs = [pair for pair in pairs if pair[0] is not None]
            cases: list[dict[str, Any]] = []
            for template, endpoint in pairs:
                cases.append(api_runner.run_policy(endpoint, context) if template is None else api_runner.run_template(template, endpoint, context))
                run.cases = list(cases)
                run.summary = api_runner.summary_of(cases)
                db.commit()
            environment_info = {"id": environment.id, "title": environment.title}
            if cases:
                launch = import_launch(db, {
                    "name": f"api-{environment.id}-{run.id[:8]}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}",
                    "results": api_runner.to_allure(run.id, environment_info, cases),
                    "environment": {"контур": environment.title, "режим": "API (без відео)"},
                    "executor": {"name": "Aftertime API", "type": "api", "buildName": run.id},
                })
                run.launch_id = launch.get("launch_id")
            for template in templates:
                test = db.get(LabTest, api_runner.test_id(template["id"]))
                if test:
                    test.last_seen = datetime.now(UTC)
            for case in cases:
                if case["kind"] == "policy":
                    _policy_test(db, case)
            summary = api_runner.summary_of(cases)
            run.summary = summary
            run.status = "passed" if cases and summary["failed"] == 0 and summary["broken"] == 0 else "failed" if cases else "empty"
        except Exception as error:  # the run must end with a status whatever happens
            db.rollback()
            run = db.get(LabApiRun, run_id)
            run.status, run.error = "broken", f"{type(error).__name__}: {error}"
        run.finished_at = datetime.now(UTC)
        db.commit()


@router.post("/api-runs")
def start_run(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    environment = db.get(LabEnvironment, str(body.get("environment") or ""))
    if not environment:
        raise HTTPException(400, "Оберіть контур")
    busy = db.scalar(select(LabApiRun).where(LabApiRun.environment_id == environment.id, LabApiRun.status.in_(["queued", "running"])))
    if busy:
        raise HTTPException(409, f"На контурі {environment.title} уже йде прогін API {busy.id[:8]}")
    run = LabApiRun(environment_id=environment.id, status="queued", request={
        "templates": [str(item) for item in body.get("templates") or []],
        "endpoints": [str(item) for item in body.get("endpoints") or []],
        "policies": body.get("policies", True), "title": str(body.get("title") or "")[:200]})
    db.add(run)
    db.commit()
    threading.Thread(target=_execute, args=(run.id,), daemon=True, name=f"api-run-{run.id[:8]}").start()
    return _run(run)


@router.get("/api-runs")
def list_runs(environment: str | None = None, limit: int = 30, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    query = select(LabApiRun).order_by(LabApiRun.created_at.desc()).limit(max(1, min(limit, 200)))
    if environment:
        query = query.where(LabApiRun.environment_id == environment)
    return [_run(row, full=False) for row in db.scalars(query)]


@router.get("/api-runs/{run_id}")
def get_run(run_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    return _run(row)


def _environment_info(db: Session, row: LabApiRun) -> dict[str, Any]:
    environment = db.get(LabEnvironment, row.environment_id)
    return {"id": row.environment_id, "title": environment.title if environment else row.environment_id}


@router.get("/api-runs/{run_id}/ctrf.json")
def run_ctrf(run_id: str, db: Session = Depends(get_db)) -> Response:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    body = json.dumps(api_runner.to_ctrf(row.id, _environment_info(db, row), row.cases or []), ensure_ascii=False, indent=2)
    return Response(body, media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="ctrf-{row.environment_id}-{row.id[:8]}.json"'})


@router.get("/api-runs/{run_id}/junit.xml")
def run_junit(run_id: str, db: Session = Depends(get_db)) -> Response:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    return Response(api_runner.to_junit(_environment_info(db, row), row.cases or []), media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="junit-{row.environment_id}-{row.id[:8]}.xml"'})


def recover_interrupted_runs() -> None:
    """A restart of the API ends the threads: runs left running are marked broken, not left hanging."""
    with SessionLocal() as db:
        for row in db.scalars(select(LabApiRun).where(LabApiRun.status.in_(["queued", "running"]))):
            row.status, row.error, row.finished_at = "broken", "Прогін перервано перезапуском API", datetime.now(UTC)
        db.commit()
