"""Vanessa scenarios of the tests: Aftertime is their source of truth, the stand gets a generated .feature (env_ai_dev#28)."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import LabTest, LabTestScenario
from app.services import test_scenarios as scenarios
from app.services.stand_prep import stand_dir

router = APIRouter(prefix="/api/v1/lab", tags=["tests"])

FEATURES = ("vanessa", "features")


def latest(db: Session, test_id: str) -> LabTestScenario | None:
    return db.scalar(select(LabTestScenario).where(LabTestScenario.test_id == test_id)
                     .order_by(LabTestScenario.version.desc()).limit(1))


def _as_dict(row: LabTestScenario) -> dict[str, Any]:
    return {"header": row.header, "scenario": row.scenario, "blocks": row.blocks, "trailing_newline": row.trailing_newline}


def _view(db: Session, row: LabTestScenario) -> dict[str, Any]:
    history = db.execute(select(LabTestScenario.version, LabTestScenario.source, LabTestScenario.note,
                                LabTestScenario.created_at, LabTestScenario.digest)
                         .where(LabTestScenario.test_id == row.test_id)
                         .order_by(LabTestScenario.version.desc()).limit(50)).mappings().all()
    return {"test_id": row.test_id, "version": row.version, "feature": row.feature, "source": row.source,
            "digest": row.digest, "created_at": row.created_at, **_as_dict(row),
            "history": [dict(item) for item in history]}


def save(db: Session, test: LabTest, content: dict[str, Any], source: str, note: str | None,
         feature: str | None = None) -> tuple[LabTestScenario, bool]:
    """A new version when the content changed; the latest one otherwise. Returns (row, created)."""
    scenarios.validate(content)
    current = latest(db, test.id)
    digest = scenarios.digest(content)
    # env_ai_dev#34: the same lines split into other blocks (phases) are a new version too
    if current and current.digest == digest and scenarios.layout(current.blocks) == scenarios.layout(content["blocks"]):
        return current, False
    row = LabTestScenario(
        test_id=test.id, version=(current.version + 1) if current else 1,
        feature=feature or (current.feature if current else None) or test.feature,
        header=list(content.get("header") or []), scenario=content["scenario"], blocks=content["blocks"],
        trailing_newline=bool(content.get("trailing_newline", True)), digest=digest, source=source, note=note)
    if not row.feature:
        raise HTTPException(422, "У тесту немає імені .feature (каталог центру E2E)")
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, True


def _test(db: Session, test_id: str) -> LabTest:
    test = db.get(LabTest, test_id)
    if not test:
        raise HTTPException(404, "Тест не знайдено")
    return test


@router.get("/tests/{test_id}/scenario")
def get_scenario(test_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = latest(db, test_id)
    if not row:
        raise HTTPException(404, "Сценарію в Aftertime ще немає: імпортуйте його зі стенда")
    return _view(db, row)


@router.put("/tests/{test_id}/scenario")
def put_scenario(test_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """Save the edited scenario as a new version. ``base_version`` must be the latest one (no lost edits)."""
    test = _test(db, test_id)
    current = latest(db, test_id)
    if current and body.get("base_version") != current.version:
        raise HTTPException(409, {"message": "Сценарій уже змінено (нова версія). Оновіть картку й повторіть правку.",
                                  "version": current.version})
    content = {"header": body.get("header", current.header if current else []),
               "scenario": body.get("scenario", current.scenario if current else ""),
               "blocks": body.get("blocks"), "trailing_newline": current.trailing_newline if current else True}
    try:
        row, created = save(db, test, content, "aftertime", str(body.get("note") or "")[:500] or None)
    except scenarios.ScenarioError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {**_view(db, row), "created": created}


@router.get("/tests/{test_id}/feature", response_class=PlainTextResponse)
def get_feature(test_id: str, db: Session = Depends(get_db)) -> PlainTextResponse:
    """The .feature the stand runs, generated from the latest scenario."""
    row = latest(db, test_id)
    if not row:
        raise HTTPException(404, "Сценарію в Aftertime ще немає")
    text = scenarios.render(_as_dict(row), test_id, row.version)
    # HTTP headers are Latin-1: the feature name (Cyrillic) travels percent-encoded
    return PlainTextResponse(text, headers={"X-Scenario-Version": str(row.version), "X-Feature": quote(row.feature)})


def import_from_stand(db: Session, test: LabTest) -> dict[str, Any]:
    if not test.feature:
        return {"test_id": test.id, "status": "skipped", "message": "немає імені .feature"}
    # ski_hire/DEV/e2e#11: a feature may sit in a subfolder of the stand features, never outside it
    parts = test.feature.split("/")
    if "\\" in test.feature or any(not part or part.startswith(".") for part in parts):
        return {"test_id": test.id, "status": "skipped", "message": f"недопустиме ім'я .feature: {test.feature}"}
    path = stand_dir().joinpath(*FEATURES, *parts)
    if not path.is_file():
        return {"test_id": test.id, "status": "skipped", "message": f"файл {test.feature} на стенді не знайдено"}
    text = path.read_bytes().decode("utf-8-sig")
    try:
        row, created = save(db, test, scenarios.parse(text), "stand", f"імпорт зі стенда: {test.feature}", test.feature)
    except scenarios.ScenarioError as exc:
        return {"test_id": test.id, "status": "error", "message": str(exc)}
    return {"test_id": test.id, "status": "imported" if created else "unchanged", "version": row.version,
            "blocks": len(row.blocks)}


@router.post("/tests/{test_id}/scenario/import-stand")
def import_one(test_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    return import_from_stand(db, _test(db, test_id))


@router.post("/scenarios/import-stand")
def import_many(body: dict[str, Any], db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Import the stand's .feature of the given cases or of every case of the given suites (one version each)."""
    cases = {str(item) for item in body.get("cases") or []}
    suites = {str(item) for item in body.get("suites") or []}
    if not cases and not suites:
        raise HTTPException(422, "Вкажіть cases або suites")
    tests = [test for test in db.scalars(select(LabTest).where(LabTest.active.is_(True)))
             if test.id in cases or suites & {suite.get("id") for suite in test.suites or []}]
    return [import_from_stand(db, test) for test in sorted(tests, key=lambda item: item.id)]


