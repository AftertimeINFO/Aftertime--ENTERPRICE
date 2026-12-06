"""Agents plugin (Aftertime 1.12.0): contour profiles, denied calls, changed files, time drafts and the turn flow.

The flow test runs in one transaction of the stand database that is rolled back at the end: the plugin tables are
created inside it (PostgreSQL DDL is transactional), nothing stays in the database.
"""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins
from app.api.agent import require_agent
from app.db import engine, get_db
from app.models import CenterSnapshot, LabAgent
from app.plugins.builtin.agents import connections as conns
from app.plugins.builtin.agents import logic
from app.plugins.builtin.agents.models import TABLES

SETTINGS = {
    "profiles": '{"dev": {"access": "write", "lock": "edt:CORE_DEV", "lock_mode": "turn"}}',
    "deny_patterns": "ManageCfgSupport\n-disableSupport\ngit\\s+push",
    "read_deny_patterns": "^mcp__edt__(update_database|write_)\nRemove-Item",
    "auto_allow": "^(Read|Glob|Grep)$\n^mcp__edt__(get_|read_)",
}


def test_profiles_by_contour():
    dev = logic.contour_profile("dev", False, SETTINGS)
    assert dev["access"] == "write" and dev["lock"] == "edt:CORE_DEV" and dev["disallowed_tools"] == []
    test = logic.contour_profile("test", True, SETTINGS)
    assert test["access"] == "read" and test["lock"] is None and "Write" in test["disallowed_tools"]
    assert logic.contour_profile("stage", False, SETTINGS)["access"] == "write"
    forced = logic.contour_profile("prod", False, {**SETTINGS, "profiles": '{"prod": {"access": "read", "lock": "x"}}'})
    assert forced["access"] == "read" and forced["lock"] is None
    with pytest.raises(ValueError):
        logic.contour_profile("dev", False, {**SETTINGS, "profiles": "[1]"})


def test_denied_and_auto_allowed():
    dev = logic.contour_profile("dev", False, SETTINGS)
    test = logic.contour_profile("test", True, SETTINGS)
    assert logic.denied(dev, "Bash", {"command": "git push origin main"}) == "git\\s+push"
    assert logic.denied(dev, "PowerShell", {"command": "1cv8 /ManageCfgSupport -disableSupport"})
    assert logic.denied(dev, "mcp__edt__update_database", {}) is None
    assert logic.denied(test, "mcp__edt__update_database", {}) is not None
    assert logic.denied(test, "Edit", {"file_path": "a.txt"}) and logic.denied(dev, "Edit", {"file_path": "a.txt"}) is None
    assert logic.denied(test, "Bash", {"command": "Remove-Item x"}) == "Remove-Item"
    assert logic.auto_allowed(dev, "Read") and logic.auto_allowed(dev, "mcp__edt__read_module_source")
    assert not logic.auto_allowed(dev, "Bash") and not logic.auto_allowed(dev, "mcp__edt__write_module_source")
    assert logic.bad_patterns(["ok", "(broken"]) and not logic.bad_patterns(["^a$"])


def test_changed_files_and_clip():
    events = [
        {"kind": "tool_use", "at": "t1", "data": {"id": "1", "name": "Edit", "input": {"file_path": "D:/a.ps1"}}},
        {"kind": "tool_use", "at": "t2", "data": {"id": "2", "name": "Edit", "input": {"file_path": "D:/a.ps1"}}},
        {"kind": "tool_result", "data": {"tool_use_id": "2", "is_error": True}},
        {"kind": "tool_use", "at": "t3", "data": {"id": "3", "name": "Read", "input": {"file_path": "D:/b"}}},
        {"kind": "tool_use", "at": "t4", "data": {"id": "4", "name": "mcp__edt__write_module_source",
                                                  "input": {"projectName": "CORE_DEV", "modulePath": "CommonModules/X/Module.bsl"}}},
    ]
    files = logic.changed_files(events)
    assert [f["path"] for f in files] == ["D:/a.ps1", "EDT CORE_DEV:CommonModules/X/Module.bsl"]
    assert files[0]["count"] == 2 and files[0]["failed"] == 1 and files[0]["last_at"] == "t2"
    big = logic.clip({"text": "я" * 100_000}, 2000)
    assert len(big["text"]) < 2000 and "обрізано" in big["text"]
    assert logic.clip({"a": 1}) == {"a": 1}


def test_time_drafts_skip_long_pauses():
    start = datetime(2026, 11, 28, 8, 0, tzinfo=UTC)  # 10:00 in Kyiv
    moments = [start, start + timedelta(minutes=10), start + timedelta(minutes=35),  # 10 + 25 min
               start + timedelta(hours=3), start + timedelta(hours=3, minutes=5),  # pause 2h25 skipped, +5
               datetime(2026, 11, 28, 22, 30, tzinfo=UTC), datetime(2026, 11, 28, 22, 50, tzinfo=UTC)]  # 00:30-00:50 next day
    drafts = logic.time_drafts(moments, "Europe/Kyiv")
    assert drafts[0] == {"date": "2026-11-28", "minutes": 40, "hours": 0, "rest_minutes": 40, "from": "10:00", "to": "13:05"}
    assert drafts[1]["date"] == "2026-11-29" and drafts[1]["minutes"] == 20


