"""Files of the VM through its agent (Aftertime 1.7.0): request -> agent claims -> agent answers -> UI reads."""

import pytest
from fastapi import HTTPException

from app.api.vm_files import PREFIX, answer_request, create_request, get_request, pending_requests
from app.db import SessionLocal
from app.models import CenterSnapshot, LabAgent


def test_request_round_trip_and_bad_paths():
    agent = LabAgent(id="t", name="test-agent", machine="vm", token_hash="x")
    with SessionLocal() as db:
        created = create_request({"kind": "read", "path": "C:\\DEV2\\E2E\\vanessa\\logs\\a\\setup.log"}, db)
        try:
            assert created["status"] == "pending"
            taken = [item for item in pending_requests(agent, db) if item["id"] == created["id"]]
            assert taken == [{"id": created["id"], "kind": "read", "path": "C:\\DEV2\\E2E\\vanessa\\logs\\a\\setup.log"}]
            # claimed: not offered again at once
            assert not [item for item in pending_requests(agent, db) if item["id"] == created["id"]]
            answer_request(created["id"], {"content": "помилка ПРРО", "size": 22, "truncated": False, "encoding": "utf-8"}, agent, db)
            row = get_request(created["id"], db)
            assert row["status"] == "done" and row["content"] == "помилка ПРРО" and row["agent"] == "test-agent"
        finally:
            db.query(CenterSnapshot).filter(CenterSnapshot.id == PREFIX + created["id"]).delete()
            db.commit()
        for bad in ({"kind": "read", "path": "relative\\x.log"}, {"kind": "read", "path": "C:\\DEV2\\..\\Windows\\x"},
                    {"kind": "delete", "path": "C:\\DEV2"}):
            with pytest.raises(HTTPException):
                create_request(bad, db)
        with pytest.raises(HTTPException):
            get_request("not-a-request", db)
