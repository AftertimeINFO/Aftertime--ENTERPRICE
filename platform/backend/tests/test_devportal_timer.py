"""«Задачі Bitrix24» 0.17.0 (Aftertime 1.71.0): the button of the time counter drives the timer of Bitrix24 itself -
tasks.v2.Task.Tracking.Timer.start / .stop with ``{"task": {"id": N}}`` (as the card of Bitrix24 does, seen 03.12 on task
26126), the state comes from tasks.v2.Task.get (``timers``, ``allowsTimeTracking``, ``rights.timeTracking``).
Runs on a separate *_test database, in a rolled-back transaction (like test_hooks)."""

import json
import time

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins, secret_store
from app.db import engine as db_engine, get_db
from app.models import CenterSnapshot
from app.plugins.builtin.devportal import backend as devportal

BASE = "/api/v1/plugins/devportal"


class FakeTimer:
    def __init__(self):
        self.calls, self.timers, self.tracking, self.status = [], [], True, "pending"

    def __call__(self, method: str, body: dict) -> dict:
        self.calls.append((method, body))
        if method == "profile":
            return {"result": {"ID": "249"}}
        if method == "tasks.v2.Task.get":
            return {"result": {"id": body["task"]["id"], "status": self.status, "timers": self.timers, "timeSpent": 5043,
                               "allowsTimeTracking": self.tracking, "rights": {"timeTracking": self.tracking, "edit": getattr(self, "edit", True)}}}
        if method == "tasks.task.update":
            self.tracking = body["fields"].get("ALLOW_TIME_TRACKING") == "Y" or self.tracking
            return {"result": {"task": {}}}
        if method == "tasks.v2.Task.Tracking.Timer.start":
            self.timers, self.status = [{"userId": 249, "taskId": body["task"]["id"], "startedAtTs": int(time.time()) - 90, "seconds": 0}], "in_progress"
            return {"result": {}}
        if method == "tasks.v2.Task.Tracking.Timer.stop":
            self.timers = []
            return {"result": {}}
        return {"error": "ERROR_METHOD_NOT_FOUND", "error_description": method}


@pytest.fixture()
def timer_api(monkeypatch):
    if not str(db_engine.url.database or "").endswith("_test"):
        pytest.skip("лише на окремій базі *_test (DATABASE_URL=…/aftertime_test)")
    connection = db_engine.connect()
    outer = connection.begin()
    db = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    db.merge(CenterSnapshot(id="plugin-devportal", data={"enabled": True, "settings": {}}))
    db.commit()
    fake = FakeTimer()

    def handle(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1].removesuffix(".json")
        return httpx.Response(200, json=fake(method, json.loads(request.content or b"{}")))

    real_client, real_get = devportal.B24Client, secret_store.get
    monkeypatch.setattr(devportal, "B24Client", lambda webhook, **_: real_client(webhook, transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(secret_store, "get", lambda db_, name: "https://b24.test/rest/1/code/" if name == "plugin.devportal.webhook" else real_get(db_, name))
    monkeypatch.setattr(devportal.threading, "Thread", lambda *a, **k: type("No", (), {"start": lambda self: None})())
    app = FastAPI()
    plugins.install(app, "1.71.0")
    app.dependency_overrides[get_db] = lambda: db
    try:
        yield TestClient(app), fake
    finally:
        db.close()
        outer.rollback()
        connection.close()


def test_button_drives_the_timer_of_bitrix24(timer_api):
    client, fake = timer_api
    view = client.get(f"{BASE}/tasks/26126/timer").json()
    assert view["running"] is False and view["allowed"] is True and view["time_spent"] == 5043
    view = client.post(f"{BASE}/tasks/26126/timer/start").json()
    assert ("tasks.v2.Task.Tracking.Timer.start", {"task": {"id": 26126}}) in fake.calls
    assert view["running"] is True and view["status"] == "in_progress" and view["started_at"]
    view = client.post(f"{BASE}/tasks/26126/timer/stop").json()
    assert ("tasks.v2.Task.Tracking.Timer.stop", {"task": {"id": 26126}}) in fake.calls and view["running"] is False
    assert not [m for m, _ in fake.calls if m == "task.elapseditem.add"]  # the entry of time is made by Bitrix24 itself


def test_timer_of_another_person_is_not_ours_and_no_tracking_disables(timer_api):
    client, fake = timer_api
    fake.timers = [{"userId": 413, "taskId": 7, "startedAtTs": int(time.time()), "seconds": 0}]
    assert client.get(f"{BASE}/tasks/7/timer").json()["running"] is False
    fake.tracking = False
    view = client.get(f"{BASE}/tasks/7/timer").json()
    assert view["allowed"] is False and "облік часу" in view["reason"]


def test_error_of_bitrix24_is_502(timer_api, monkeypatch):
    client, fake = timer_api
    real = fake.__call__
    monkeypatch.setattr(FakeTimer, "__call__", lambda self, m, b: {"error": "ACCESS_DENIED", "error_description": "no"} if m.endswith("Timer.start") else real(m, b))
    response = client.post(f"{BASE}/tasks/7/timer/start")
    assert response.status_code == 502 and "Таймер Bitrix24" in response.json()["detail"]



def test_start_switches_the_time_tracking_on(timer_api):
    # 1.85.0: a task without the time tracking - the start switches it on (right to edit), then starts the timer
    client, fake = timer_api
    fake.tracking = False
    view = client.get(f"{BASE}/tasks/7/timer").json()
    assert view["allowed"] is False and view["can_enable"] is True and "запуск увімкне" in view["reason"]
    view = client.post(f"{BASE}/tasks/7/timer/start").json()
    assert ("tasks.task.update", {"taskId": 7, "fields": {"ALLOW_TIME_TRACKING": "Y"}}) in fake.calls and view["running"] is True
    fake.tracking, fake.edit, fake.timers = False, False, []
    response = client.post(f"{BASE}/tasks/7/timer/start")
    assert response.status_code == 403 and "прав" in response.json()["detail"]
