"""The test suite and its consolidated results."""

from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CenterSnapshot, LabE2eRun, LabTest, LabTestGroup, ReportLaunch, ReportResult
from app.services import test_tree
from app.services.test_bindings import load_bindings
from app.services.version_summary import annotate_table, version_summary
from app.services.tests_catalog import results_by_test, summarize_test, with_live_results

router = APIRouter(prefix="/api/v1/lab", tags=["tests"])


def _bindings_by_case() -> dict[str, str]:
    return {case: key for key, value in load_bindings().items() for case in (value.get("runner") or {}).get("cases", [])}


def _tests(db: Session, include_retired: bool) -> list[LabTest]:
    query = select(LabTest).order_by(LabTest.number.nulls_last(), LabTest.id)
    if not include_retired:
        query = query.where(LabTest.active.is_(True))
    return list(db.scalars(query))


@router.get("/tests")
def list_tests(include_retired: bool = False, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Every test of the suite with its latest result, recent trend and stability."""
    rows = _tests(db, include_retired)
    ids = [row.id for row in rows]
    history = with_live_results(db, results_by_test(db, ids), ids)
    bindings = _bindings_by_case()
    # env_ai_dev#29: version of the last run and the last passed run of every test
    summaries = [summarize_test(row, history.get(row.id, []), bindings.get(row.id)) for row in rows]
    annotate_table(db, summaries, history)
    return summaries


def _video_status(run: LabE2eRun) -> str | None:
    """Video of a run across all its windows (env_ai_dev#31): a web test records only the client window, not the main screen."""
    statuses = [((value or {}).get("recording") or {}).get("status") for value in (run.streams or {}).values()]
    statuses.append((run.recording or {}).get("status"))
    for status in ("ready", "packing", "failed"):
        if status in statuses:
            return status
    return None


@router.get("/tests/{test_id}")
def get_test(test_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabTest, test_id)
    if not row:
        raise HTTPException(404, "Тест не знайдено")
    history = with_live_results(db, results_by_test(db, [test_id]), [test_id]).get(test_id, [])
    suite_ids = {suite.get("id") for suite in row.suites or []}
    binding = _bindings_by_case().get(test_id)
    runs = []
    for run in db.scalars(select(LabE2eRun).order_by(LabE2eRun.created_at.desc()).limit(200)):
        target = run.target or {}
        if (test_id in (target.get("cases") or [])) or (suite_ids & set(target.get("suites") or [])) or (binding and run.binding == binding):
            runs.append({"id": run.id, "kind": run.kind, "parent_id": run.parent_id, "status": run.status, "created_at": run.created_at,
                         "finished_at": run.finished_at, "binding": run.binding, "target": target,
                         "recording": _video_status(run), "stand": run.stand})
        if len(runs) >= 20:
            break
    return {**summarize_test(row, history, binding), "first_seen": row.first_seen, "last_seen": row.last_seen,
            "history": history[:50], "aftertime_runs": runs, "script": row.script}


@router.delete("/tests/{test_id}")
def delete_test(test_id: str, body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Delete a test from the suite (env_ai_dev#32): soft - it leaves the suite, its results and scenario stay; restorable.

    A deleted test is not counted in the suite results and is not run by the stand (a suite run lists the other tests).
    """
    row = db.get(LabTest, test_id)
    if not row:
        raise HTTPException(404, "Тест не знайдено")
    if row.deleted_at is None:
        row.deleted_at = datetime.now(UTC)
    row.deleted_reason = str((body or {}).get("reason") or "").strip()[:500] or None
    row.active = False
    db.commit()
    return {"id": row.id, "deleted_at": row.deleted_at, "deleted_reason": row.deleted_reason, "active": row.active}


@router.post("/tests/{test_id}/restore")
def restore_test(test_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Bring a deleted test back to the suite; the next stand catalog decides whether it is active."""
    row = db.get(LabTest, test_id)
    if not row:
        raise HTTPException(404, "Тест не знайдено")
    row.deleted_at, row.deleted_reason = None, None
    # active again only if the stand catalog still has it (else it stays among the tests withdrawn from the suite)
    snapshot = db.get(CenterSnapshot, "center")
    catalog = ((snapshot.data if snapshot else {}) or {}).get("catalog") or {}
    row.active = any(case.get("id") == row.id for suite in catalog.get("suites") or [] for case in suite.get("cases") or [])
    # env_ai_dev#36: a test made by hand is not in the stand catalog
    row.active = row.active or bool(row.manual)
    db.commit()
    return {"id": row.id, "deleted_at": None, "active": row.active}


# env_ai_dev#36: tree of test groups (any depth), tests made by hand, drag & drop
def _tree_call(db: Session, action):
    try:
        result = action()
    except test_tree.TreeError as error:
        db.rollback()
        raise HTTPException(400, str(error)) from error
    db.commit()
    return result


@router.get("/test-groups")
def list_test_groups(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return test_tree.groups_payload(db)


@router.post("/test-groups")
def create_test_group(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    row = _tree_call(db, lambda: test_tree.create_group(db, str(body.get("title") or ""), body.get("parent_id") or None,
                                                        body.get("description")))
    return {"id": row.id, "parent_id": row.parent_id, "title": row.title, "description": row.description, "position": row.position}


@router.patch("/test-groups/{group_id}")
def update_test_group(group_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabTestGroup, group_id)
    if not row:
        raise HTTPException(404, "Групу не знайдено")
    if "title" in body:
        title = str(body.get("title") or "").strip()
        if not title:
            raise HTTPException(400, "Назва групи порожня")
        row.title = title[:300]
    if "description" in body:
        row.description = str(body.get("description") or "").strip() or None
    db.commit()
    return {"id": row.id, "parent_id": row.parent_id, "title": row.title, "description": row.description, "position": row.position}


@router.delete("/test-groups/{group_id}")
def delete_test_group(group_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Remove a group; what it held goes one level up."""
    return _tree_call(db, lambda: test_tree.delete_group(db, group_id))


@router.post("/test-tree/move")
def move_in_test_tree(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """``{"items": [{"kind": "group"|"test", "id"}], "parent_id": null|group, "before": {"kind", "id"}|null}``."""
    items = body.get("items") if isinstance(body.get("items"), list) else []
    before = body.get("before") if isinstance(body.get("before"), dict) else None
    return _tree_call(db, lambda: test_tree.move(db, items, body.get("parent_id") or None, before))


@router.post("/tests")
def create_test(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """A test made by hand in Aftertime (its scenario is written in its card)."""
    row = _tree_call(db, lambda: test_tree.create_test(db, str(body.get("title") or ""), body.get("id"),
                                                       body.get("group_id") or None, body.get("description")))
    return summarize_test(row, [], None)


@router.patch("/tests/{test_id}")
def update_test(test_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """Title (only of a test made by hand: the stand catalog names its own tests) and description."""
    row = db.get(LabTest, test_id)
    if not row:
        raise HTTPException(404, "Тест не знайдено")
    if "title" in body:
        if not row.manual:
            raise HTTPException(400, "Назву тесту стенда задає каталог стенда")
        title = str(body.get("title") or "").strip()
        if not title:
            raise HTTPException(400, "Назва тесту порожня")
        row.title = title[:500]
    if "description" in body:
        row.description = str(body.get("description") or "").strip() or None
    db.commit()
    return summarize_test(row, [], _bindings_by_case().get(test_id))


@router.get("/results/summary")
def results_summary(days: int = 14, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Consolidated state of the suite: latest result of every active test, by suite and over time."""
    rows = _tests(db, False)
    ids = [row.id for row in rows]
    history = with_live_results(db, results_by_test(db, ids), ids)
    summaries = [summarize_test(row, history.get(row.id, []), None) for row in rows]
    counts = Counter(item["status"] for item in summaries)
    suites: dict[str, dict[str, Any]] = {}
    for row, item in zip(rows, summaries):
        for suite in row.suites or [{"id": "—", "title": "Без набору"}]:
            entry = suites.setdefault(suite["id"], {"id": suite["id"], "title": suite.get("title"), "tests": 0,
                                                    "statuses": Counter(), "last_run": None, "flaky": 0})
            entry["tests"] += 1
            entry["statuses"][item["status"]] += 1
            entry["flaky"] += int(item["flaky"])
            start = item["last"]["start"] if item["last"] else None
            if start and (entry["last_run"] is None or start > entry["last_run"]):
                entry["last_run"] = start
    since = datetime.now(UTC) - timedelta(days=days)
    daily: dict[str, Counter] = defaultdict(Counter)
    for results in history.values():
        for result in results:
            if result["start"] and result["start"] >= since:
                daily[result["start"].date().isoformat()][result["status"]] += 1
    executed = [item for item in summaries if item["status"] != "never"]
    last_launch = db.scalar(select(ReportLaunch.start).order_by(ReportLaunch.start.desc().nulls_last()).limit(1))
    return {
        "tests": len(summaries),
        "executed": len(executed),
        "statuses": dict(counts),
        "pass_rate": round(counts.get("passed", 0) / len(executed), 2) if executed else None,
        "flaky": sum(1 for item in summaries if item["flaky"]),
        "last_launch": last_launch,
        "retired": db.scalar(select(LabTest.id).where(LabTest.active.is_(False)).limit(1)) is not None,
        "suites": [{**entry, "statuses": dict(entry["statuses"])} for entry in suites.values()],
        "daily": [{"day": day, **dict(values)} for day, values in sorted(daily.items())],
        "attention": [item for item in summaries if item["status"] in ("failed", "broken") or item["flaky"]],
    }


@router.get("/results/version")
def results_version(level: int = 4, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Last tested configuration version: share of active tests run on it, passed and failed (env_ai_dev#29).

    ``level``: 4 - exact versions, 3 - fixes of a version together (1.75.0.*), 2 - a minor line together (1.75.*).
    """
    return version_summary(db, [row.id for row in _tests(db, False)], min(4, max(2, level)))


@router.get("/results/matrix")
def results_matrix(suite: str | None = None, limit: int = 15, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Tests × their most recent launches: the status each test had in each launch."""
    rows = [row for row in _tests(db, False) if not suite or suite in {item.get("id") for item in row.suites or []}]
    history = results_by_test(db, [row.id for row in rows])
    launches: dict[str, dict[str, Any]] = {}
    for results in history.values():
        for result in results:
            launches.setdefault(result["launch_id"], {"id": result["launch_id"], "name": result["launch"], "start": result["start"]})
    columns = sorted(launches.values(), key=lambda item: item["start"] or datetime.min.replace(tzinfo=UTC))[-limit:]
    wanted = {column["id"] for column in columns}
    matrix = []
    for row in rows:
        cells = {result["launch_id"]: {"status": result["status"], "result_id": result["id"]}
                 for result in history.get(row.id, []) if result["launch_id"] in wanted}
        matrix.append({"id": row.id, "title": row.title, "suites": row.suites, "cells": cells})
    return {"launches": columns, "tests": matrix}