def test_system_append_states_access():
    text = logic.system_append({"task_id": 5, "task_url": "https://x/5/", "title": "T", "context": "опис"}, "TEST",
                               logic.contour_profile("test", True, SETTINGS))
    assert "#5" in text and "https://x/5/" in text and "лише читання" in text and "опис" in text


def test_connections_rules():
    good, errors = conns.normalize({"id": "gw", "title": "Шлюз", "engine": "claude", "auth": "gateway",
                                    "base_url": "https://llm.local/v1", "models": "m1\nm2", "default_model": "m3", "effort": "max"})
    assert errors == [] and good["models"] == ["m3", "m1", "m2"]
    _, errors = conns.normalize({"id": "Bad Id", "title": "", "auth": "gateway", "effort": "huge", "env": {"bad-name": "1"}})
    assert len(errors) == 5
    assert conns.normalize({"id": "x", "title": "x", "engine": "command", "command": "codex\nexec"})[1] == ["Команда має містити {prompt}"]
    sub = conns.normalize(conns.DEFAULTS[0])[0]
    env, missing = conns.environment(sub, {})
    assert missing == [] and env["ANTHROPIC_API_KEY"] == ""  # a key of the runner's environment must not win over the login
    key = conns.normalize(conns.DEFAULTS[1])[0]
    assert conns.environment(key, {})[1] == ["ANTHROPIC_API_KEY"]
    assert conns.environment(key, {"ANTHROPIC_API_KEY": "k"})[0]["ANTHROPIC_API_KEY"] == "k"
    assert conns.environment(good, {"ANTHROPIC_AUTH_TOKEN": "t"})[0]["ANTHROPIC_BASE_URL"] == "https://llm.local/v1"
    bedrock = conns.normalize({"id": "b", "title": "b", "auth": "bedrock"})[0]
    assert set(conns.environment(bedrock, {})[1]) == {"AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_REGION"}
    runner = {"runner": "agent-host", "engines": {"claude": "0.2.189"}, "claude_login": False, "os_user": "Agent"}
    assert "claude /login" in conns.runner_problem(sub, runner)
    assert conns.runner_problem(key, runner) is None
    assert "command" in conns.runner_problem(conns.normalize({"id": "c", "title": "c", "engine": "command", "command": ["x", "{prompt}"]})[0], runner)
    assert "лише ранер" in conns.runner_problem({**key, "runner": "vm"}, runner)


@pytest.fixture()
def api():
    # 1.28.0: never the working database of the stand - a test transaction there held locks on the live agent tables and
    # used up the pool of the API (30.11: the answer of a person to an agent did not go through while the tests ran)
    if not str(engine.url.database or "").endswith("_test"):
        pytest.skip("тести агентів - лише на окремій базі *_test: DATABASE_URL=…/aftertime_test (див. навичку aftertime-agents-setup)")
    connection = engine.connect()
    outer = connection.begin()
    for table in TABLES:
        table.create(connection, checkfirst=True)
    for column in ("connection", "effort"):  # 0073 on a stand that has 0072 only
        connection.exec_driver_sql(f"ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS {column} varchar(40) NOT NULL DEFAULT ''")
    connection.exec_driver_sql("ALTER TABLE agent_approvals ADD COLUMN IF NOT EXISTS policy jsonb")  # 0074 on an older stand
    db = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    db.merge(CenterSnapshot(id="plugin-agents", data={"enabled": True, "settings": SETTINGS}))
    # the stand's own runners (agent-host since 29.11) are not part of the test: hidden inside the rolled-back transaction
    connection.exec_driver_sql("DELETE FROM center_snapshots WHERE id = 'agents-runner' OR id LIKE 'agents-runner:%%'")
    connection.exec_driver_sql("DELETE FROM center_snapshots WHERE id LIKE 'agents-limit%%'")
    db.commit()
    app = FastAPI()
    plugins.install(app, "1.12.0")
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[require_agent] = lambda: LabAgent(id="t", name="runner-test", token_hash="x")
    try:
        yield TestClient(app), db
    finally:
        db.close()
        outer.rollback()
        connection.close()


def test_modes_by_access():
    """1.109.0 (Aftertime--ENTERPRICE#5): the other modes of the SDK; a write contour does not get bypassPermissions."""
    assert {"auto", "dontAsk", "bypassPermissions"} <= set(logic.MODES)
    assert logic.mode_error("auto", "write") is None and logic.mode_error("dontAsk", "write") is None
    assert logic.mode_error("bypassPermissions", "read") is None
    assert "лише читання" in logic.mode_error("bypassPermissions", "write")
    assert logic.mode_error("yolo", "read").startswith("Режим")


def test_modes_of_sessions(api):
    client, _ = api
    base = "/api/v1/plugins/agents"
    refused = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "mode": "bypassPermissions", "title": "B"})
    assert refused.status_code == 422 and "лише читання" in refused.json()["detail"]
    auto = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "mode": "auto", "title": "Авто"}).json()
    assert auto["mode"] == "auto"
    read = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "test", "mode": "bypassPermissions", "title": "R"}).json()
    assert read["mode"] == "bypassPermissions"
    message = client.post(f"{base}/sessions/{auto['id']}/messages", json={"prompt": "ще", "mode": "bypassPermissions"})
    assert message.status_code == 422


