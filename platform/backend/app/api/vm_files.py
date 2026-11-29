"""Files of the machine under test, read through its Aftertime agent (Aftertime 1.7.0, B24 25186).

The API cannot reach the VM; the agent can reach the API. So a request is queued here and the agent takes it:

- the UI asks for a folder listing or a file: ``POST /lab/vm-files {kind: list|read, path}`` -> ``{id}``;
- the agent polls ``GET /agent/vm-files`` (pending requests, marked as claimed), reads the path itself (only under
  its allowed roots, read-only, size-limited) and answers ``POST /agent/vm-files/{id}``;
- the UI polls ``GET /lab/vm-files/{id}`` until the status is ``done`` or ``error``.

Requests live in ``center_snapshots`` (key ``vmfile-<uuid hex>``): no migration; old ones are dropped after a day.
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.agent import require_agent
from app.db import get_db
from app.models import CenterSnapshot, LabAgent

router = APIRouter(prefix="/api/v1", tags=["vm-files"])

PREFIX = "vmfile-"
KINDS = {"list", "read"}
MAX_PATH = 400
CLAIM_TIMEOUT = timedelta(seconds=60)   # a claimed request the agent never answered is offered again
KEEP = timedelta(days=1)
# Windows absolute path on the VM; the agent checks the allowed roots itself (its settings, not the API's)
PATH_RE = re.compile(r"^[A-Za-z]:\\[^\x00-\x1f<>\"|?*]*$")


def _now() -> datetime:
    return datetime.now(UTC)


def _row(db: Session, request_id: str) -> CenterSnapshot:
    if not re.fullmatch(r"[0-9a-f]{32}", request_id):
        raise HTTPException(404, "Запит не знайдено")
    row = db.get(CenterSnapshot, PREFIX + request_id)
    if not row:
        raise HTTPException(404, "Запит не знайдено")
    return row


def _view(row: CenterSnapshot) -> dict[str, Any]:
    return {"id": row.id.removeprefix(PREFIX), **(row.data or {})}


def _cleanup(db: Session) -> None:
    db.execute(delete(CenterSnapshot).where(CenterSnapshot.id.like(PREFIX + "%"),
                                            CenterSnapshot.received_at < _now() - KEEP))


@router.post("/lab/vm-files")
def create_request(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    kind = str(body.get("kind") or "read")
    path = str(body.get("path") or "").strip().rstrip("\\") or ""
    if kind not in KINDS:
        raise HTTPException(422, "kind: list або read")
    if len(path) > MAX_PATH or not PATH_RE.match(path + ("\\" if len(path) == 2 else "")) or ".." in path.split("\\"):
        raise HTTPException(422, "Потрібен абсолютний шлях на VM, напр. C:\\DEV2\\E2E\\vanessa\\logs")
    _cleanup(db)
    request_id = uuid.uuid4().hex
    row = CenterSnapshot(id=PREFIX + request_id, data={"kind": kind, "path": path, "status": "pending",
                                                         "created_at": _now().isoformat()})
    row.received_at = _now()
    db.add(row)
    db.commit()
    return _view(row)


@router.get("/lab/vm-files/{request_id}")
def get_request(request_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    return _view(_row(db, request_id))


@router.get("/agent/vm-files")
def pending_requests(agent: LabAgent = Depends(require_agent), db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Requests for the agent: pending ones and claimed ones it never answered (the agent restarted)."""
    rows = db.scalars(select(CenterSnapshot).where(CenterSnapshot.id.like(PREFIX + "%"))).all()
    now = _now()
    taken: list[dict[str, Any]] = []
    for row in rows:
        data = dict(row.data or {})
        status = data.get("status")
        claimed = data.get("claimed_at")
        stale = status == "claimed" and claimed and now - datetime.fromisoformat(claimed) > CLAIM_TIMEOUT
        if status != "pending" and not stale:
            continue
        data.update(status="claimed", claimed_at=now.isoformat(), agent=agent.name)
        row.data = data
        taken.append({"id": row.id.removeprefix(PREFIX), "kind": data["kind"], "path": data["path"]})
    db.commit()
    return taken


@router.post("/agent/vm-files/{request_id}")
def answer_request(request_id: str, body: dict[str, Any], agent: LabAgent = Depends(require_agent),
                   db: Session = Depends(get_db)) -> dict[str, Any]:
    row = _row(db, request_id)
    data = dict(row.data or {})
    data["finished_at"] = _now().isoformat()
    data["agent"] = agent.name
    if body.get("error"):
        data.update(status="error", error=str(body["error"])[:1000])
    else:
        data["status"] = "done"
        if data.get("kind") == "list" or body.get("entries") is not None:
            data["entries"] = [
                {"name": str(item.get("name") or "")[:260], "dir": bool(item.get("dir")),
                 "size": int(item.get("size") or 0), "modified": str(item.get("modified") or "")[:40]}
                for item in (body.get("entries") or [])[:500] if isinstance(item, dict)]
            data["kind_done"] = "list"
        if body.get("content") is not None:
            data["content"] = str(body["content"])[:2_000_000]
            data["size"] = int(body.get("size") or 0)
            data["truncated"] = bool(body.get("truncated"))
            data["encoding"] = str(body.get("encoding") or "")[:20]
            data["kind_done"] = "read"
    row.data = data
    db.commit()
    return {"ok": True}
