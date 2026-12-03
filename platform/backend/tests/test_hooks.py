"""Hooks plugin (Aftertime 1.32.0): the stages of a task are done by Aftertime - the rules without a database, the
decision on the agent's calls and the run of the hooks «Розробка», «Оновлення бази», «Закриття задачі» with a fake
Bitrix24, a fake EDT-MCP and a fake bridge (the API tests run on a separate *_test database, in a rolled-back transaction).
"""

from contextlib import contextmanager
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins, secret_store
from app.api.agent import require_agent
from app.db import engine as db_engine, get_db
from app.models import CenterSnapshot, LabAgent, LabPipelineJob
from app.plugins.builtin.agents.models import TABLES, AgentEvent, AgentSession
from app.plugins.builtin.hooks import backend as hooks_backend
from app.plugins.builtin.hooks import engine
from app.plugins.builtin.agents import policy


def asked_body(url: str, version: str) -> dict:
    return {"tool": "Bash", "input": {"command": f'curl -s -X POST "{url}" -d \'{{"version": "{version}"}}\''}}

URL = "http://127.0.0.1:8000/api/v1/plugins/hooks/sessions/s-1/run/update"


def no_webhook(monkeypatch):
    """1.67.0: the webhook of Bitrix24 comes from the secret store; the tests see none."""
    real = secret_store.get
    monkeypatch.setattr(secret_store, "get", lambda db, name: None if name == "plugin.devportal.webhook" else real(db, name))


def test_request_of_the_agent_is_recognised():
    assert engine.requested_hook("Bash", {"command": f'curl -s -X POST "{URL}" -d \'{{"version": "1.2.3.4"}}\''}) == ("s-1", "update")
    # 1.65.0: the token of the session in the command (an environment variable, not a substitution)
    assert engine.requested_hook("Bash", {"command": f'curl -s -X POST "{URL}"{engine.AUTH} -H "Content-Type: application/json" -d \'{{}}\''}) == ("s-1", "update")
    assert "$AFTERTIME_SESSION_TOKEN" in engine.prompt("s-1", "http://127.0.0.1:8000/api/v1", [
        {"id": "update", "title": "Оновлення", "event": "request", "actions": [{"type": "edt_update"}]}])
    assert engine.requested_hook("Bash", {"command": f'curl -s -X POST "{URL}" -d \'{{"summary": "a; b | c"}}\''}) == ("s-1", "update")
    assert engine.requested_hook("PowerShell", {"command": f"Invoke-RestMethod -Method Post -Uri '{URL}' -Body '{{}}'"}) == ("s-1", "update")
    for command in (f'curl -X POST "{URL}"; rm -rf x', f'curl -X POST "{URL}" -d "$(cat x)"', f'curl -X POST "{URL}" > out',
                    f"wget {URL}", f'curl "{URL}" "{URL.replace("s-1", "s-2")}"', f'curl -X POST "{URL}" && echo ok'):
        assert engine.requested_hook("Bash", {"command": command}) is None, command
    assert engine.requested_hook("Read", {"command": f"curl {URL}"}) is None
    assert engine.touches_update("mcp__edt__update_database") and not engine.touches_update("mcp__edt__get_applications")


def test_hooks_are_validated_and_params_checked():
    hooks = engine.defaults()
    assert [hook["id"] for hook in hooks] == ["start", "update", "review", "close"]  # 0.7.0: «Передача на перевірку»
    assert all(not engine.normalize(hook)[1] for hook in hooks)
    _, errors = engine.normalize({"id": "X", "event": "never", "actions": [{"type": "rm"}]})
    assert len(errors) >= 3
    assert engine.check_params(hooks[3], {}) == ({}, [])  # 0.3.0: the standard closing needs no text
    params, errors = engine.check_params(hooks[3], {"summary": "Зроблено A"})
    assert not errors and params == {"summary": "Зроблено A"}
    values = engine.closing_values(26090, "Назва", "", "1.2.3.4", "30.11.2026")
    assert engine.render("Claude Code (ШІ): {summary}", values) == "Claude Code (ШІ): Назва"
    assert engine.render("Виконано: {summary}.{version_line} Прошу перевірити.", values) == "Виконано: Назва. Версія конфігурації 1.2.3.4. Прошу перевірити."
    assert engine.render("{summary}.{version_line}{nope}", engine.closing_values(1, "T", "Зроблено.", None, "")) == "Зроблено."
    assert engine.check_params(hooks[1], {"version": "1.2"})[0] == {"version": "1.2"}
    assert engine.check_params(hooks[1], {"version": "v1"})[1]
    assert engine.applies(hooks[1], "dev") and not engine.applies(hooks[1], "test")


