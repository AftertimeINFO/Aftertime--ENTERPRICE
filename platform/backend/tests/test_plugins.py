"""Plugins (Aftertime 1.9.0): manifests, state and secrets, the devportal plugin (Bitrix24, read-only)."""

import json
from datetime import UTC, date, datetime

import httpx
import pytest
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.testclient import TestClient

from app import plugins
from app.db import SessionLocal
from app.models import CenterSnapshot, LabSecret
from app.plugins.builtin.devportal.backend import B24Client, B24Error, classify, clean_title, summarize_time, task_view

GOOD = {"id": "demo", "name": "Демо", "version": "0.1.0", "minAppVersion": "1.9.0", "description": "d", "author": "a"}


def test_manifest_rules():
    assert plugins.validate_manifest(GOOD, "1.9.0") == []
    assert "немає поля «author»" in plugins.validate_manifest({**GOOD, "author": ""}, "1.9.0")
    assert any("id:" in e for e in plugins.validate_manifest({**GOOD, "id": "Bad_Id"}, "1.9.0"))
    assert any("потрібен Aftertime 2.0.0" in e for e in plugins.validate_manifest({**GOOD, "minAppVersion": "2.0.0"}, "1.9.0"))
    bad_settings = {**GOOD, "settings": [{"key": "a", "type": "color"}, {"key": "a"}]}
    errors = plugins.validate_manifest(bad_settings, "1.9.0")
    assert any("тип" in e for e in errors) and any("повторюється" in e for e in errors)
    assert any("views" in e for e in plugins.validate_manifest({**GOOD, "views": [{"id": "x"}, {"id": "x"}]}, "1.9.0"))


def test_discover_builtin_and_broken(tmp_path):
    (tmp_path / "broken").mkdir()
    (tmp_path / "broken" / "plugin.json").write_text("{", encoding="utf-8")
    (tmp_path / "twin").mkdir()
    (tmp_path / "twin" / "plugin.json").write_text(json.dumps({**GOOD, "id": "devportal"}), encoding="utf-8")
    found = {p.folder.name: p for p in plugins.discover("1.10.0", [plugins.BUILTIN_DIR, tmp_path])}
    assert found["devportal"].errors == []
    assert found["broken"].errors and "plugin.json" in found["broken"].errors[0]
    assert any("уже зайнятий" in e for e in found["twin"].errors)


def _app() -> FastAPI:
    app = FastAPI()
    plugins.install(app, "1.10.0")
    return app


def _cleanup(db):
    db.query(CenterSnapshot).filter(CenterSnapshot.id == "plugin-devportal").delete()
    db.query(LabSecret).filter(LabSecret.name.like("plugin.devportal.%")).delete(synchronize_session=False)
    db.commit()


def _saved_state(db):
    """The plugin's real state and secrets in this database (1.10.0: the test runs on the stand's DB - keep them)."""
    row = db.get(CenterSnapshot, "plugin-devportal")
    secrets = [(s.name, s.value, s.description) for s in db.query(LabSecret).filter(LabSecret.name.like("plugin.devportal.%"))]
    return (dict(row.data) if row else None), secrets


def _restore(db, saved):
    data, secrets = saved
    _cleanup(db)
    if data is not None:
        db.add(CenterSnapshot(id="plugin-devportal", data=data))
    for name, value, description in secrets:
        db.add(LabSecret(name=name, value=value, description=description))
    db.commit()


def test_enable_settings_and_secrets_never_returned():
    with SessionLocal() as db:
        original = _saved_state(db)
        _cleanup(db)
    client = TestClient(_app())
    try:
        listed = {item["id"]: item for item in client.get("/api/v1/plugins").json()}
        assert listed["devportal"]["enabled"] is False and listed["devportal"]["has_backend"] is True
        # disabled: the plugin API refuses
        assert client.get("/api/v1/plugins/devportal/tasks").status_code == 409
        assert client.put("/api/v1/plugins/devportal", json={"enabled": True}).json()["enabled"] is True
        # enabled, no webhook yet
        response = client.get("/api/v1/plugins/devportal/tasks")
        assert response.status_code == 409 and "вебхук" in response.json()["detail"]
        saved = client.put("/api/v1/plugins/devportal/settings",
                           json={"values": {"webhook": "https://b24.example/rest/1/secret-code/", "days": "7"}}).json()
        assert saved["secrets"] == {"webhook": True} and saved["settings"]["days"] == 7
        assert "secret-code" not in json.dumps(client.get("/api/v1/plugins").json())
        # empty secret keeps the value, null removes it
        client.put("/api/v1/plugins/devportal/settings", json={"values": {"webhook": ""}})
        assert {item["id"]: item for item in client.get("/api/v1/plugins").json()}["devportal"]["secrets"]["webhook"] is True
        assert client.put("/api/v1/plugins/devportal/settings", json={"values": {"nope": 1}}).status_code == 422
        removed = client.put("/api/v1/plugins/devportal/settings", json={"values": {"webhook": None}}).json()
        assert removed["secrets"] == {"webhook": False}
    finally:
        with SessionLocal() as db:
            _restore(db, original)