def test_turn_flow(api):
    client, _ = api
    base = "/api/v1/plugins/agents"
    first = client.post(f"{base}/sessions", json={"prompt": "Зроби A", "contour": "dev", "mode": "plan", "title": "A"}).json()
    second = client.post(f"{base}/sessions", json={"prompt": "Зроби B", "contour": "dev", "mode": "default", "title": "B"}).json()
    assert first["status"] == "queued"
    held = client.post(f"{base}/sessions/{first['id']}/messages", json={"prompt": "ще"}).json()  # 1.46.0: queued, not 409
    assert held["status"] == "queued"
    assert client.post(f"{base}/sessions/{first['id']}/turns/{held['id']}/cancel").json()["prompt"] == "ще"

    turn = client.post(f"{base}/runner/claim").json()
    assert turn["session_id"] == first["id"] and turn["profile"]["lock"] == "edt:CORE_DEV" and turn["mode"] == "plan"
    assert "запис дозволено" in turn["system_append"] and turn["resume"] is None
    assert client.post(f"{base}/runner/claim").json() is None  # the second session waits for the EDT project
    waiting = client.get(f"{base}/sessions/{second['id']}").json()["turns"][0]["waiting"]
    assert "edt:CORE_DEV" in waiting and "«A»" in waiting

    answer = client.post(f"{base}/runner/turns/{turn['turn_id']}/events", json={"sdk_session_id": "sdk-1", "events": [
        {"kind": "text", "data": {"text": "План: ..."}},
        {"kind": "tool_use", "data": {"id": "u1", "name": "Edit", "input": {"file_path": "D:/x.ps1"}}},
    ]}).json()
    assert answer == {"stop": False}
    asked = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals",
                        json={"tool": "ExitPlanMode", "tool_use_id": "u2", "input": {"plan": "1. ..."}}).json()
    detail = client.get(f"{base}/sessions/{first['id']}").json()
    assert detail["session"]["status"] == "approval" and detail["approvals"][0]["tool"] == "ExitPlanMode"
    assert [e["kind"] for e in detail["events"] if not e["data"].get("queued") and e["kind"] != "queue"][:2] == ["user", "status"]
    assert detail["files"][0]["path"] == "D:/x.ps1"
    decided = client.post(f"{base}/approvals/{asked['id']}", json={"decision": "allow", "mode_after": "acceptEdits"}).json()
    assert decided["status"] == "allow"
    assert client.post(f"{base}/approvals/{asked['id']}", json={"decision": "deny"}).status_code == 409
    state = client.get(f"{base}/runner/approvals/{asked['id']}").json()
    assert state["status"] == "allow" and state["mode_after"] == "acceptEdits" and state["stop"] is False

    # 0.2.2: a question of the agent is answered with the options picked (or own text) and goes back to the runner
    questions = [{"question": "Яка технологія?", "header": "Технологія", "options": [{"label": "HTML"}, {"label": "Форма"}]},
                 {"question": "Які дані?", "header": "Дані", "multiSelect": True, "options": [{"label": "Залишок"}, {"label": "Серії"}]}]
    question = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals",
                           json={"tool": "AskUserQuestion", "tool_use_id": "q1", "input": {"questions": questions}}).json()
    assert client.post(f"{base}/approvals/{question['id']}", json={"decision": "allow", "answers": {}}).status_code == 422
    client.post(f"{base}/approvals/{question['id']}", json={"decision": "allow", "answers": {
        "Яка технологія?": ["HTML", "зайве"], "Які дані?": ["Залишок", "свої поля"], "Чого не питали?": "x"}})
    state = client.get(f"{base}/runner/approvals/{question['id']}").json()
    assert state["status"] == "allow" and state["response"] is None
    assert state["answers"] == {"Яка технологія?": "HTML", "Які дані?": ["Залишок", "свої поля"]}
    events = client.get(f"{base}/sessions/{first['id']}").json()["events"]
    assert next(e for e in events if e["kind"] == "approval" and e["data"]["id"] == question["id"])["data"]["answers"]["Яка технологія?"] == "HTML"
    with pytest.raises(ValueError):
        logic.question_answers({"questions": questions}, {"Яка технологія?": "  "}, " ")
    assert logic.question_answers({"questions": questions}, None, "зроби по-своєму") == ({}, "зроби по-своєму")

    done =client.post(f"{base}/runner/turns/{turn['turn_id']}/finish", json={
        "status": "done", "sdk_session_id": "sdk-1", "cost_usd": 0.25, "num_turns": 4,
        "usage": {"input_tokens": 100, "output_tokens": 50, "cache_read_input_tokens": 10}}).json()
    assert done["status"] == "done"
    session = client.get(f"{base}/sessions/{first['id']}").json()["session"]
    assert session["status"] == "idle" and session["mode"] == "acceptEdits" and session["cost_usd"] == 0.25
    assert session["input_tokens"] == 100 and session["agent_turns"] == 4

    other = client.post(f"{base}/runner/claim").json()
    assert other["session_id"] == second["id"]
    client.post(f"{base}/sessions/{second['id']}/stop")
    assert client.post(f"{base}/runner/turns/{other['turn_id']}/events", json={"events": []}).json() == {"stop": True}
    assert client.post(f"{base}/runner/turns/{other['turn_id']}/approvals", json={"tool": "Bash"}).json()["stop"] is True
    assert client.post(f"{base}/runner/turns/{other['turn_id']}/finish", json={"status": "done"}).json()["status"] == "stopped"

    child = client.post(f"{base}/sessions/{first['id']}/fork", json={"prompt": "інакше"}).json()
    assert child["parent_id"] == first["id"]
    forked = client.post(f"{base}/runner/claim").json()
    assert forked["fork"] is True and forked["resume"] == "sdk-1"
    client.post(f"{base}/runner/hello", json={"running": []})  # runner restarted: the turn it lost becomes an error
    lost = client.get(f"{base}/sessions/{child['id']}").json()
    assert lost["session"]["status"] == "error" and "перезапущено" in lost["turns"][0]["error"]
    assert client.get(f"{base}/runner").json()["online"] is True
    contours = {c["id"]: c for c in client.get(f"{base}/contours").json()}
    assert contours["dev"]["access"] == "write"