def test_host_scripts_and_prompt():
    stop = "\n".join(engine.host_script(engine.action_view({"type": "apache_stop"}), {}))
    assert "Stop-Apache2.4-SKI" in stop and "'Stopped'" in stop
    start = "\n".join(engine.host_script(engine.action_view({"type": "apache_start"}), {}))
    assert "Restart-Apache2.4-SKI" in start and "'Running'" in start
    version = "\n".join(engine.host_script(engine.action_view({"type": "version_check"}), {"version": "1.2.3.4"}))
    assert "'1.2.3.4'" in version and "exit 2" in version and "Адміністратор:" in version
    assert engine.found_version("x\nConfigVersion: 1.90.4.1\n") == "1.90.4.1"
    text = engine.prompt("s-1", "http://127.0.0.1:8000/api/v1", engine.defaults())
    assert "update_database заборонено" in text and "/sessions/s-1/run/update" in text and "/sessions/s-1/run/close" in text
    assert engine.prompt("s-1", "x", [engine.defaults()[0]]) is None


def test_stages_go_in_order():
    ok = {"status": "success"}
    working = engine.stage_access({}, False, True, developed=False)  # 0.3.0: «Розробка» is in work until «Завершено»
    assert working["development"]["state"] == "active" and working["development"]["available"]
    assert not working["update"]["available"] and not working["close"]["available"] and "завершіть розробку" in working["update"]["note"]
    assert engine.stage_access({}, False, True)["development"] == {"state": "done", "available": False, "completed": True, "note": ""}
    assert engine.stage_access({"update": ok}, False, True)["update"]["completed"]
    first = engine.stage_access({}, False, True)
    assert first["update"]["available"] and not first["close"]["available"] and "Спершу оновіть" in first["close"]["note"]
    updated = engine.stage_access({"update": ok}, False, True)
    # 0.4.0: after the update - «Перевірка» (на перевірці), the closing waits for «Пройдено»
    assert not updated["update"]["available"] and updated["review"]["available"] and updated["review"]["state"] == "review"
    assert not updated["close"]["available"] and "пройдіть перевірку" in updated["close"]["note"]
    assert not first["review"]["available"] and "Спершу оновіть" in first["review"]["note"]
    passed = engine.stage_access({"update": ok}, False, True, reviewed=True)
    assert passed["review"]["completed"] and not passed["review"]["available"] and passed["close"]["available"]
    changed = engine.stage_access({"update": ok}, True, True, reviewed=True)
    assert changed["update"]["available"] and not changed["review"]["available"] and not changed["close"]["available"]
    returned = engine.stage_access({"update": ok}, False, True, developed=False, reviewed=True)
    assert returned["development"]["state"] == "active" and not returned["review"]["available"] and not returned["close"]["available"]
    closed = engine.stage_access({"update": ok, "close": ok}, False, True)
    assert not closed["close"]["available"] and closed["close"]["note"] == "Задачу закрито" and closed["review"]["completed"]
    assert not engine.stage_access({"update": {"status": "running"}}, False, True)["update"]["available"]
    no_update = engine.stage_access({}, False, False)  # no update hook: the check is open at once
    assert no_update["review"]["available"] and not no_update["close"]["available"]
    assert engine.stage_access({}, False, False, reviewed=True)["close"]["available"]
    # 0.7.0: «Перевірка» may have a hook of the event «stage_opened» (only that stage has it)
    assert not engine.normalize({"id": "x1", "stage": "review", "event": "stage_opened", "actions": [{"type": "b24_stage"}]})[1]
    assert engine.normalize({"id": "x3", "stage": "close", "event": "stage_opened", "actions": [{"type": "b24_stage"}]})[1]
    review_hook = next(hook for hook in engine.defaults() if hook["stage"] == "review")
    assert review_hook["event"] == "stage_opened" and review_hook["contours"] == ["dev"] and review_hook["actions"][0]["stage"] == "Тестування"
    assert not engine.normalize(review_hook)[1] and engine.normalize(review_hook)[0]["confirm"] is False
    # 0.5.0: «Архівування» - only after the closing; a person's stage without a hook
    assert not updated["archive"]["available"] and "закрийте задачу" in updated["archive"]["note"]
    assert closed["archive"]["available"] and not closed["archive"]["completed"]
    # 0.8.0 (вимога користувача 30.11): «В архів» - only after «Затвердити» of the creator (Bitrix24 status 5)
    control = engine.stage_access({"update": ok, "close": ok}, False, True, task_status=4)
    assert control["archive"]["state"] == "control" and not control["archive"]["available"]
    assert "Затвердити" in control["archive"]["note"] and control["close"]["completed"]
    unknown = engine.stage_access({"update": ok, "close": ok}, False, True, task_status=None, status_problem="timeout")
    assert not unknown["archive"]["available"] and "timeout" in unknown["archive"]["note"]
    reopened = engine.stage_access({"update": ok, "close": ok}, False, True, task_status=3)
    assert not reopened["archive"]["available"] and "Виконується" in reopened["archive"]["note"]
    gone = engine.stage_access({"update": ok, "close": ok}, False, True, archived=True)
    assert gone["archive"]["completed"] and not gone["archive"]["available"]
    assert engine.normalize({"id": "x2", "stage": "archive", "actions": [{"type": "b24_stage"}]})[1]
    assert engine.edt_changed(["Read", "mcp__edt__write_module_source"]) and not engine.edt_changed(["mcp__edt__get_applications"])