def _binding_of(test_id: str) -> tuple[str | None, dict[str, Any] | None]:
    from app.services.test_bindings import load_bindings
    bindings = load_bindings()
    if test_id in bindings:
        return test_id, bindings[test_id]
    for key, item in bindings.items():
        if test_id in ((item.get("runner") or {}).get("cases") or []):
            return key, item
    return None, None


def split_test_phases(db: Session, test: LabTest, force: bool = False) -> dict[str, Any]:
    """A new scenario version with one block per phase of the test's binding (env_ai_dev#34): step events then name
    the phase of every step, and the BPMN task of the step is lit in a replay. The lines do not change."""
    row = latest(db, test.id)
    key, binding = _binding_of(test.id)
    if not row or not binding:
        return {"test_id": test.id, "status": "skipped", "message": "немає сценарію або прив'язки"}
    if not force and any(block.get("phase") for block in row.blocks or []):
        return {"test_id": test.id, "status": "unchanged", "message": "блоки вже мають фази", "version": row.version}
    rules = (binding.get("steps") or {}).get("rules") or {}
    phases = list(binding.get("phases") or [])
    # env_ai_dev#34: the first line of every phase (what the screen shows) when the binding names it, else the proofs
    starts = (binding.get("steps") or {}).get("starts") or {}
    if starts:
        blocks, missing = scenarios.split_by_starts(_as_dict(row), phases, starts)
        how = "розбиття на блоки фаз за початком дії на екрані"
    else:
        blocks, missing = scenarios.split_by_phases(_as_dict(row), phases, rules)
        how = "розбиття на блоки фаз за правилами прив'язки"
    content = {**_as_dict(row), "blocks": blocks}
    new, created = save(db, test, content, "aftertime",
                        how + (f"; без кроку: {', '.join(missing)}" if missing else ""))
    return {"test_id": test.id, "status": "split" if created else "unchanged", "version": new.version,
            "blocks": [(block["phase"], len(block["steps"])) for block in blocks], "missing": missing}


@router.post("/scenarios/split-phases")
def split_many(body: dict[str, Any], db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Split the scenarios of the given cases or suites into phase blocks (one new version each, lines unchanged)."""
    cases = {str(item) for item in body.get("cases") or []}
    suites = {str(item) for item in body.get("suites") or []}
    if not cases and not suites:
        raise HTTPException(422, "Вкажіть cases або suites")
    tests = [test for test in db.scalars(select(LabTest).where(LabTest.active.is_(True)))
             if test.id in cases or suites & {suite.get("id") for suite in test.suites or []}]
    force = bool(body.get("force"))  # split again from the lines, whatever blocks the latest version has
    return [split_test_phases(db, test, force) for test in sorted(tests, key=lambda item: item.id)]


@router.get("/scenarios")
def list_scenarios(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """The latest version of every scenario: what the bridge writes to the stand before a run."""
    newest = (select(LabTestScenario.test_id, func.max(LabTestScenario.version).label("version"))
              .group_by(LabTestScenario.test_id).subquery())
    rows = db.scalars(select(LabTestScenario).join(
        newest, (newest.c.test_id == LabTestScenario.test_id) & (newest.c.version == LabTestScenario.version)))
    return [{"test_id": row.test_id, "version": row.version, "feature": row.feature, "digest": row.digest,
             "source": row.source, "created_at": row.created_at} for row in rows]