def test_queue_of_messages_like_claude(api):
    """1.46.0 (вимога користувача 30.11): a message written while the agent works waits in the queue and goes after the
    turn; «Надіслати зараз» interrupts the turn and sends it first; «Редагувати» and «Зупинити» give it back to the field."""
    client, _ = api
    base = "/api/v1/plugins/agents"
    session = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "mode": "default", "title": "Черга"}).json()
    running = client.post(f"{base}/runner/claim").json()
    assert running["prompt"] == "A"
    b = client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "B"}).json()
    c = client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "C", "mode": "plan"}).json()
    detail = client.get(f"{base}/sessions/{session['id']}").json()
    assert detail["session"]["status"] == "running"
    assert [e["data"].get("queued") for e in detail["events"] if e["kind"] == "user"] == [None, True, True]
    assert client.post(f"{base}/runner/claim").json() is None  # one turn of a session at a time

    client.post(f"{base}/sessions/{session['id']}/turns/{c['id']}/now")  # C first, A interrupted
    assert client.post(f"{base}/runner/turns/{running['turn_id']}/events", json={"events": []}).json() == {"stop": True}
    # an interrupt Claude Code reports as an error is a stop
    assert client.post(f"{base}/runner/turns/{running['turn_id']}/finish", json={"status": "error", "error": "[ede_diagnostic]"}).json()["status"] == "stopped"
    second = client.post(f"{base}/runner/claim").json()
    assert second["prompt"] == "C" and second["mode"] == "plan"
    started = [e for e in client.get(f"{base}/sessions/{session['id']}").json()["events"] if e["kind"] == "user"]
    assert started[-1]["data"] == {"text": "C", "mode": "plan", "from_queue": True}

    back = client.post(f"{base}/sessions/{session['id']}/turns/{b['id']}/cancel").json()  # «Редагувати»
    assert back["prompt"] == "B" and back["images"] == []
    assert client.post(f"{base}/sessions/{session['id']}/turns/{b['id']}/cancel").status_code == 409
    assert client.post(f"{base}/sessions/{session['id']}/turns/{second['turn_id']}/now").status_code == 409  # already running

    client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "D"})
    stopped = client.post(f"{base}/sessions/{session['id']}/stop").json()
    assert [item["prompt"] for item in stopped["restored"]] == ["D"]
    client.post(f"{base}/runner/turns/{second['turn_id']}/finish", json={"status": "done"})
    assert client.post(f"{base}/runner/claim").json() is None
    assert client.get(f"{base}/sessions/{session['id']}").json()["session"]["status"] == "stopped"
    assert logic.pg_safe({"a\x00": ["b\x00"]}) == {"a�": ["b�"]}  # 1.45.1


def test_parallel_sessions_lock_only_calls(api):
    """1.28.0: lock_mode «calls» (the default) - two sessions of one contour run at once, update_database one at a time."""
    client, db = api
    db.merge(CenterSnapshot(id="plugin-agents", data={"enabled": True, "settings": {
        **SETTINGS, "profiles": '{"dev": {"access": "write", "lock": "edt:CORE_DEV"}}'}}))
    db.commit()
    base = "/api/v1/plugins/agents"
    first = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "mode": "default", "title": "A"}).json()
    second = client.post(f"{base}/sessions", json={"prompt": "B", "contour": "dev", "mode": "default", "title": "B"}).json()
    one = client.post(f"{base}/runner/claim").json()
    two = client.post(f"{base}/runner/claim").json()
    assert {one["session_id"], two["session_id"]} == {first["id"], second["id"]}  # nobody waits for the whole message
    assert one["profile"]["lock_mode"] == "calls" and "одночасно змінюють кілька сесій" in one["system_append"]
    update = {"tool": "mcp__edt__update_database", "input": {"projectName": "CORE_DEV"}}
    taken = client.post(f"{base}/runner/turns/{one['turn_id']}/decide", json=update).json()
    assert taken["decision"] != "deny"
    client.post(f"{base}/runner/turns/{one['turn_id']}/events", json={"events": [
        {"kind": "tool_use", "data": {"id": "u-upd", "name": "mcp__edt__update_database", "input": {}}}]})
    busy = client.post(f"{base}/runner/turns/{two['turn_id']}/decide", json=update).json()
    assert busy["decision"] == "deny" and busy["layer"] == "lock" and "«A»" in busy["reason"]
    # other calls of the second session are not held by the lock
    assert client.post(f"{base}/runner/turns/{two['turn_id']}/decide", json={"tool": "Read", "input": {}}).json()["layer"] != "lock"
    client.post(f"{base}/runner/turns/{one['turn_id']}/events", json={"events": [
        {"kind": "tool_result", "data": {"tool_use_id": "u-upd", "content": "ok"}}]})
    assert client.post(f"{base}/runner/turns/{two['turn_id']}/decide", json=update).json()["layer"] != "lock"
    assert logic.lock_call(logic.contour_profile("dev", False, SETTINGS), "mcp__edt__update_database") is False  # mode «turn»