# ---------------------------------------------------------------- API with fakes


class FakeB24:
    def __init__(self):
        self.calls = []
        self.stage, self.control, self.status = 3408, "N", 3

    def call(self, method, params=None):
        self.calls.append((method, params))
        if method == "tasks.task.get":
            return {"result": {"task": {"id": "26090", "groupId": "168", "stageId": str(self.stage), "chatId": "0",
                                        "taskControl": self.control, "status": str(self.status)}}}
        if method == "task.stages.get":
            return {"result": {"3408": {"ID": "3408", "TITLE": "Нові"}, "3413": {"ID": "3413", "TITLE": "Розробка"},
                               "3414": {"ID": "3414", "TITLE": "Тестування"}}}
        if method == "task.stages.movetask":
            self.stage = params["stageId"]
            return {"result": True}
        if method == "tasks.task.update":
            self.control = params["fields"]["TASK_CONTROL"]
            return {"result": {"task": {}}}
        if method == "tasks.task.complete":
            self.status = 4 if self.control == "Y" else 5
            return {"result": {"task": {}}}
        return {"result": len(self.calls)}


@pytest.fixture()
def hooks_api(monkeypatch):
    if not str(db_engine.url.database or "").endswith("_test"):
        pytest.skip("тести хуків - лише на окремій базі *_test (DATABASE_URL=…/aftertime_test)")
    connection = db_engine.connect()
    outer = connection.begin()
    for table in TABLES:
        table.create(connection, checkfirst=True)
    db = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    db.merge(CenterSnapshot(id="plugin-agents", data={"enabled": True, "settings": {
        "profiles": '{"dev": {"access": "write", "lock": "edt:CORE_DEV"}}'}}))
    db.merge(CenterSnapshot(id="plugin-hooks", data={"enabled": True, "settings": {}}))
    connection.exec_driver_sql("DELETE FROM center_snapshots WHERE id = 'hooks-config' OR id LIKE 'hooks-run:%%'")
    connection.exec_driver_sql("DELETE FROM center_snapshots WHERE id LIKE 'agents-runner%%' OR id LIKE 'agents-limit%%'")
    db.commit()
    fake = FakeB24()

    @contextmanager
    def same_session():
        yield db

    class Inline:  # the run happens in the request: the test sees its end
        def __init__(self, target, args, **_):
            self.target, self.args = target, args

        def start(self):
            self.target(*self.args)

    monkeypatch.setattr(hooks_backend, "SessionLocal", same_session)
    monkeypatch.setattr(hooks_backend.threading, "Thread", Inline)
    monkeypatch.setattr(hooks_backend, "b24", lambda _db: fake)
    app = FastAPI()
    plugins.install(app, "1.45.0")  # «Хуки задач» 0.5.0 need 1.44.0: with an older version the plugin was not installed
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[require_agent] = lambda: LabAgent(id="t", name="runner-test", token_hash="x")
    try:
        yield TestClient(app), db, fake
    finally:
        db.close()
        outer.rollback()
        connection.close()


