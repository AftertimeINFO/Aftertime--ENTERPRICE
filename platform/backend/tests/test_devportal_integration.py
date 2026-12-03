"""«Задачі Bitrix24» 0.20.0 (Aftertime 1.81.0): the tasks are kept in Aftertime, a task manager is connected by an
integration module; when the module fails, the tasks of the last synchronization are shown. Colors of stages and
statuses are set in the settings of the module. Runs on a separate *_test database, in a rolled-back transaction."""

import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins, secret_store
from app.db import engine as db_engine, get_db
from app.models import CenterSnapshot
from app.plugins.builtin.devportal import backend as devportal
from app.plugins.builtin.devportal import integration as tm

BASE = "/api/v1/plugins/devportal"
TASK = {"id": "26126", "title": "[CHANGE]: Комірка зберігання", "status": "2", "realStatus": "2", "stageId": "3414", "groupId": "168",
        "responsibleId": "249", "deadline": "2026-11-30T23:55:00+02:00", "timeSpentInLogs": "5043", "changedDate": "2026-12-03T14:35:26+02:00",
        "responsible": {"id": "249", "name": "Костянтин Коваленко", "icon": "/upload/k.jpg", "link": "/company/personal/user/249/"}}


@pytest.fixture()
def api(monkeypatch):
    if not str(db_engine.url.database or "").endswith("_test"):
        pytest.skip("лише на окремій базі *_test (DATABASE_URL=…/aftertime_test)")
    connection = db_engine.connect()
    outer = connection.begin()
    db = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    db.merge(CenterSnapshot(id="plugin-devportal", data={"enabled": True, "settings": {"user_ids": "249"}}))
    db.commit()
    state = {"down": False, "stage": "3414", "moves": []}

    def handle(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1].removesuffix(".json")
        if state["down"]:
            raise httpx.ConnectError("down")
        body = json.loads(request.content or b"{}")
        if method == "tasks.task.list":
            return httpx.Response(200, json={"result": {"tasks": [{**TASK, "stageId": state["stage"]}]}})
        if method == "task.stages.get":
            return httpx.Response(200, json={"result": {"3414": {"ID": "3414", "TITLE": "Тестування", "SORT": "300"},
                                                        "3413": {"ID": "3413", "TITLE": "Розробка", "SORT": "200"}}})
        if method == "task.stages.movetask":
            state["moves"].append(body)
            state["stage"] = str(body["stageId"])
            return httpx.Response(200, json={"result": True})
        if method == "tasks.task.get":
            return httpx.Response(200, json={"result": {"task": {"id": "26126", "stageId": state["stage"], "taskControl": state.get("control", "N"),
                                                                 "status": state.get("status", "2"), "realStatus": state.get("status", "2")}}})
        if method == "tasks.task.update":
            state.setdefault("updates", []).append(body)
            state["control"] = body["fields"].get("TASK_CONTROL", state.get("control", "N"))
            return httpx.Response(200, json={"result": {"task": {}}})
        if method == "tasks.task.complete":
            state["status"] = "4" if state.get("control") == "Y" else "5"
            return httpx.Response(200, json={"result": {"task": {}}})
        return httpx.Response(200, json={"result": {}})

    real_client, real_get = devportal.B24Client, secret_store.get
    monkeypatch.setattr(devportal, "B24Client", lambda webhook, **_: real_client(webhook, transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(secret_store, "get", lambda db_, name: "https://b24.test/rest/1/code/" if name == "plugin.devportal.webhook" else real_get(db_, name))
    monkeypatch.setattr(devportal.threading, "Thread", lambda *a, **k: type("No", (), {"start": lambda self: None})())
    app = FastAPI()
    plugins.install(app, "1.81.0")
    app.dependency_overrides[get_db] = lambda: db
    try:
        yield TestClient(app), db, state
    finally:
        db.close()
        outer.rollback()
        connection.close()


def test_tasks_are_kept_and_shown_when_the_module_fails(api):
    client, db, state = api
    data = client.get(f"{BASE}/tasks?refresh=true").json()
    row = data["tasks"][0]
    assert data["stale"] is False and data["integration"]["id"] == "bitrix24" and "timer" in data["integration"]["capabilities"]
    assert row["key"] == "bitrix24:26126" and row["stage"] == "Тестування" and row["status_code"] == "2"
    assert row["responsible_icon"] == "https://b24.test/upload/k.jpg" and row["responsible_id"] == 249
    assert tm.TaskStore(db, "devportal").load_list("bitrix24", "open:14:249")["tasks"][0]["id"] == 26126
    state["down"] = True  # Bitrix24 is down: the stored tasks, marked stale
    data = client.get(f"{BASE}/tasks?refresh=true").json()
    assert data["stale"] is True and "недоступний" in data["problem"] and data["tasks"][0]["id"] == 26126


def test_colors_of_stages_and_statuses(api):
    client, _db, _state = api
    client.get(f"{BASE}/tasks?refresh=true")
    colors = client.get(f"{BASE}/colors").json()
    statuses = {item["key"]: item for item in colors["statuses"]}
    assert statuses["3"]["color"] == "#4ea3ff" and statuses["3"]["set"] is False and len(statuses) == 7
    assert {item["title"] for item in colors["stages"]} == {"Тестування"}
    colors = client.put(f"{BASE}/colors", json={"statuses": {"3": "#112233", "4": "red"}, "stages": {"Тестування": "#abcdef"}}).json()
    statuses = {item["key"]: item for item in colors["statuses"]}
    assert statuses["3"]["color"] == "#112233" and statuses["3"]["set"] is True
    assert statuses["4"]["set"] is False  # «red» is not #rrggbb: the default stays
    assert colors["stages"][0]["color"] == "#abcdef"
    assert client.get(f"{BASE}/tasks").json()["colors"]["stages"][0]["color"] == "#abcdef"


def test_unknown_module_does_not_break_the_api(api):
    client, db, _state = api
    db.merge(CenterSnapshot(id="plugin-devportal", data={"enabled": True, "settings": {"integration": "clickup"}}))
    db.commit()
    response = client.get(f"{BASE}/integration")
    assert response.status_code == 409 and "clickup" in response.json()["detail"]


def test_module_interface():
    module = tm.make({}, lambda key: "")
    assert module.id == "bitrix24" and module.configured().startswith("Не задано вебхук")
    assert module.default_colors()["statuses"]["5"] == "#43d17a"
    assert tm.auto_color("Розробка") == tm.auto_color("Розробка") and tm.auto_color("x").startswith("#")


def test_types_are_set_by_a_person_and_applied_at_once(api):
    # 0.20.0: «[BUG] Помилка при закритті програми» (task 26196) - type «bug» out of the box; a person adds and orders types
    from app.plugins.builtin.devportal import backend as module

    assert module.classify("[BUG] Помилка при закритті програми") == "bug"
    client, _db, _state = api
    data = client.get(f"{BASE}/config/types").json()
    assert [item["key"] for item in data["types"]][:2] == ["incident", "bug"] and data["custom"] is False
    bad = client.put(f"{BASE}/config/types", json={"types": [{"key": "Bad Key", "title": "", "prefixes": "", "color": "red"}]})
    assert bad.status_code == 422 and "ключ" in bad.json()["detail"]
    saved = client.put(f"{BASE}/config/types", json={"types": [
        {"key": "change", "title": "Зміни", "prefixes": "CHANGE, CR", "color": "#112233"},
        {"key": "hotfix", "title": "Термінові", "prefixes": ["HOTFIX"], "color": "#ff0000"}]}).json()
    assert saved["custom"] is True and saved["types"][0]["prefixes"] == ["CHANGE", "CR"]
    tasks = client.get(f"{BASE}/tasks?refresh=true").json()
    assert tasks["type_order"] == ["change", "hotfix", "other"] and tasks["types"]["change"] == "Зміни"
    assert tasks["tasks"][0]["type"] == "change" and tasks["type_colors"]["hotfix"] == "#ff0000"
    assert module.classify("[CR]: щось") == "change" and module.classify("[BUG] x") == "other"
    reset = client.put(f"{BASE}/config/types", json={"reset": True}).json()
    assert reset["custom"] is False and module.classify("[BUG] x") == "bug"



def test_stage_is_changed_from_aftertime(api):
    # 0.21.0: the stage of a task is changed in the list - task.stages.movetask, read back, kept in Aftertime at once
    client, db, state = api
    client.get(f"{BASE}/tasks?refresh=true")
    stages = client.get(f"{BASE}/tasks/26126/stages").json()
    assert [item["title"] for item in stages["stages"]] == ["Розробка", "Тестування"] and stages["current"] == 3414
    assert stages["stages"][0]["color"] == "#4ea3ff"
    moved = client.post(f"{BASE}/tasks/26126/stage", json={"stage_id": 3413}).json()
    assert moved["stage"] == "Розробка" and state["moves"] == [{"id": 26126, "stageId": 3413}]
    assert tm.TaskStore(db, "devportal").load_list("bitrix24", "open:14:249")["tasks"][0]["stage"] == "Розробка"
    assert client.post(f"{BASE}/tasks/26126/stage", json={"stage_id": 999}).status_code == 502   # not a stage of the project
    assert client.get(f"{BASE}/tasks/1/stages").status_code == 404                                 # not kept in Aftertime



def test_task_is_completed_with_the_control_of_the_creator(api):
    # 0.22.0: «Завершити» - TASK_CONTROL switched on first, then tasks.task.complete: «Очікує на контроль», kept in Aftertime
    client, db, state = api
    client.get(f"{BASE}/tasks?refresh=true")
    done = client.post(f"{BASE}/tasks/26126/complete").json()
    assert done["status"] == 4 and done["status_title"] == "Очікує на контроль" and done["control"] == "увімкнено перед завершенням"
    assert state["updates"] == [{"taskId": 26126, "fields": {"TASK_CONTROL": "Y"}}]
    kept = tm.TaskStore(db, "devportal").load_list("bitrix24", "open:14:249")["tasks"][0]
    assert kept["status"] == 4 and kept["open"] is False