def test_account_pool_switches_on_limit_and_back(api):
    """1.28.0: connections in a pool - the turn goes to the best account that is not at its limit, back when it resets."""
    client, db = api
    base = "/api/v1/plugins/agents"
    primary = client.get(f"{base}/connections").json()["items"][0]
    assert client.put(f"{base}/connections/claude-code", json={**primary, "pool": True, "priority": 1}).status_code == 200
    second = {"title": "Claude (другий запис)", "engine": "claude", "auth": "subscription", "config_dir": "C:/acc2/.claude",
              "pool": True, "priority": 2, "models": ["claude-opus-5-5"], "default_model": "claude-opus-5-5"}
    assert client.put(f"{base}/connections/claude-2", json=second).status_code == 200
    client.post(f"{base}/runner/hello", json={"engines": {"claude": "0.2.189"}, "claude_login": True, "claude_email": "a@x",
                                              "claude_logins": {r"C:\acc2\.claude": {"login": True, "email": "b@x"}}, "running": []})
    accounts = {c["id"]: c["accounts"]["runner-test"] for c in client.get(f"{base}/connections").json()["items"]}
    assert accounts["claude-code"]["email"] == "a@x" and accounts["claude-2"]["email"] == "b@x"
    hello = client.post(f"{base}/runner/hello", json={"engines": {"claude": "1"}, "claude_login": True, "running": [],
                                                      "claude_logins": {r"C:\acc2\.claude": {"login": True, "email": "b@x"}}}).json()
    assert hello["config_dirs"] == ["C:/acc2/.claude"]
    reset = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    db.merge(CenterSnapshot(id="agents-limit:claude-code", data={"windows": {"five_hour": {"status": "rejected", "resets_at": reset}}}))
    db.commit()
    session = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "test", "title": "P"}).json()
    turn = client.post(f"{base}/runner/claim").json()
    assert turn["session_id"] == session["id"] and turn["connection"]["id"] == "claude-2"
    assert turn["env"]["CLAUDE_CONFIG_DIR"] == "C:/acc2/.claude"
    detail = client.get(f"{base}/sessions/{session['id']}").json()
    assert detail["session"]["connection"] == "claude-2"
    assert any(e["kind"] == "notice" and "ліміт попереднього вичерпано" in e["data"]["text"] for e in detail["events"])
    client.post(f"{base}/runner/turns/{turn['turn_id']}/finish", json={"status": "done"})
    db.merge(CenterSnapshot(id="agents-limit:claude-code", data={"windows": {}}))  # the primary is back
    db.merge(CenterSnapshot(id="agents-limit:claude-2", data={"windows": {"five_hour": {"status": "rejected", "resets_at": reset}}}))
    db.commit()
    client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "далі"})
    again = client.post(f"{base}/runner/claim").json()
    assert again["connection"]["id"] == "claude-code" and "CLAUDE_CONFIG_DIR" not in again["env"]
    # both at the limit: the turn waits and says which accounts and till when
    db.merge(CenterSnapshot(id="agents-limit:claude-code", data={"windows": {"five_hour": {"status": "rejected", "resets_at": reset}}}))
    db.commit()
    client.post(f"{base}/runner/turns/{again['turn_id']}/finish", json={"status": "done"})
    client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "ще"})
    assert client.post(f"{base}/runner/claim").json() is None
    waiting = client.get(f"{base}/sessions/{session['id']}").json()["turns"][-1]["waiting"]
    assert waiting.startswith("Чекає вільний обліковий запис Claude") and "Claude (другий запис)" in waiting
    assert client.put(f"{base}/connections/x2", json={**second, "auth": "api_key"}).status_code == 422  # folder only for a login