def test_stages_of_a_task(hooks_api, monkeypatch):
    client, db, fake = hooks_api
    agents, base = "/api/v1/plugins/agents", "/api/v1/plugins/hooks"
    no_webhook(monkeypatch)  # no webhook: the task is not read
    session = client.post(f"{agents}/sessions", json={"prompt": "Зроби", "contour": "dev", "task_id": 26090, "title": "T"}).json()
    # «Розробка»: the session for a task moves the task to the stage of development
    stages = client.get(f"{base}/sessions/{session['id']}/stages").json()
    development = stages["stages"][0]
    assert development["state"] == "active" and development["last"]["status"] == "success", development
    assert "«Нові» -> «Розробка»" in development["last"]["steps"][0]["detail"] and fake.stage == 3413
    assert stages["stages"][1]["available"] is False  # the update waits for «Завершено»
    client.post(f"{base}/sessions/{session['id']}/development", json={"done": True})
    stages = client.get(f"{base}/sessions/{session['id']}/stages").json()
    assert stages["stages"][0]["state"] == "done" and stages["stages"][0]["completed"] and stages["stages"][1]["available"]
    assert stages["close_preview"]["time"] == "Claude Code (ШІ): T"

    # the agent: update_database of EDT-MCP is denied, its request to the hook goes to a person
    turn = client.post(f"{agents}/runner/claim").json()
    assert "/run/update" in turn["system_append"]
    denied = client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide", json={"tool": "mcp__edt__update_database", "input": {}}).json()
    assert denied["decision"] == "deny" and denied["layer"] == "плагін hooks" and "/run/update" in denied["reason"]
    url = f"http://127.0.0.1:8000/api/v1/plugins/hooks/sessions/{session['id']}/run/update"
    asked = client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide",
                        json={"tool": "Bash", "input": {"command": f'curl -s -X POST "{url}" -d \'{{"version": "1.2.3.4"}}\''}}).json()
    assert asked["decision"] == "ask" and "Оновлення бази" in asked["reason"]
    other = client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide",
                        json={"tool": "Bash", "input": {"command": f'curl -s -X POST "{url.replace(session["id"], "x-1")}"'}}).json()
    assert other["decision"] == "deny"
    # 1.45.0: «Дозволити й запам'ятати» - one rule for every session, task and version; the next request is not asked
    draft = asked["suggest"][0]
    assert draft == {**draft, "kind": "hook", "pattern": "update", "decision": "allow"} and session["id"] not in draft["title"], asked
    # a general «curl» command rule does not silence the hook: it asks on purpose
    curl = client.post(f"{agents}/policy/rules", json={"kind": "command", "tool": "^Bash$", "pattern": "curl", "decision": "allow"}).json()
    assert client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide", json=asked_body(url, "1.2.3.5")).json()["decision"] == "ask"
    rule = client.post(f"{agents}/policy/rules", json={**draft, "contour": "*"}).json()
    again = client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide", json=asked_body(url, "9.9.9.9")).json()
    assert again["decision"] == "allow" and again["rule_id"] == rule["id"], (again, rule)
    assert client.post(f"{agents}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {
        "command": f'curl -s -X POST "{url.replace(session["id"], "x-1")}"'}}).json()["decision"] == "deny"  # still own session only
    assert policy.hook_matches(rule, "update") and not policy.hook_matches(rule, "close")  # the rule is for this hook only
    for item in (rule, curl):
        client.delete(f"{agents}/policy/rules/{item['id']}")

    # «Оновлення бази»: the bridge runs the host jobs, EDT-MCP updates; a failed update still starts Apache again
    class FakeEdt:
        def call(self, tool, args):
            if tool == "get_applications":
                return '{"applications": [{"id": "a", "name": "CORE DEV", "updateState": "UPDATED"}], "defaultApplicationId": "a"}'
            calls.append(args)  # 0.1.1: the update names the infobase (EDT-MCP refuses it without applicationId)
            return '{"success": true, "updateType": "INCREMENTAL", "stateBefore": "INCREMENTAL_UPDATE_REQUIRED", "stateAfter": "UPDATED"}'

    calls = []
    monkeypatch.setattr(hooks_backend, "edt_client", lambda *a, **k: FakeEdt())
    host = []

    def bridge(db_, run, action, step):
        host.append(action["type"])
        if action["type"] == "version_check":
            run["result"] = {"version": "1.2.3.4"}
        return "ok"

    monkeypatch.setattr(hooks_backend, "do_host", bridge)
    run = client.post(f"{base}/sessions/{session['id']}/run/update", json={"version": "1.2.3.4"}).json()
    done = client.get(f"{base}/runs/{run['id']}").json()
    assert done["status"] == "success" and host == ["apache_stop", "apache_start", "version_check"], done
    assert done["result"]["version"] == "1.2.3.4"
    assert calls == [{"projectName": "CORE_DEV", "applicationId": "a", "confirm": True}]
    assert "CORE DEV: INCREMENTAL" in done["steps"][1]["detail"]
    # 1.35.0: once updated, the update is locked and the closing opens; a change in EDT after it opens the update again
    by_id = {stage["id"]: stage for stage in client.get(f"{base}/sessions/{session['id']}/stages").json()["stages"]}
    assert by_id["update"]["available"] is False and by_id["review"]["available"] is True and by_id["close"]["available"] is False
    # 0.7.0: the update succeeded - «Перевірка» opened, its hook moved the task to «Тестування» by itself (DEV)
    handed = by_id["review"]["last"]
    assert handed and handed["status"] == "success" and handed["by"] == "auto" and "-> «Тестування»" in handed["steps"][0]["detail"], handed
    assert fake.stage == 3414 and by_id["review"]["hook"]["id"] == "review"
    # 0.4.0: «Перевірка» - «Повернути у розробку» makes «Розробка» active again, «Пройдено» opens «Закриття»
    client.post(f"{base}/sessions/{session['id']}/review", json={"passed": False, "comment": "Не той підсумок"})
    assert fake.stage == 3413  # 0.7.0: back to «Розробка» in Bitrix24
    stages_back = client.get(f"{base}/sessions/{session['id']}/stages").json()
    by_id = {stage["id"]: stage for stage in stages_back["stages"]}
    assert by_id["development"]["state"] == "active" and not by_id["review"]["available"] and not by_id["close"]["available"]
    assert stages_back["review_comment"] == "Не той підсумок" and stages_back["review_returned_at"]
    client.post(f"{base}/sessions/{session['id']}/development", json={"done": True})
    client.post(f"{base}/sessions/{session['id']}/review", json={"passed": True})
    by_id = {stage["id"]: stage for stage in client.get(f"{base}/sessions/{session['id']}/stages").json()["stages"]}
    assert by_id["review"]["completed"] and by_id["close"]["available"] is True
    notices = [e["data"]["text"] for e in client.get(f"{agents}/sessions/{session['id']}").json()["events"] if e["kind"] == "notice"]
    assert any("повернуто у розробку" in text and "Не той підсумок" in text for text in notices)
    db.add(AgentEvent(session_id=session["id"], seq=900, kind="tool_use", at=datetime.now(UTC) + timedelta(seconds=1),
                      data={"name": "mcp__edt__write_module_source", "input": {}}))
    db.commit()
    stages_after = client.get(f"{base}/sessions/{session['id']}/stages").json()
    by_id = {stage["id"]: stage for stage in stages_after["stages"]}
    assert stages_after["changed_since_update"] and by_id["update"]["available"] and by_id["close"]["available"] is False

    class BrokenEdt(FakeEdt):
        def call(self, tool, args):
            from app.plugins.builtin.mockups.edt import EdtError
            if tool == "update_database":
                raise EdtError("EDT-MCP update_database: clients are connected")
            return super().call(tool, args)

    class RefusingEdt(FakeEdt):
        def call(self, tool, args):
            return '{"success": false, "error": "file infobase has active sessions"}' if tool == "update_database" else super().call(tool, args)

    monkeypatch.setattr(hooks_backend, "edt_client", lambda *a, **k: RefusingEdt())
    started = client.post(f"{base}/sessions/{session['id']}/run/update", json={}).json()
    refused = client.get(f"{base}/runs/{started['id']}").json()
    assert refused["status"] == "failed" and "active sessions" in refused["steps"][1]["detail"]
    monkeypatch.setattr(hooks_backend, "edt_client", lambda *a, **k: BrokenEdt())
    host.clear()
    sid = session["id"]
    started = client.post(f"{base}/sessions/{sid}/run/update", json={}).json()
    failed = client.get(f"{base}/runs/{started['id']}").json()
    assert failed["status"] == "failed" and host == ["apache_stop", "apache_start"]
    assert [step["status"] for step in failed["steps"]] == ["success", "failed", "success", "skipped"]

    # «Закриття задачі»: time by day once, the report, the control and «Завершити»
    start = datetime.now(UTC) - timedelta(minutes=50)
    sess = db.get(AgentSession, session["id"])
    for minutes in (0, 10, 25):
        db.add(AgentEvent(session_id=sess.id, seq=1000 + minutes, kind="text", data={}, at=start + timedelta(minutes=minutes)))
    db.commit()
    assert client.get(f"{base}/sessions/{session['id']}/stages").json()["time_pending"]
    started = client.post(f"{base}/sessions/{sid}/run/close?by=person", json={"summary": "Хуки"}).json()
    closed = client.get(f"{base}/runs/{started['id']}").json()
    assert closed["status"] == "success", closed
    added = [params for method, params in fake.calls if method == "task.elapseditem.add"]
    assert added and added[0]["ARFIELDS"]["COMMENT_TEXT"] == "Claude Code (ШІ): Хуки"
    assert fake.control == "Y" and fake.status == 4 and "Очікує на контроль" in closed["steps"][2]["detail"]
    assert client.get(f"{base}/sessions/{session['id']}/stages").json()["time_pending"] == []
    fake.status = 3
    first = len(added)
    started = client.post(f"{base}/sessions/{sid}/run/close", json={}).json()  # the standard closing: templates only
    again = client.get(f"{base}/runs/{started['id']}").json()
    report = [params for method, params in fake.calls if method == "task.commentitem.add"][-1]["FIELDS"]["POST_MESSAGE"]
    assert report == "Виконано: T. Версія конфігурації 1.2.3.4. Прошу перевірити.", report
    extra = [params for method, params in fake.calls if method == "task.elapseditem.add"][first:]
    assert again["status"] == "success" and all(item["ARFIELDS"]["SECONDS"] <= 60 for item in extra)  # nothing twice
    notices = [e["data"]["text"] for e in client.get(f"{agents}/sessions/{session['id']}").json()["events"] if e["kind"] == "notice"]
    assert any("Хук «Закриття задачі» виконано" in text for text in notices)
    # 0.8.0: «Архівування» waits for «Затвердити» of the creator (status 5), the panel shows «на контролі»
    hooks_backend.APPROVAL.clear()
    fake.status = 4
    sess.status = "idle"  # the agent does nothing - only the approval locks the archive
    db.commit()
    archive = next(s for s in client.get(f"{base}/sessions/{sid}/stages").json()["stages"] if s["id"] == "archive")
    assert archive["state"] == "control" and archive["available"] is False and "Затвердити" in archive["note"]
    refused = client.post(f"{base}/sessions/{sid}/archive", json={})
    assert refused.status_code == 409 and "Очікує на контроль" in refused.json()["detail"]
    # 0.10.0 (вимога користувача 01.12): the creator returned the task to rework - «Оновити дані задачі» (or the background
    # check) reads Bitrix24 at once and the task is in «Розробка» again, here and in Bitrix24
    fake.status, fake.stage = 2, 3414
    synced = client.post(f"{base}/sessions/{sid}/sync", json={}).json()
    assert synced["returned"] is True and synced["status"] == 2 and fake.stage == 3413
    by_id = {s["id"]: s for s in client.get(f"{base}/sessions/{sid}/stages").json()["stages"]}
    assert by_id["development"]["state"] == "active" and by_id["close"]["state"] != "success"
    assert by_id["archive"]["state"] == "pending" and by_id["archive"]["available"] is False
    assert client.post(f"{base}/sessions/{sid}/sync", json={}).json()["checked"] is False  # nothing waits for the creator now
    notices = [e["data"]["text"] for e in client.get(f"{agents}/sessions/{session['id']}").json()["events"] if e["kind"] == "notice"]
    assert any("повернув задачу на доопрацювання" in text for text in notices)
    started = client.post(f"{base}/sessions/{sid}/run/close?by=person", json={"summary": "Доопрацьовано"}).json()
    assert client.get(f"{base}/runs/{started['id']}").json()["status"] == "success" and fake.status == 4
    hooks_backend.APPROVAL.clear()
    assert client.post(f"{base}/sessions/{sid}/sync", json={}).json()["returned"] is False
    fake.status = 5  # the creator pressed «Затвердити»; the panel reads Bitrix24 again after APPROVAL_SECONDS
    hooks_backend.APPROVAL.clear()
    archive = next(s for s in client.get(f"{base}/sessions/{sid}/stages").json()["stages"] if s["id"] == "archive")
    assert archive["available"] is True and "затверджено" in archive["note"]
    assert client.post(f"{base}/sessions/{sid}/archive", json={}).json()["archived"] is True


