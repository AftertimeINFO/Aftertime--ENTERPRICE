"""Modular structure (1.20.0: plugin records, extension points) and the plugin «Макети інтерфейсу» (mockups 0.1.0, 1.21.0).

The tables of the records are created inside a transaction that is rolled back: the test leaves the stand's DB unchanged
even before migration 0075 is applied there.
"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins
from app.db import engine, get_db
from app.models import CenterSnapshot
from app.plugins import hooks
from app.plugins.builtin.mockups import backend as mockups
from app.plugins.records import PluginRecord, PluginRecordVersion, RecordStore

PERSON = {"X-Aftertime-Actor": "person"}
AGENT = {"X-Aftertime-Actor": "agent"}


@pytest.fixture()
def db():
    connection = engine.connect()
    transaction = connection.begin()
    PluginRecord.__table__.create(connection, checkfirst=True)
    PluginRecordVersion.__table__.create(connection, checkfirst=True)
    session = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def client(db):
    app = FastAPI()
    plugins.install(app, "1.23.0")
    app.dependency_overrides[get_db] = lambda: db
    state = db.get(CenterSnapshot, "plugin-mockups")
    if state is None:
        db.add(CenterSnapshot(id="plugin-mockups", data={"enabled": True, "settings": {"ui_base": "http://ui"}}))
    else:
        state.data = {**(state.data or {}), "enabled": True, "settings": {**((state.data or {}).get("settings") or {}), "ui_base": "http://ui"}}
    db.commit()
    return TestClient(app)


def test_record_store_versions_and_lock(db):
    store = RecordStore(db, "demo", "docs")
    row = store.put("a", {"x": 1}, author="person")
    assert row.version == 1
    assert store.put("a", {"x": 1}, author="person").version == 1  # same content - no new version
    row = store.put("a", {"x": 2}, author="agent", expect_version=1)
    assert row.version == 2 and row.updated_by == "agent"
    with pytest.raises(Exception) as error:
        store.put("a", {"x": 3}, expect_version=1)
    assert getattr(error.value, "status_code", None) == 409
    assert [item["version"] for item in store.history("a")] == [2, 1]
    assert store.version("a", 1)["data"] == {"x": 1}
    store.archive("a")
    assert store.list() == [] and len(store.list(archived=True)) == 1
    assert RecordStore(db, "other", "docs").get("a") is None  # collections of plugins are separate


def test_manifest_is_valid():
    found = {plugin.id: plugin for plugin in plugins.discover("1.23.0")}
    assert found["mockups"].errors == []
    older = {plugin.id: plugin for plugin in plugins.discover("1.22.0")}
    assert any("1.23.0" in error for error in older["mockups"].errors)


def test_mockup_flow_person_and_agent(client):
    text = "--- Видача ---\nКлієнт: Іван__ВО\n"
    created = client.post("/api/v1/plugins/mockups/forms", json={"title": "Видача", "task_id": "#26100", "text": text}, headers=AGENT).json()
    key = created["key"]
    assert created["status"] == "draft" and created["task_id"] == 26100 and created["created_by"] == "agent"
    assert created["url"] == f"http://ui/#/dev/mockups/forms/{key}"
    assert client.post(f"/api/v1/plugins/mockups/forms/{key}/status", json={"status": "review"}, headers=AGENT).json()["status"] == "review"
    refused = client.post(f"/api/v1/plugins/mockups/forms/{key}/status", json={"status": "approved"}, headers=AGENT)
    assert refused.status_code == 403
    assert client.post(f"/api/v1/plugins/mockups/forms/{key}/status", json={"status": "approved"}).status_code == 403  # no header
    approved = client.post(f"/api/v1/plugins/mockups/forms/{key}/status", json={"status": "approved", "comment": "ок"}, headers=PERSON).json()
    assert approved["status"] == "approved" and approved["decision"]["by"] == "person"
    md = client.get(f"/api/v1/plugins/mockups/forms/{key}/agent.md").text
    assert "Стан: Погоджено" in md and "Клієнт: Іван__ВО" in md and "Мова макетів форм" in md and "не погоджено" not in md
    changed = client.put(f"/api/v1/plugins/mockups/forms/{key}", json={"text": text + "[X] Сертифікат\n", "expect_version": approved["version"]}, headers=AGENT).json()
    assert changed["status"] == "draft" and changed["decision"] is None  # a changed text needs a new approval
    stale = client.put(f"/api/v1/plugins/mockups/forms/{key}", json={"title": "Нова", "expect_version": approved["version"]}, headers=PERSON)
    assert stale.status_code == 409
    history = client.get(f"/api/v1/plugins/mockups/forms/{key}/history").json()
    assert [item["status"] for item in history][:3] == ["draft", "approved", "review"]
    assert "погодження знято" in (history[0]["note"] or "")
    listed = client.get("/api/v1/plugins/mockups/forms", params={"task_id": 26100}).json()
    assert [item["key"] for item in listed] == [key] and "text" not in listed[0]
    assert client.post("/api/v1/plugins/mockups/forms", json={"title": " "}, headers=PERSON).status_code == 422


def test_agent_prompt_hook(client, db):
    assert "mockups" in hooks.contributors("agent_prompt")
    none = hooks.agent_prompt(db, {"task_id": 999001, "title": "x"}, {"contour": "dev", "access": "write"})
    assert len(none) == 1 and "POST http://127.0.0.1:8000/api/v1/plugins/mockups/forms" in none[0]
    assert "лише після того, як людина погодить" in none[0]
    key = client.post("/api/v1/plugins/mockups/forms", json={"title": "Форма Т", "task_id": 999001, "text": "Поле: 1"}, headers=PERSON).json()["key"]
    some = hooks.agent_prompt(db, {"task_id": 999001}, {"contour": "dev", "access": "write"})
    assert f"/forms/{key}/agent.md" in some[0] and "«Форма Т» - Чернетка" in some[0]
    state = db.get(CenterSnapshot, "plugin-mockups")
    state.data = {**state.data, "enabled": False}
    db.commit()
    assert hooks.agent_prompt(db, {"task_id": 999001}, {"contour": "dev"}) == []  # a disabled plugin adds nothing


def test_failing_hook_does_not_break_agent(db):
    hooks.register("devportal", "agent_prompt", lambda *_: 1 / 0)
    try:
        state = db.get(CenterSnapshot, "plugin-devportal")
        enabled = bool(state and (state.data or {}).get("enabled"))
        paragraphs = hooks.agent_prompt(db, {}, {})
        assert all("ZeroDivision" not in item for item in paragraphs)
        if enabled:
            assert "ZeroDivisionError" in hooks.errors["devportal:agent_prompt"]
    finally:
        hooks._registry["agent_prompt"] = [item for item in hooks._registry["agent_prompt"] if item[0] != "devportal"]
    with pytest.raises(ValueError):
        hooks.register("x", "no_such_point", lambda: None)


def test_system_append_takes_plugin_paragraphs():
    from app.plugins.builtin.agents import logic

    text = logic.system_append({"task_id": 1, "title": "Т"}, "DEV", {"access": "write", "contour": "dev"}, "C:\\Tasks\\1",
                               ["Абзац плагіна", "  "])
    lines = text.splitlines()
    work = next(index for index, line in enumerate(lines) if line.startswith("Тимчасові файли"))
    assert lines[work + 1] == "Абзац плагіна" and lines[work + 2].startswith("Наприкінці")
    assert logic.system_append({}, "DEV", {"access": "read", "contour": "dev"}) .count("\n") == 3  # без extra - як раніше


def test_language_memo_served(client):
    text = client.get("/api/v1/plugins/mockups/language").text
    assert "# Мова макетів форм" in text and "--- Видача спорядження ---" in text
    assert mockups.STATUSES["approved"] == "Погоджено"