def test_connections_api_and_claim(api):
    client, db = api
    base = "/api/v1/plugins/agents"
    listed = client.get(f"{base}/connections").json()
    assert listed["default"] == "claude-code" and [c["id"] for c in listed["items"]] == ["claude-code", "anthropic-api"]
    assert listed["items"][1]["missing"] == ["ANTHROPIC_API_KEY"]
    assert client.put(f"{base}/connections/gw", json={"title": "Шлюз", "auth": "gateway"}).status_code == 422
    saved = client.put(f"{base}/connections/anthropic-api", json={**listed["items"][1], "enabled": True, "models": ["claude-sonnet-5-5"]}).json()
    assert saved["models"] == ["claude-opus-5-5", "claude-sonnet-5-5"]  # the default model stays in the list
    assert client.put(f"{base}/connections/anthropic-api/secrets", json={"OTHER": "x"}).status_code == 422
    with_key = client.put(f"{base}/connections/anthropic-api/secrets", json={"ANTHROPIC_API_KEY": "sk-ant-secret"}).json()
    assert with_key["secrets"] == {"ANTHROPIC_API_KEY": True} and "sk-ant-secret" not in str(client.get(f"{base}/connections").json())

    # the runner user has no Claude Code login: a subscription session waits, an API-key session runs
    client.post(f"{base}/runner/hello", json={"engines": {"claude": "0.2.189"}, "claude_login": False, "os_user": "Agent", "running": []})
    waiting = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "title": "W"}).json()
    keyed = client.post(f"{base}/sessions", json={"prompt": "B", "contour": "test", "title": "K", "connection": "anthropic-api",
                                                  "model": "claude-sonnet-5-5", "effort": "max"}).json()
    assert waiting["connection"] == "claude-code" and keyed["effort"] == "max"
    turn = client.post(f"{base}/runner/claim").json()
    assert turn["session_id"] == keyed["id"] and turn["model"] == "claude-sonnet-5-5" and turn["effort"] == "max"
    assert turn["env"]["ANTHROPIC_API_KEY"] == "sk-ant-secret" and turn["connection"]["auth"] == "api_key"
    assert "claude /login" in client.get(f"{base}/sessions/{waiting['id']}").json()["turns"][0]["waiting"]
    assert "Agent" in client.get(f"{base}/runner").json()["settings_problems"][0]

    # a key removed: the next session of that connection fails with what is missing
    client.put(f"{base}/connections/anthropic-api/secrets", json={"ANTHROPIC_API_KEY": None})
    broken = client.post(f"{base}/sessions", json={"prompt": "C", "contour": "test", "connection": "anthropic-api"}).json()
    client.post(f"{base}/runner/claim")
    failed = client.get(f"{base}/sessions/{broken['id']}").json()
    assert failed["session"]["status"] == "error" and "ANTHROPIC_API_KEY" in failed["turns"][0]["error"]
    assert client.delete(f"{base}/connections/claude-code").status_code == 409  # a session waits on it

    token = client.post(f"{base}/runners/token", json={"name": "agent-host-test"}).json()
    assert len(token["token"]) > 30
    assert client.post(f"{base}/runners/token", json={"name": "agent-host-test"}).status_code == 409
    assert "агент" in client.get(f"{base}/guide").json()["markdown"].lower()


def test_permission_engine_api(api):
    """1.16.0: rules with defaults, a check, the runner asks Aftertime first, «remember» makes a rule, all is audited."""
    client, _ = api
    base = "/api/v1/plugins/agents"
    _.execute(__import__("sqlalchemy").text("DELETE FROM agent_rules"))  # the stand's rules are hidden in the rolled-back transaction
    _.commit()
    rules = client.get(f"{base}/policy/rules").json()
    assert {rule["seed_key"] for rule in rules} >= {"shell-read", "script-write", "script-read", "git-read"}
    assert client.post(f"{base}/policy/rules/seed").json() == {"added": 0}

    script = "cd /c/Temp/x; cat > p.ps1 <<'EOF'\n$r = Read-SkiQuery @\"\nВЫБРАТЬ 1 КАК А\n\"@ @('А')\nEOF\npowershell -NoProfile -File p.ps1 | head -5"
    check = client.post(f"{base}/policy/check", json={"command": script, "contour": "dev"}).json()
    assert check["decision"] == "ask" and "запис поза тимчасовою текою" in [step["reason"] for step in check["steps"]]

    session = client.post(f"{base}/sessions", json={"prompt": "x", "contour": "qa", "mode": "default", "title": "P"}).json()
    turn = client.post(f"{base}/runner/claim").json()
    assert turn["session_id"] == session["id"]
    # 1.17.0: the scratch folder of a session is its task folder (setting task_root), not the TEMP of the runner
    in_task = script.replace("cd /c/Temp/x", f"cd /d/DEV2/Task/session-{session['id'][:8]}")
    allowed = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": in_task}, "temp": ["C:\\Temp"]}).json()
    assert allowed["decision"] == "allow", allowed
    denied = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "git push origin main"}}).json()
    assert denied["decision"] == "deny" and denied["layer"] == "заборона контуру"
    asked = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "make build"}}).json()
    assert asked["decision"] == "ask" and asked["suggest"][0]["pattern"] == "make"

    approval = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals", json={
        "tool": "Bash", "tool_use_id": "u1", "input": {"command": "make build"}, "policy": {"reason": asked["reason"], "steps": asked["steps"]}}).json()
    view = client.get(f"{base}/sessions/{session['id']}").json()["approvals"][0]
    assert view["policy"]["reason"] == asked["reason"]
    assert client.post(f"{base}/approvals/{approval['id']}", json={"decision": "allow", "remember": {"kind": "command", "tool": "(", "pattern": "make"}}).status_code == 422
    done = client.post(f"{base}/approvals/{approval['id']}", json={"decision": "allow", "remember": {**asked["suggest"][0], "title": "make"}}).json()
    assert done["status"] == "allow" and done["rule"]["pattern"] == "make" and done["rule"]["contour"] == "qa"
    again = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "make test"}}).json()
    assert again["decision"] == "allow" and again["rule_id"] == done["rule"]["id"]

    log = client.get(f"{base}/policy/decisions?limit=10").json()
    assert [row["decision"] for row in log][:5] == ["allow", "allow", "ask", "deny", "allow"]
    assert log[1]["layer"] == "людина" and log[1]["rule_id"] == done["rule"]["id"]
    rule = next(item for item in client.get(f"{base}/policy/rules").json() if item["id"] == done["rule"]["id"])
    assert rule["hits"] == 1
    bad = client.post(f"{base}/policy/rules", json={"kind": "command", "tool": "^Bash$", "pattern": "rm", "decision": "allow",
                                                    "tests": {"match": ["ls"]}})
    assert bad.status_code == 422 and "має збігатися" in bad.json()["detail"]
    saved = client.put(f"{base}/policy/rules/{rule['id']}", json={"enabled": False}).json()
    assert saved["enabled"] is False
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "make test"}}).json()["decision"] == "ask"
    assert client.delete(f"{base}/policy/rules/{rule['id']}").json() == {"deleted": rule["id"]}


