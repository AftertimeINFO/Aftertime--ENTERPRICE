"""The end-to-end test suite inside Aftertime: catalog, per-test history and consolidated results.

The catalog comes from the control center (suites → cases); results come from imported reports,
where a result's ``fullName`` is the case id.  A test that left the catalog stays known as retired.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime
from typing import Any, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LabE2eRun, LabTest, ReportLaunch, ReportResult

HISTORY_WINDOW = 10
GOOD = {"passed"}
BAD = {"failed", "broken"}


def sync_catalog(db: Session, catalog: dict[str, Any]) -> int:
    """Upsert the cases of the control center catalog; cases no longer there become inactive."""
    suites = catalog.get("suites") if isinstance(catalog, dict) else None
    if not isinstance(suites, list) or not suites:
        return 0  # an empty or broken snapshot must not retire the whole suite
    seen: dict[str, dict[str, Any]] = {}
    for suite in suites:
        for case in suite.get("cases") or []:
            if not case.get("id"):
                continue
            entry = seen.setdefault(case["id"], {"title": case.get("title") or case["id"], "suites": [],
                                                 "feature": case.get("feature"), "number": case.get("number"),
                                                 "script": case.get("script") if isinstance(case.get("script"), dict) else None})
            entry["suites"].append({"id": suite.get("id"), "title": suite.get("title") or suite.get("id")})
    now = datetime.now(UTC)
    existing = {row.id: row for row in db.scalars(select(LabTest))}
    for case_id, entry in seen.items():
        row = existing.get(case_id) or LabTest(id=case_id, first_seen=now)
        row.title, row.suites, row.feature = entry["title"], entry["suites"], entry["feature"]
        row.script = entry["script"]
        row.number = entry["number"] if isinstance(entry["number"], int) else None
        # env_ai_dev#32: a deleted test is still in the stand catalog, but stays out of the suite until restored
        row.active, row.last_seen = row.deleted_at is None, now
        db.add(row)
    for case_id, row in existing.items():
        # env_ai_dev#36: a test made by hand in Aftertime is not in the stand catalog and stays in the suite
        if case_id not in seen and row.active and not row.manual:
            row.active = False
    db.commit()
    return len(seen)


def stability(statuses: list[str]) -> dict[str, Any]:
    """From the newest-first statuses of a test: pass rate and flakiness of its recent runs."""
    window = [status for status in statuses[:HISTORY_WINDOW] if status in GOOD | BAD]
    flips = sum(1 for newer, older in zip(window, window[1:]) if (newer in GOOD) != (older in GOOD))
    return {
        "runs": len(window),
        "pass_rate": round(sum(1 for status in window if status in GOOD) / len(window), 2) if window else None,
        "flaky": flips >= 2,
    }


def results_by_test(db: Session, test_ids: Iterable[str]) -> dict[str, list[dict[str, Any]]]:
    """Newest-first results of every test, with the launch they belong to."""
    rows = db.execute(
        select(ReportResult.id, ReportResult.full_name, ReportResult.status, ReportResult.start, ReportResult.duration_ms,
               ReportResult.message, ReportResult.category, ReportResult.launch_id, ReportLaunch.name.label("launch"))
        .join(ReportLaunch, ReportLaunch.id == ReportResult.launch_id)
        .where(ReportResult.full_name.in_(list(test_ids)))
        .order_by(ReportResult.start.desc().nulls_last())
    ).mappings()
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[row["full_name"]].append(dict(row))
    return grouped


LIVE_FINAL = {"passed", "failed"}


def with_live_results(db: Session, history: dict[str, list[dict[str, Any]]], test_ids: Iterable[str]) -> dict[str, list[dict[str, Any]]]:
    """Add results of tests that ended inside a suite run whose report is not imported yet (env_ai_dev#25).

    The bridge gives every test of a suite its own run (kind "binding", ``target.case``) and closes it with
    the test's outcome; the report of the suite arrives only when the whole suite run ends.  Until then the
    table would show the previous report.  Once a report of that suite run is imported, it wins: the live
    results of that suite run are dropped, so a test is never counted twice.
    """
    wanted = set(test_ids)
    reported = set(db.scalars(select(ReportLaunch.e2e_run_id).where(ReportLaunch.e2e_run_id.is_not(None))))
    runs = db.scalars(
        select(LabE2eRun).where(LabE2eRun.kind == "binding", LabE2eRun.parent_id.is_not(None),
                                LabE2eRun.status.in_(LIVE_FINAL), LabE2eRun.finished_at.is_not(None))
        .order_by(LabE2eRun.finished_at.desc()).limit(500)
    )
    merged = {key: list(value) for key, value in history.items()}
    for run in runs:
        case = (run.target or {}).get("case")
        if case not in wanted or run.parent_id in reported:
            continue
        start = run.claimed_at or run.created_at
        merged.setdefault(case, []).append({
            "id": run.id, "full_name": case, "status": run.status, "start": start,
            "duration_ms": int((run.finished_at - start).total_seconds() * 1000) if start else None,
            "message": run.error, "category": None, "launch_id": None,
            "launch": f"прогін Aftertime {run.parent_id[:8]} (без імпортованого звіту)", "live": True, "run_id": run.id,
        })
    epoch = datetime.min.replace(tzinfo=UTC)
    for items in merged.values():
        items.sort(key=lambda item: item["start"] or epoch, reverse=True)
    return merged


def summarize_test(test: LabTest, history: list[dict[str, Any]], binding: str | None) -> dict[str, Any]:
    last = history[0] if history else None
    return {
        "id": test.id,
        "title": test.title,
        "suites": test.suites,
        "feature": test.feature,
        "number": test.number,
        "active": test.active,
        "deleted_at": test.deleted_at,
        "deleted_reason": test.deleted_reason,
        "binding": binding,
        # env_ai_dev#36: place in the tree of groups
        "group_id": test.group_id,
        "position": test.position or 0,
        "manual": bool(test.manual),
        "description": test.description,
        "status": last["status"] if last else "never",
        "last": {**{key: last[key] for key in ("id", "status", "start", "duration_ms", "message", "category", "launch")},
                 "live": bool(last.get("live"))} if last else None,
        "trend": [item["status"] for item in history[:HISTORY_WINDOW]][::-1],
        **stability([item["status"] for item in history]),
    }