# ---------------------------------------------------------------- 0.9.0: one update for several tasks


def test_versions_of_a_shared_update():
    assert engine.version_key("1.90.2.10") == (1, 90, 2, 10) and engine.version_key("v1") == ()
    assert engine.newest(["1.90.2.9", None, "1.90.2.10", "x"]) == "1.90.2.10" and engine.newest([None]) is None
    assert engine.covered("1.90.2.9", "1.90.2.10") and engine.covered("1.90.2.10", "1.90.2.10")
    assert not engine.covered("1.90.3.0", "1.90.2.10") and engine.covered(None, "1.0") and not engine.covered("1.0", None)
    steps = [{"type": "apache_stop", "status": "success"}, {"type": "edt_update", "status": "pending"}]
    assert engine.joinable({"hook": "update", "status": "running", "steps": steps}, "update")
    assert engine.joinable({"hook": "update", "status": "queued", "steps": steps}, "update")
    assert not engine.joinable({"hook": "update", "status": "running", "steps": [steps[0], {**steps[1], "status": "running"}]}, "update")
    assert not engine.joinable({"hook": "close", "status": "running", "steps": steps}, "update")
    script = "\n".join(engine.host_script(engine.action_view({"type": "version_check"}), {"version": "1.2.3.4"}))
    assert "[version]$v -lt [version]$expected" in script and "новіша за очікувану" in script
    queued = engine.stage_access({"update": {"status": "queued"}}, False, True)["update"]
    assert not queued["available"] and queued["state"] == "queued" and "черзі" in queued["note"]