def test_grants_of_a_request_and_of_a_task(api):
    """1.63.0 (вимога користувача 02.12): «Дозволити все в цьому запиті» lasts until the turn ends, «… для задачі» - for
    every session of the task until revoked; questions, the plan and dangerous EDT still go to a person."""
    client, db = api
    base = "/api/v1/plugins/agents"
    db.execute(__import__("sqlalchemy").text("DELETE FROM agent_rules"))
    db.commit()
    session = client.post(f"{base}/sessions", json={"prompt": "x", "contour": "qa", "mode": "default", "title": "G"}).json()
    turn = client.post(f"{base}/runner/claim").json()
    make = {"tool": "Bash", "input": {"command": "make build"}}
    asked = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json=make).json()
    assert asked["decision"] == "ask"
    first = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals", json={**make, "tool_use_id": "g1", "policy": asked}).json()
    second = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals", json={**make, "tool_use_id": "g2", "policy": asked}).json()
    plan = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals", json={"tool": "ExitPlanMode", "tool_use_id": "g3", "input": {"plan": "p"}}).json()
    views = {item["id"]: item for item in client.get(f"{base}/sessions/{session['id']}").json()["approvals"]}
    assert views[first["id"]]["grantable"] is True and views[plan["id"]]["grantable"] is False
    done = client.post(f"{base}/approvals/{first['id']}", json={"decision": "allow", "grant": "turn"}).json()
    assert done["status"] == "allow" and done["grant"]["scope"] == "turn" and done["released"] == 1
    detail = client.get(f"{base}/sessions/{session['id']}").json()
    assert [item["id"] for item in detail["approvals"]] == [plan["id"]]  # the plan still waits for a person
    assert [grant["scope"] for grant in detail["grants"]] == ["turn"]
    now = client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "make test"}}).json()
    assert now["decision"] == "allow" and now["layer"] == "дозвіл людини"
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "Bash", "input": {"command": "git push origin main"}}).json()["decision"] == "deny"
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json={"tool": "mcp__edt__update_database", "input": {}}).json()["decision"] != "allow"
    client.post(f"{base}/runner/turns/{turn['turn_id']}/finish", json={"status": "done"})
    assert client.get(f"{base}/sessions/{session['id']}").json()["grants"] == []  # ended with the request

    client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "y", "mode": "default"})
    turn = client.post(f"{base}/runner/claim").json()
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json=make).json()["decision"] == "ask"
    one = client.post(f"{base}/runner/turns/{turn['turn_id']}/approvals", json={**make, "tool_use_id": "g4", "policy": asked}).json()
    assert client.post(f"{base}/approvals/{one['id']}", json={"decision": "allow", "grant": "task"}).json()["grant"]["scope"] == "task"
    client.post(f"{base}/runner/turns/{turn['turn_id']}/finish", json={"status": "done"})
    assert [grant["scope"] for grant in client.get(f"{base}/sessions/{session['id']}").json()["grants"]] == ["task"]  # outlives the request
    client.post(f"{base}/sessions/{session['id']}/messages", json={"prompt": "z", "mode": "default"})
    turn = client.post(f"{base}/runner/claim").json()
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json=make).json()["decision"] == "allow"
    assert client.delete(f"{base}/sessions/{session['id']}/grants/task").json() == {"revoked": "task"}
    assert client.post(f"{base}/runner/turns/{turn['turn_id']}/decide", json=make).json()["decision"] == "ask"
    assert client.delete(f"{base}/sessions/{session['id']}/grants/task").status_code == 404


PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="