def test_types_and_titles():
    assert classify("[INCIDENT]: Помилка") == "incident"
    assert classify("[INDICENT] Не закривається касова зміна") == "incident"
    assert classify("[CHANGE] Інтеграція") == "change"
    assert classify("[PROBLEM]: Вимкнути") == "problem"
    assert classify("[PROJECT] Сезон") == "project"
    assert classify("Допрацювання API") == "other"
    assert clean_title("[CHANGE]: Зміна форми") == "Зміна форми"


def test_task_view_overdue_and_link():
    now = datetime(2026, 11, 28, 12, tzinfo=UTC)
    row = task_view({"id": "1", "title": "[CHANGE] X", "realStatus": "2", "stageId": "5", "groupId": "168",
                     "deadline": "2026-11-27T18:00:00+02:00", "responsibleId": "249", "timeSpentInLogs": "60"},
                    {5: "Розробка"}, "https://p", now)
    assert row["overdue"] and row["stage"] == "Розробка" and row["type"] == "change" and row["open"]
    assert row["url"] == "https://p/company/personal/user/249/tasks/task/view/1/"
    closed = task_view({"id": "2", "title": "x", "realStatus": "5", "deadline": "2026-11-01T00:00:00+02:00"}, {}, "https://p", now)
    assert not closed["overdue"] and not closed["open"]


def test_time_by_day_marks_bulk_entries():
    entries = [
        {"TASK_ID": "1", "USER_ID": "249", "SECONDS": "3600", "CREATED_DATE": "2026-11-27T10:00:00+02:00"},
        {"TASK_ID": "1", "USER_ID": "249", "SECONDS": "28800", "CREATED_DATE": "2026-11-27T23:00:00+02:00"},
        {"TASK_ID": "2", "USER_ID": "413", "SECONDS": "600", "CREATED_DATE": "2026-11-27T11:00:00+02:00"},
        {"TASK_ID": "2", "USER_ID": "249", "SECONDS": "600", "CREATED_DATE": "2026-11-20T11:00:00+02:00"},
    ]
    tasks = {1: {"name": "Окуляри", "type": "change"}, 2: {"name": "Інше"}}
    summary = summarize_time(entries, tasks, {249}, date(2026, 11, 26), date(2026, 11, 28))
    assert [d["date"] for d in summary["days"]] == ["2026-11-26", "2026-11-27", "2026-11-28"]
    day = summary["days"][1]
    assert day["seconds"] == 32400 and day["bulk"] and day["items"][0]["bulk"]
    assert summary["total_seconds"] == 32400  # other people and days outside the period are not counted


def test_client_paginates_and_reports_errors():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append((request.url.path, body))
        if request.url.path.endswith("tasks.task.list.json"):
            if body["start"] == 0:
                return httpx.Response(200, json={"result": {"tasks": [{"id": "1"}]}, "next": 50})
            return httpx.Response(200, json={"result": {"tasks": [{"id": "2"}]}})
        if request.url.path.endswith("batch.json"):
            return httpx.Response(200, json={"result": {"result": {k: [{"ID": k}] for k in body["cmd"]}, "result_error": []}})
        return httpx.Response(401, json={"error": "INVALID_CREDENTIALS", "error_description": "Invalid request credentials"})

    b24 = B24Client("https://p.example/rest/1/code/", transport=httpx.MockTransport(handler))
    assert [t["id"] for t in b24.tasks({})] == ["1", "2"]
    assert len(b24.batch({f"t{i}": "task.elapseditem.getlist?TASKID=1" for i in range(120)})) == 120
    assert sum(1 for path, _ in calls if path.endswith("batch.json")) == 3
    with pytest.raises(B24Error, match="INVALID_CREDENTIALS"):
        b24.call("profile")
    with pytest.raises(B24Error):
        B24Client("https://p.example/not-a-webhook")