def test_one_update_for_several_tasks(hooks_api, monkeypatch):
    client, db, fake = hooks_api
    agents, base = "/api/v1/plugins/agents", "/api/v1/plugins/hooks"
    no_webhook(monkeypatch)  # no webhook: the task is not read
    first, second, third = (client.post(f"{agents}/sessions", json={"prompt": "Зроби", "contour": "dev", "task_id": task,
                                                                     "title": f"T{task}"}).json() for task in (26126, 26128, 26129))
    for session in (first, second, third):
        client.post(f"{base}/sessions/{session['id']}/development", json={"done": True})

    class FakeEdt:
        def call(self, tool, args):
            if tool == "get_applications":
                return '{"applications": [{"id": "a", "name": "CORE DEV", "updateState": "UPDATED"}], "defaultApplicationId": "a"}'
            updates.append(args)
            return '{"success": true, "updateType": "INCREMENTAL", "stateBefore": "INCREMENTAL_UPDATE_REQUIRED", "stateAfter": "UPDATED"}'

    updates, host, joined = [], [], {}
    monkeypatch.setattr(hooks_backend, "edt_client", lambda *a, **k: FakeEdt())

    def bridge(db_, run, action, step):
        host.append(action["type"])
        if action["type"] == "apache_stop" and not joined:  # the other task asks while Apache is being stopped
            joined.update(client.post(f"{base}/sessions/{second['id']}/run/update", json={"version": "1.2.3.5"}).json())
        if action["type"] == "version_check":
            run["result"] = {"version": "1.2.3.5"}
            return f"ConfigVersion 1.2.3.5 (очікувалась {run['params'].get('version')})"
        return "ok"

    monkeypatch.setattr(hooks_backend, "do_host", bridge)
    started = client.post(f"{base}/sessions/{first['id']}/run/update", json={"version": "1.2.3.4"}).json()
    assert started["status"] == "running" and started["tasks"] == [26126]
    # the request of #26128 joined the run of #26126: the same id, one update of the infobase
    assert joined["id"] == started["id"] and joined["joined"] is True and joined["tasks"] == [26126, 26128], joined
    done = client.get(f"{base}/runs/{started['id']}").json()
    assert done["status"] == "success" and len(updates) == 1 and host == ["apache_stop", "apache_start", "version_check"], done
    assert done["params"]["version"] == "1.2.3.5" and done["sessions"] == [first["id"], second["id"]]  # the newest expected
    for session in (first, second):
        stages = {stage["id"]: stage for stage in client.get(f"{base}/sessions/{session['id']}/stages").json()["stages"]}
        assert stages["update"]["completed"] and stages["update"]["last"]["id"] == started["id"], session["title"]
        assert stages["review"]["available"] and stages["review"]["last"]["status"] == "success"  # «Тестування» for each task
    notices = [e["data"]["text"] for e in client.get(f"{agents}/sessions/{second['id']}").json()["events"] if e["kind"] == "notice"]
    assert any("приєднано до запуску" in text for text in notices) and any("Одне оновлення для задач: #26126" in text for text in notices)
    third_stages = {stage["id"]: stage for stage in client.get(f"{base}/sessions/{third['id']}/stages").json()["stages"]}
    assert not third_stages["update"]["completed"]  # a task that did not ask is not covered by itself

    # a task whose own update failed earlier (version 1.2.3.3) is covered by a later update that brought 1.2.3.5
    failed_id = "f" * 16
    db.add(CenterSnapshot(id=hooks_backend.RUN_PREFIX + failed_id, received_at=datetime.now(UTC) - timedelta(minutes=5), data={
        "id": failed_id, "hook": "update", "title": "Оновлення бази", "stage": "update", "session_id": third["id"], "task_id": 26129,
        "by": "agent", "params": {"version": "1.2.3.3"}, "status": "failed", "steps": [], "actions": [], "error": "зайнято"}))
    db.commit()
    # a third update while another one is updating the infobase: queued, then nothing to update - only the version
    busy = {"id": "b" * 16, "hook": "update", "title": "Оновлення бази", "stage": "update", "session_id": "elsewhere", "task_id": 26000,
            "by": "agent", "params": {}, "status": "running", "actions": [], "error": None,
            "steps": [{"type": "apache_stop", "status": "success"}, {"type": "edt_update", "status": "running"}]}
    db.add(CenterSnapshot(id=hooks_backend.RUN_PREFIX + busy["id"], data=busy, received_at=datetime.now(UTC) - timedelta(minutes=1)))
    db.commit()
    hooks_backend._active.add(busy["id"])  # updating the infobase now (not a run cut by a restart)
    monkeypatch.setattr(hooks_backend, "_active", hooks_backend._active)
    answers = iter([busy, None])
    monkeypatch.setattr(hooks_backend, "other_running", lambda db_, run: next(answers, None))
    monkeypatch.setattr(hooks_backend, "QUEUE_POLL_S", 0)
    host.clear()
    client.post(f"{base}/sessions/{first['id']}/development", json={"done": True})
    queued = client.post(f"{base}/sessions/{first['id']}/run/update", json={"version": "1.2.3.5"}).json()
    assert queued["status"] == "queued", queued
    after = client.get(f"{base}/runs/{queued['id']}").json()
    assert after["status"] == "success" and host == ["version_check"], after
    assert [step["status"] for step in after["steps"]] == ["skipped", "skipped", "skipped", "success"]
    assert "база вже актуальна" in after["steps"][1]["detail"]
    hooks_backend._active.discard(busy["id"])
    assert [cover["task_id"] for cover in after["covers"]] == [26126, 26129] and after["covers"][1]["by"] == "covered"
    third_stages = {stage["id"]: stage for stage in client.get(f"{base}/sessions/{third['id']}/stages").json()["stages"]}
    assert third_stages["update"]["completed"] and third_stages["review"]["available"]
    notices = [e["data"]["text"] for e in client.get(f"{agents}/sessions/{third['id']}").json()["events"] if e["kind"] == "notice"]
    assert any("містить і цю задачу (версія 1.2.3.3)" in text for text in notices), notices

    # EDT answered «UPDATED», another session changed the project meanwhile (state REQUIRED again): the run does not wait
    class ChangedMeanwhile(FakeEdt):
        def call(self, tool, args):
            if tool == "get_applications":
                return '{"applications": [{"id": "a", "name": "CORE DEV", "updateState": "INCREMENTAL_UPDATE_REQUIRED"}], "defaultApplicationId": "a"}'
            return super().call(tool, args)

    monkeypatch.setattr(hooks_backend, "edt_client", lambda *a, **k: ChangedMeanwhile())
    monkeypatch.setattr(hooks_backend.time, "sleep", lambda _s: (_ for _ in ()).throw(AssertionError("polled the state")))
    fresh = client.post(f"{base}/sessions/{second['id']}/run/update", json={"version": "1.2.3.5"}).json()
    fresh = client.get(f"{base}/runs/{fresh['id']}").json()
    assert fresh["status"] == "success" and "-> UPDATED" in fresh["steps"][1]["detail"], fresh