def test_message_with_pasted_image(api, tmp_path, monkeypatch):
    """1.31.0: pictures of a message - checked, kept on disk, described in the event, given to the runner as base64."""
    monkeypatch.setenv("REPORTS_DIR", str(tmp_path))
    client, _ = api
    base = "/api/v1/plugins/agents"
    bad = client.post(f"{base}/sessions", json={"prompt": "x", "contour": "dev", "images": ["data:image/png;base64,QUJD"]})
    assert bad.status_code == 422 and "не відповідає типу" in bad.json()["detail"]
    assert client.post(f"{base}/sessions", json={"prompt": "x", "contour": "dev", "images": ["data:image/svg+xml;base64,QUJD"]}).status_code == 422
    session = client.post(f"{base}/sessions", json={"contour": "dev", "mode": "default",
                                                    "images": [{"name": "знімок.png", "data": f"data:image/png;base64,{PNG_1PX}"}]}).json()
    assert session["title"] == "Картинка"
    detail = client.get(f"{base}/sessions/{session['id']}").json()
    user = next(event for event in detail["events"] if event["kind"] == "user")
    image = user["data"]["images"][0]
    assert image["name"] == "знімок.png" and image["media_type"] == "image/png" and image["size"] == 70
    served = client.get(f"{base}/sessions/{session['id']}/images/{image['id']}")
    assert served.status_code == 200 and served.headers["content-type"] == "image/png" and served.content[:4] == b"\x89PNG"
    assert client.get(f"{base}/sessions/{session['id']}/images/{'0' * 32}").status_code == 404
    claimed = client.post(f"{base}/runner/claim").json()
    assert claimed["session_id"] == session["id"]
    assert claimed["images"] == [{"id": image["id"], "name": "знімок.png", "media_type": "image/png", "data": PNG_1PX}]


def test_task_problems_delete_and_rebind(api, monkeypatch):
    """1.108.0 (AftertimeINFO/Aftertime--ENTERPRICE#4): a task of an agent that Bitrix24 no longer has - found, then fixed
    by archiving its sessions («delete») or by binding them to another task («rebind»)."""
    from app import secret_store
    from app.plugins.builtin.devportal import backend as devportal
    from app.plugins.records import RecordStore

    alive = {2, 3}  # Bitrix24 has the tasks 2 and 3; 1 and 4 are deleted

    class FakeB24:
        portal = "https://b24.test"

        def __init__(self, *args, **kwargs):
            pass

        def call(self, method, params=None):
            if method == "tasks.task.list":
                return {"result": {"tasks": [{"id": str(item)} for item in params["filter"]["ID"] if item in alive]}}
            if method == "tasks.task.get":
                task_id = params["taskId"]
                return {"result": {"task": {"id": task_id, "title": f"Задача {task_id}", "description": "опис", "responsibleId": 9}
                                   if task_id in alive else {}}}
            return {"result": {}}  # hooks of a new session (stages) - nothing to do here

    monkeypatch.setattr(devportal, "B24Client", FakeB24)
    real_get = secret_store.get
    monkeypatch.setattr(secret_store, "get", lambda db, key, *a, **k: "https://b24.test/rest/1/x/" if key == "plugin.devportal.webhook" else real_get(db, key, *a, **k))
    client, db = api
    base = "/api/v1/plugins/agents"
    one = client.post(f"{base}/sessions", json={"prompt": "A", "contour": "dev", "task_id": 2, "title": "A"}).json()
    lost = client.post(f"{base}/sessions", json={"prompt": "B", "contour": "dev", "task_id": 2, "title": "B"}).json()
    other = client.post(f"{base}/sessions", json={"prompt": "C", "contour": "dev", "task_id": 3, "title": "C"}).json()
    from app.plugins.builtin.agents.models import AgentSession
    for item, task in ((one, 1), (lost, 4)):  # bound earlier to tasks deleted since
        db.get(AgentSession, item["id"]).task_id = task
    db.commit()
    RecordStore(db, "devportal", "tasks").put("bitrix24:1", {"id": 1, "name": "A"})

    found = client.get(f"{base}/task-problems?refresh=true").json()
    assert [item["task_id"] for item in found["items"]] == [1, 4] and found["items"][0]["sessions"][0]["id"] == one["id"]
    assert client.post(f"{base}/task-problems/3/resolve", json={"action": "delete"}).status_code == 409  # task 3 exists
    assert client.post(f"{base}/task-problems/4/resolve", json={"action": "rebind", "target": 1}).status_code == 422  # 1 is gone

    assert client.post(f"{base}/task-problems/1/resolve", json={"action": "delete"}).json()["sessions"] == [one["id"]]
    assert db.get(AgentSession, one["id"]).archived and RecordStore(db, "devportal", "tasks").get("bitrix24:1").archived
    moved = client.post(f"{base}/task-problems/4/resolve", json={"action": "rebind", "target": 3}).json()
    assert moved["target"] == 3
    row = db.get(AgentSession, lost["id"])
    assert row.task_id == 3 and not row.archived and row.task_url.endswith("/tasks/task/view/3/")
    assert client.get(f"{base}/task-problems?refresh=true").json()["items"] == []
    assert other["task_id"] == 3
