"""Runner of Aftertime agents with a fake Claude Agent SDK and a fake Aftertime: events, approvals, denials, stop."""

from __future__ import annotations

import asyncio
import types
from dataclasses import dataclass, field
from typing import Any

import aftertime_agents.runner as runner_module
from aftertime_agents.rules import auto_allowed, denied, describe
from aftertime_agents.runner import Turn
from aftertime_agents.translate import events_of, finish_of, result_text, scrub

runner_module.FLUSH_EVERY = 0.01
runner_module.POLL_APPROVAL = 0.01


# ------------------------------------------------------------------ fake SDK (class names as in claude_agent_sdk)

@dataclass
class TextBlock:
    text: str


@dataclass
class ThinkingBlock:
    thinking: str
    signature: str = ""


@dataclass
class ToolUseBlock:
    id: str
    name: str
    input: dict


@dataclass
class ToolResultBlock:
    tool_use_id: str
    content: Any = None
    is_error: bool | None = None


@dataclass
class SystemMessage:
    subtype: str
    data: dict


@dataclass
class TaskStartedMessage:
    task_id: str
    description: str
    task_type: str | None = "local_agent"
    subtype: str = "task_started"
    data: dict = field(default_factory=dict)


@dataclass
class TaskNotificationMessage:
    task_id: str
    status: str = "completed"
    summary: str = ""
    subtype: str = "task_notification"
    data: dict = field(default_factory=dict)


@dataclass
class AssistantMessage:
    content: list
    model: str = "m"
    parent_tool_use_id: str | None = None
    error: str | None = None
    session_id: str | None = None


@dataclass
class UserMessage:
    content: Any
    parent_tool_use_id: str | None = None


@dataclass
class ResultMessage:
    subtype: str = "success"
    duration_ms: int = 10
    duration_api_ms: int = 5
    is_error: bool = False
    num_turns: int = 3
    session_id: str = "sdk-1"
    stop_reason: str | None = "end_turn"
    total_cost_usd: float | None = 0.12
    usage: dict | None = field(default_factory=lambda: {"input_tokens": 10, "output_tokens": 5})
    result: str | None = "Готово"
    errors: list | None = None


@dataclass
class PermissionResultAllow:
    behavior: str = "allow"
    updated_input: dict | None = None
    updated_permissions: list | None = None


@dataclass
class PermissionResultDeny:
    behavior: str = "deny"
    message: str = ""
    interrupt: bool = False


@dataclass
class PermissionUpdate:
    type: str
    mode: str | None = None
    destination: str | None = None


@dataclass
class HookMatcher:
    matcher: str | None = None
    hooks: list = field(default_factory=list)


class ClaudeAgentOptions:
    def __init__(self, **values: Any) -> None:
        self.__dict__.update(values)


class Context:
    tool_use_id = "u1"
    description = None
    title = None


def fake_sdk(script):
    """``script(client, options)`` is an async generator of messages; it may call the permission callbacks."""

    class ClaudeSDKClient:
        last = None

        def __init__(self, options):
            self.options = options
            self.prompt = None
            self.interrupted = False
            ClaudeSDKClient.last = self

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def query(self, prompt):
            self.prompt = prompt

        async def interrupt(self):
            self.interrupted = True

        async def receive_messages(self):
            async for message in script(self, self.options):
                yield message

    return types.SimpleNamespace(ClaudeSDKClient=ClaudeSDKClient, ClaudeAgentOptions=ClaudeAgentOptions, HookMatcher=HookMatcher,
                                 PermissionResultAllow=PermissionResultAllow, PermissionResultDeny=PermissionResultDeny,
                                 PermissionUpdate=PermissionUpdate)


class FakeAftertime:
    def __init__(self, decision=None, stop_after_events=None, verdicts=None):
        self.verdicts = verdicts  # tool -> the answer of the permission engine; None - an Aftertime before 1.16.0 (404)
        self.calls: list[tuple[str, str, Any]] = []
        self.events: list[dict] = []
        self.decision = decision or {"status": "allow", "mode_after": None}
        self.stop_after_events = stop_after_events
        self.finished: dict | None = None
        self.polls = 0

    def call(self, method, path, body=None):
        self.calls.append((method, path, body))
        if path.endswith("/events"):
            self.events.extend(body["events"])
            stop = self.stop_after_events is not None and len(self.events) >= self.stop_after_events
            return {"stop": stop}
        if path.endswith("/decide"):
            if self.verdicts is None:
                raise OSError(f"HTTP 404 {path}: Not Found")
            return self.verdicts.get(body["tool"], {"decision": "ask", "reason": "немає правила", "steps": [], "suggest": []})
        if path.endswith("/approvals"):
            return {"id": "a1", "status": "pending"}
        if path.startswith("/runner/approvals/"):
            self.polls += 1
            return {"id": "a1", "stop": False, **(self.decision if self.polls > 1 else {"status": "pending"})}
        if path.endswith("/finish"):
            self.finished = body
            return {}
        raise AssertionError(path)


PROFILE = {"deny": ["git\\s+push"], "auto_allow": ["^Read$"], "disallowed_tools": [], "access": "write"}
SPEC = {"turn_id": "t1", "session_id": "s1", "prompt": "Зроби", "mode": "plan", "model": "claude-opus-5-5", "cwd": "D:\\DEV2",
        "setting_sources": ["project", "local"], "system_append": "контур", "profile": PROFILE,
        "env": {"ANTHROPIC_API_KEY": "sk-ant-test"}, "effort": "max",
        "connection": {"id": "anthropic-api", "engine": "claude", "auth": "api_key", "fallback_model": "claude-sonnet-5-5",
                       "thinking": "summarized", "max_budget_usd": 2.5, "cli_path": ""},
        "resume": "sdk-0", "fork": True, "approval_timeout_s": 60, "max_turns": 5}


def run(turn: Turn) -> dict:
    return asyncio.run(turn.run())


# ------------------------------------------------------------------ tests

def test_rules():
    assert denied(PROFILE, "Bash", {"command": "git push"}) == "git\\s+push"
    assert denied({**PROFILE, "disallowed_tools": ["Edit"]}, "Edit", {}) is not None
    assert auto_allowed(PROFILE, "Read") and not auto_allowed(PROFILE, "Bash")
    assert describe("Bash", {"command": "ls"}) == "Bash: ls"
    assert scrub("key sk-ant-api03-abc_DEF here") == "key sk-ant-*** here"


def test_translate_messages():
    events, sid = events_of(SystemMessage("init", {"session_id": "sdk-9", "model": "m", "tools": ["a", "b"],
                                                   "mcp_servers": [{"name": "edt", "status": "connected"}]}))
    assert sid == "sdk-9" and events[0]["data"]["tools"] == 2 and events[0]["data"]["mcp_servers"][0]["name"] == "edt"
    events, _ = events_of(SystemMessage("thinking_tokens", {"session_id": "sdk-9", "estimated_tokens": 19}))
    assert events == []
    events, _ = events_of(SystemMessage("background_tasks_changed", {"session_id": "sdk-9", "count": 1}))
    assert events[0]["data"] == {"subtype": "background_tasks_changed", "count": 1}
    events, _ = events_of(AssistantMessage([TextBlock("Привіт"), ThinkingBlock(""), ToolUseBlock("u1", "Bash", {"command": "ls"})]))
    assert [e["kind"] for e in events] == ["text", "tool_use"]
    events, _ = events_of(UserMessage([ToolResultBlock("u1", [{"type": "text", "text": "ok"}], False)]))
    assert events[0]["data"] == {"tool_use_id": "u1", "content": "ok", "is_error": False, "parent": None}
    assert result_text("x" * 30000).endswith("символів)")
    body = finish_of(ResultMessage(is_error=True, subtype="error_max_turns", errors=["max"]), stopped=False)
    assert body["status"] == "error" and body["error"] == "max" and body["usage"]["input_tokens"] == 10


def test_turn_runs_with_options_and_approval():
    async def script(client, options):
        yield SystemMessage("init", {"session_id": "sdk-1", "model": "m"})
        yield AssistantMessage([ToolUseBlock("u1", "ExitPlanMode", {"plan": "1. крок"})])
        answer = await options.can_use_tool("ExitPlanMode", {"plan": "1. крок"}, Context())
        assert isinstance(answer, PermissionResultAllow)
        assert answer.updated_permissions[0].mode == "acceptEdits"
        assert isinstance(await options.can_use_tool("Read", {"file_path": "x"}, Context()), PermissionResultAllow)
        denied_answer = await options.can_use_tool("Bash", {"command": "git push origin main"}, Context())
        assert isinstance(denied_answer, PermissionResultDeny) and "git" in denied_answer.message
        hook = options.hooks["PreToolUse"][0].hooks[0]
        blocked = await hook({"tool_name": "Bash", "tool_input": {"command": "git push"}}, "u2", None)
        assert blocked["hookSpecificOutput"]["permissionDecision"] == "deny"
        assert await hook({"tool_name": "Bash", "tool_input": {"command": "ls"}}, "u3", None) == {}
        yield AssistantMessage([TextBlock("Зроблено")])
        yield ResultMessage()

    sdk = fake_sdk(script)
    api = FakeAftertime(decision={"status": "allow", "mode_after": "acceptEdits"})
    body = run(Turn(api, SPEC, sdk, lambda event: None))
    options = sdk.ClaudeSDKClient.last.options
    assert options.permission_mode == "plan" and options.resume == "sdk-0" and options.fork_session is True
    assert options.env == {"ANTHROPIC_API_KEY": "sk-ant-test"} and options.setting_sources == ["project", "local"]
    assert options.system_prompt["append"] == "контур" and sdk.ClaudeSDKClient.last.prompt == "Зроби"
    assert options.effort == "max" and options.fallback_model == "claude-sonnet-5-5" and options.max_budget_usd == 2.5
    assert options.thinking == {"type": "adaptive", "display": "summarized"} and not hasattr(options, "cli_path")
    assert options.max_buffer_size == 64 * 1024 * 1024  # 0.9.2: a stream line over 1 MB does not fail the turn
    assert body["status"] == "done" and body["sdk_session_id"] == "sdk-1" and body["cost_usd"] == 0.12
    assert api.finished == body
    kinds = [event["kind"] for event in api.events]
    assert "tool_use" in kinds and "denied" in kinds and kinds.count("text") == 1
    approval = next(call for call in api.calls if call[1].endswith("/approvals"))
    assert approval[2]["tool"] == "ExitPlanMode" and approval[2]["description"] == "ExitPlanMode: 1. крок"
    assert all("sk-ant" not in str(call[2]) for call in api.calls)


def test_turn_denied_by_person_and_stopped():
    async def script(client, options):
        answer = await options.can_use_tool("Bash", {"command": "Remove-Item x"}, Context())
        assert isinstance(answer, PermissionResultDeny) and answer.message == "ні"
        for index in range(50):
            yield AssistantMessage([TextBlock(f"крок {index}")])
            await asyncio.sleep(0.005)
            if client.interrupted:
                break
        yield ResultMessage(is_error=True, subtype="error_during_execution", result=None)

    sdk = fake_sdk(script)
    api = FakeAftertime(decision={"status": "deny", "message": "ні"}, stop_after_events=3)
    body = run(Turn(api, SPEC, sdk, lambda event: None))
    assert sdk.ClaudeSDKClient.last.interrupted is True
    assert body["status"] == "stopped" and body["error"] is None


def test_turn_waits_for_background_agents():
    """The first result comes while two agents work in the background; the plan is the answer after they finish."""
    seen_after: list[str] = []

    async def script(client, options):
        yield SystemMessage("init", {"session_id": "sdk-1", "model": "m"})
        yield TaskStartedMessage("a1", "Explore form")
        yield TaskStartedMessage("a2", "Explore registers")
        yield AssistantMessage([TextBlock("Коли обидва агенти повернуться, складу план.")])
        yield ResultMessage(result="Коли обидва агенти повернуться, складу план.", total_cost_usd=0.1)
        await asyncio.sleep(0.05)
        yield TaskNotificationMessage("a1", summary="форма знайдена")
        seen_after.append("a1")
        yield TaskNotificationMessage("a2", status="failed")
        yield AssistantMessage([TextBlock("План: 1. крок")])
        yield ResultMessage(result="План: 1. крок", total_cost_usd=0.3)
        seen_after.append("end")

    api = FakeAftertime()
    body = run(Turn(api, {**SPEC, "resume": None}, fake_sdk(script), lambda event: None))
    assert body["status"] == "done" and body["result"] == "План: 1. крок" and body["cost_usd"] == 0.3
    assert seen_after == ["a1"]  # read on past the first result, nothing after the final one
    notices = [event["data"]["text"] for event in api.events if event["kind"] == "notice"]
    assert notices[0] == "Підагент запущено: Explore form"
    assert any(text.startswith("Агент відповів, хід триває: чекаю фонових завдань: 2") for text in notices)
    assert "Підагент завершився (completed): форма знайдена" in notices and "Підагент завершився (failed)" in notices


def test_turn_waits_for_a_background_shell():
    """0.9.1 (#26088, 30.11): the agent ran a report as a background Bash and said «чекаю на результат». The turn ended
    as «Готово» and the result was lost; now the turn waits and the answer after the shell finished closes it."""
    seen_after: list[str] = []

    async def script(client, options):
        yield SystemMessage("init", {"session_id": "sdk-1", "model": "m"})
        yield TaskStartedMessage("b1", "Зріз залишків", task_type="local_bash")
        yield AssistantMessage([TextBlock("Зріз формується у фоні. Чекаю на результат.")])
        yield ResultMessage(result="Зріз формується у фоні. Чекаю на результат.", total_cost_usd=0.1)
        await asyncio.sleep(0.05)
        yield TaskNotificationMessage("b1", summary="exit 0")
        seen_after.append("b1")
        yield AssistantMessage([TextBlock("Залишки: 16")])
        yield ResultMessage(result="Залишки: 16", total_cost_usd=0.2)
        seen_after.append("end")

    api = FakeAftertime()
    body = run(Turn(api, {**SPEC, "resume": None}, fake_sdk(script), lambda event: None))
    assert body["status"] == "done" and body["result"] == "Залишки: 16"
    assert seen_after == ["b1"]
    notices = [event["data"]["text"] for event in api.events if event["kind"] == "notice"]
    assert notices[0] == "Фонова команда запущена: Зріз залишків"
    assert "Агент відповів, хід триває: чекаю фонових завдань: 1 (команда «Зріз залишків»)" in notices
    assert "Фонова команда завершилась (completed): exit 0" in notices


def test_turn_without_background_ends_at_result():
    async def script(client, options):
        yield TaskStartedMessage("a1", "foreground explore")
        yield TaskNotificationMessage("a1")
        yield AssistantMessage([TextBlock("Відповідь")])  # the main agent saw the finished agent
        yield ResultMessage(result="Відповідь")
        raise AssertionError("read past the result")  # pragma: no cover

    body = run(Turn(FakeAftertime(), SPEC, fake_sdk(script), lambda event: None))
    assert body["status"] == "done" and body["result"] == "Відповідь"


def test_turn_on_resume_skips_empty_result_before_the_answer():
    """29.11, session 26089: resume reports the previous turn's agents stopped and an empty result, then answers."""
    async def script(client, options):
        yield TaskNotificationMessage("old1", status="stopped", summary="didn't finish before the previous session ended")
        yield ResultMessage(result="", num_turns=0, total_cost_usd=0)
        yield AssistantMessage([TextBlock("План: 1. крок")])
        yield ResultMessage(result="План: 1. крок")

    body = run(Turn(FakeAftertime(), SPEC, fake_sdk(script), lambda event: None))
    assert body["status"] == "done" and body["result"] == "План: 1. крок"

    async def failing(client, options):
        yield ResultMessage(is_error=True, subtype="error_during_execution", result=None, errors=["auth"])
        raise AssertionError("read past an error result")  # pragma: no cover

    body = run(Turn(FakeAftertime(), SPEC, fake_sdk(failing), lambda event: None))
    assert body["status"] == "error" and body["error"] == "auth"


def test_turn_waiting_for_agents_stops_and_times_out(monkeypatch):
    monkeypatch.setattr(runner_module, "WAIT_STEP_S", 0.01)

    async def hanging(client, options):
        yield TaskStartedMessage("a1", "Explore")
        yield AssistantMessage([TextBlock("чекаю")])
        yield ResultMessage(result="чекаю")
        await asyncio.sleep(30)  # the agent never reports
        yield ResultMessage()  # pragma: no cover

    api = FakeAftertime(stop_after_events=3)  # Aftertime asks to stop while the runner waits
    body = run(Turn(api, SPEC, fake_sdk(hanging), lambda event: None))
    assert body["status"] == "stopped"

    monkeypatch.setattr(runner_module, "WAIT_RUNNING_S", 0.05)
    api = FakeAftertime()
    body = run(Turn(api, SPEC, fake_sdk(hanging), lambda event: None))
    assert body["status"] == "done" and body["result"] == "чекаю"
    assert any("не дочекались: Explore" in event["data"].get("text", "") for event in api.events if event["kind"] == "notice")


def test_permission_engine_decides_before_a_person(tmp_path):
    """1.16.0: Aftertime allows or denies by its rules; a person is asked only on «ask», with the reason attached."""
    script = tmp_path / "probe.ps1"
    script.write_text("﻿$r = Read-SkiQuery $q @('A')", encoding="utf-8")

    async def run_calls(client, options):
        allowed = await options.can_use_tool("Bash", {"command": f"cd {tmp_path}; powershell -File probe.ps1"}, Context())
        refused = await options.can_use_tool("mcp__x__drop", {}, Context())
        asked = await options.can_use_tool("Bash", {"command": "make"}, Context())
        plan = await options.can_use_tool("ExitPlanMode", {"plan": "1"}, Context())
        assert isinstance(allowed, PermissionResultAllow) and isinstance(refused, PermissionResultDeny)
        assert "правило X" in refused.message and isinstance(asked, PermissionResultAllow) and isinstance(plan, PermissionResultAllow)
        yield AssistantMessage([TextBlock("ок")])
        yield ResultMessage()

    api = FakeAftertime(verdicts={
        "mcp__x__drop": {"decision": "deny", "reason": "правило X", "rule": "X"},
    })
    original = api.call

    def call(method, path, body=None):
        if path.endswith("/decide") and body["tool"] == "Bash" and "probe.ps1" in body["input"]["command"]:
            api.calls.append((method, path, body))
            assert list(body["files"].values()) == ["$r = Read-SkiQuery $q @('A')"] and body["temp"]
            return {"decision": "allow", "reason": "скрипт", "layer": "правило", "rule": "Скрипт без ознак запису"}
        return original(method, path, body)

    api.call = call
    body = run(Turn(api, SPEC, fake_sdk(run_calls), lambda event: None))
    assert body["status"] == "done"
    decided = [call[2]["tool"] for call in api.calls if call[1].endswith("/decide")]
    assert decided == ["Bash", "mcp__x__drop", "Bash"]  # never for a plan
    approvals = [call[2] for call in api.calls if call[1].endswith("/approvals")]
    assert [item["tool"] for item in approvals] == ["Bash", "ExitPlanMode"]
    assert approvals[0]["policy"]["reason"] == "немає правила" and "policy" not in approvals[1]
    policies = [event["data"] for event in api.events if event["kind"] == "policy"]
    assert [item["decision"] for item in policies] == ["allow", "deny"]


def test_question_waits_for_the_person_and_returns_answers(monkeypatch):
    """29.11, session 26089: a question after the background agents; the person answers later than the silence limit."""
    monkeypatch.setattr(runner_module, "WAIT_STEP_S", 0.01)
    monkeypatch.setattr(runner_module, "WAIT_ANSWER_S", 0.05)
    monkeypatch.setattr(runner_module, "POLL_APPROVAL", 0.03)
    questions = [{"question": "Яка технологія?", "header": "Технологія", "multiSelect": False,
                  "options": [{"label": "HTML", "description": "поле HTML"}, {"label": "Форма", "description": "звичайна форма"}]}]
    got: list = []

    async def script(client, options):
        yield TaskStartedMessage("a1", "Explore")
        yield AssistantMessage([TextBlock("Чекаю агента")])
        yield ResultMessage(result="Чекаю агента")
        yield TaskNotificationMessage("a1")
        yield AssistantMessage([ToolUseBlock("q1", "AskUserQuestion", {"questions": questions})])
        got.append(await options.can_use_tool("AskUserQuestion", {"questions": questions}, Context()))
        yield AssistantMessage([TextBlock("Беру HTML")])
        yield ResultMessage(result="Беру HTML")

    class SlowPerson(FakeAftertime):
        def call(self, method, path, body=None):
            if path.startswith("/runner/approvals/") and self.polls < 8:  # ~0.25 s - five times the silence limit
                self.polls += 1
                return {"id": "a1", "status": "pending", "stop": False}
            return super().call(method, path, body)

    api = SlowPerson(decision={"status": "allow", "answers": {"Яка технологія?": "HTML"}})
    profile = {**PROFILE, "auto_allow": [".*"]}  # even «allow everything» does not answer for the person
    body = run(Turn(api, {**SPEC, "profile": profile}, fake_sdk(script), lambda event: None))
    assert body["status"] == "done" and body["result"] == "Беру HTML"
    assert isinstance(got[0], PermissionResultAllow)
    assert got[0].updated_input == {"questions": questions, "answers": {"Яка технологія?": "HTML"}}
    assert not any("Хід закрито" in event["data"].get("text", "") for event in api.events if event["kind"] == "notice")


def fake_live_sdk(responder):
    """A client that lives between turns: ``responder(prompt, client)`` is an async generator of the answer."""
    log: list[tuple] = []

    class LiveClient:
        def __init__(self, options):
            self.options = options
            self.inbox: asyncio.Queue = asyncio.Queue()
            self.connected = False
            log.append(("new", getattr(options, "resume", None), getattr(options, "effort", None)))

        async def connect(self):
            self.connected = True

        async def disconnect(self):
            self.connected = False
            log.append(("disconnect",))

        async def set_model(self, model):
            log.append(("model", model))

        async def set_permission_mode(self, mode):
            log.append(("mode", mode))

        async def interrupt(self):
            log.append(("interrupt",))

        async def query(self, prompt):
            async def feed():
                async for message in responder(prompt, self):
                    await self.inbox.put(message)
            asyncio.get_running_loop().create_task(feed())

        async def receive_messages(self):
            while True:
                yield await self.inbox.get()

    sdk = types.SimpleNamespace(ClaudeSDKClient=LiveClient, ClaudeAgentOptions=ClaudeAgentOptions, HookMatcher=HookMatcher,
                                PermissionResultAllow=PermissionResultAllow, PermissionResultDeny=PermissionResultDeny,
                                PermissionUpdate=PermissionUpdate)
    return sdk, log


LIVE_SPEC = {**SPEC, "resume": None, "fork": False, "session_id": "s1"}


def test_live_session_keeps_one_client_between_turns(monkeypatch):
    monkeypatch.setattr(runner_module, "IDLE_CLOSE_S", 5)

    async def responder(prompt, client):
        yield SystemMessage("init", {"session_id": "sdk-1", "model": "m"})
        yield AssistantMessage([TextBlock(f"відповідь на {prompt}")])
        yield ResultMessage(result=f"відповідь на {prompt}")

    sdk, log = fake_live_sdk(responder)

    async def scenario():
        pool = runner_module.LivePool(lambda event: None)
        api = FakeAftertime()
        first = await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t1", "prompt": "1"}, sdk, lambda event: None))
        second = await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t2", "prompt": "2", "mode": "acceptEdits", "model": "claude-sonnet-5-5"}, sdk, lambda event: None))
        third = await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t3", "prompt": "3", "effort": "low"}, sdk, lambda event: None))
        live = pool.sessions["s1"]
        await pool.close()
        return first, second, third, live, api

    first, second, third, live, api = asyncio.run(scenario())
    assert [first["result"], second["result"], third["result"]] == ["відповідь на 1", "відповідь на 2", "відповідь на 3"]
    # one client for turns 1-2 (mode and model switched on it), a new one resuming the conversation for the new effort
    assert log == [("new", None, "max"), ("model", "claude-sonnet-5-5"), ("mode", "acceptEdits"),
                   ("disconnect",), ("new", "sdk-1", "low"), ("disconnect",)]
    notices = [event["data"]["text"] for event in api.events if event["kind"] == "notice"]
    assert "Продовження в тому самому процесі Claude Code" in notices
    assert any(text.startswith("Налаштування сесії змінились") for text in notices)
    assert live.closed


def test_live_session_closes_after_stop_idle_and_for_room(monkeypatch):
    monkeypatch.setattr(runner_module, "IDLE_CLOSE_S", 0.1)
    monkeypatch.setattr(runner_module, "WAIT_STEP_S", 0.01)

    async def responder(prompt, client):
        yield AssistantMessage([TextBlock("ок")])
        if prompt == "error":
            yield ResultMessage(is_error=True, subtype="error_during_execution", result=None, errors=["boom"], session_id="sdk-2")
        else:
            yield ResultMessage(result="ок", session_id="sdk-2")

    sdk, log = fake_live_sdk(responder)

    async def scenario():
        pool = runner_module.LivePool(lambda event: None, limit=1)
        api = FakeAftertime()
        failed = await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t1", "prompt": "error"}, sdk, lambda event: None))
        after = len(log)
        await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t2", "prompt": "ok"}, sdk, lambda event: None))
        resumed = log[after]
        await pool.run(Turn(api, {**LIVE_SPEC, "turn_id": "t3", "prompt": "ok", "session_id": "s2"}, sdk, lambda event: None))
        await asyncio.sleep(0)
        evicted = "s1" not in pool.sessions
        await asyncio.sleep(0.3)
        return failed, log[:after], resumed, evicted, dict(pool.sessions)

    failed, before, resumed, evicted, left = asyncio.run(scenario())
    assert failed["status"] == "error" and before == [("new", None, "max"), ("disconnect",)]  # an error does not keep the client
    assert resumed == ("new", "sdk-2", "max")  # the next turn resumes the conversation
    assert evicted and left == {}  # limit 1 closed s1 for s2; idle closed s2
    assert log.count(("disconnect",)) == 3


def test_turn_sdk_error_is_scrubbed():
    async def broken(client, options):
        raise RuntimeError("CLI failed with sk-ant-secret123")
        yield  # pragma: no cover

    api = FakeAftertime()
    body = run(Turn(api, SPEC, fake_sdk(broken), lambda event: None))
    assert body["status"] == "error" and "sk-ant-***" in body["error"] and "secret123" not in body["error"]


def test_command_engine_streams_output():
    import sys

    spec = {**SPEC, "connection": {"id": "cli", "engine": "command", "trusted": True,
                                   "command": [sys.executable, "-c", "import sys; print('відповідь:', sys.argv[1]); print('{model}')", "{prompt}"]}}
    api = FakeAftertime()
    body = run(runner_module.make_turn(api, spec, None, lambda event: None))
    assert body == {"status": "done", "error": None}
    text = "".join(event["data"].get("text", "") for event in api.events if event["kind"] == "text")
    assert "відповідь: Зроби" in text and "claude-opus-5-5" in text
    failing = {**spec, "connection": {**spec["connection"], "command": [sys.executable, "-c", "import sys; sys.exit(3)", "{prompt}"]}}
    assert run(runner_module.make_turn(FakeAftertime(), failing, None, lambda event: None))["status"] == "error"


def test_hello_reports_engines_and_login(tmp_path, monkeypatch):
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path))
    monkeypatch.setattr(runner_module.shutil, "which", lambda name: None)
    runner_module._STATE_CACHE.clear()
    body = runner_module.hello_body(None, "no sdk", [], 1, "H")
    assert body["engines"] == {"command": "1"} and body["claude_login"] is False and body["home"] == "H" and body["os_user"]
    (tmp_path / ".credentials.json").write_text("{}", encoding="utf-8")
    runner_module._STATE_CACHE.clear()
    assert runner_module.hello_body(None, None, [], 1)["claude_login"] is True


def test_rate_limit_event_goes_to_aftertime():
    # 0.5.0: the limits of the Claude account (window, used part, reset) and the HTTP status of a failed call
    from types import SimpleNamespace

    RateLimitEvent = type("RateLimitEvent", (), {})
    message = RateLimitEvent()
    message.rate_limit_info = SimpleNamespace(status="rejected", rate_limit_type="five_hour", resets_at=1795999999, utilization=1.0,
                                              overage_status=None)
    message.session_id = "s1"
    events, session_id = events_of(message)
    assert session_id == "s1" and events[0]["kind"] == "limit"
    assert events[0]["data"] == {"status": "rejected", "type": "five_hour", "resets_at": 1795999999, "utilization": 1.0, "overage_status": None}
    ResultMessage = type("ResultMessage", (), {})
    result = ResultMessage()
    for key, value in {"subtype": "success", "is_error": True, "result": "API Error: 429", "num_turns": 1, "session_id": "s1",
                       "total_cost_usd": 0.5, "usage": {}, "errors": [], "api_error_status": 429}.items():
        setattr(result, key, value)
    assert finish_of(result, False)["api_error_status"] == 429


def test_calls_wait_out_an_update_of_aftertime(monkeypatch):
    """0.6.0: while Aftertime is restarted (connection refused, 502) the turn waits; an answer of the API is not retried."""
    import urllib.error
    api = runner_module.Aftertime("http://127.0.0.1:1", "t")
    answers: list[Any] = [urllib.error.URLError("refused"), OSError("HTTP 502 /x: bad gateway"), {"ok": True}]

    def fake_call(method, path, body=None):
        item = answers.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item

    notes: list[str] = []
    monkeypatch.setattr(api, "call", fake_call)
    monkeypatch.setattr(runner_module.time, "sleep", lambda seconds: None)
    assert api.patient("POST", "/x", {}, 60, notes.append) == {"ok": True}
    assert len(notes) == 2 and "недоступний" in notes[0] and "знову доступний" in notes[1]
    answers[:] = [OSError("HTTP 409 /x: conflict")]
    try:
        api.patient("POST", "/x", {}, 60)
        raise AssertionError("4xx must not be retried")
    except OSError as error:
        assert "409" in str(error)
    assert runner_module.transient(urllib.error.URLError("x")) and not runner_module.transient(OSError("HTTP 500 /x: boom"))


def test_transcript_follows_the_session_to_another_account(tmp_path, monkeypatch):
    """0.6.0: the journal of a conversation is copied into the account folder of the turn, once."""
    home = tmp_path / "home"
    monkeypatch.setattr(runner_module.Path, "home", lambda: home)
    sid = "0f8e6a2c-1111-2222-3333-444455556666"
    source = home / ".claude" / "projects" / "D--DEV2"
    (source / sid / "subagents").mkdir(parents=True)
    (source / f"{sid}.jsonl").write_text("{}\n", encoding="utf-8")
    (source / sid / "subagents" / "a.jsonl").write_text("{}\n", encoding="utf-8")
    second = tmp_path / "acc2"
    monkeypatch.setattr(runner_module, "CONFIG_DIRS", [str(second)])
    assert runner_module.carry_transcript(sid, {"CLAUDE_CONFIG_DIR": str(second)}) is True
    assert (second / "projects" / "D--DEV2" / f"{sid}.jsonl").is_file()
    assert (second / "projects" / "D--DEV2" / sid / "subagents" / "a.jsonl").is_file()
    assert runner_module.carry_transcript(sid, {"CLAUDE_CONFIG_DIR": str(second)}) is False  # already there
    assert runner_module.carry_transcript("../evil", {"CLAUDE_CONFIG_DIR": str(second)}) is False
    status = runner_module.account_status(None, str(tmp_path / "none"))
    assert status["login"] is False and status.get("missing") is True


def test_turn_sends_pasted_images_as_blocks(tmp_path):
    """0.7.0: pictures of the message - image blocks of the user message and copies in <task folder>/images."""
    png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

    async def script(client, options):
        yield SystemMessage("init", {"session_id": "sdk-1", "model": "m"})
        yield ResultMessage()

    sdk = fake_sdk(script)
    spec = {**SPEC, "work_dir": str(tmp_path), "images": [{"id": "a" * 32, "name": "Знімок екрана.png", "media_type": "image/png", "data": png}]}
    body = run(Turn(FakeAftertime(), spec, sdk, lambda event: None))
    assert body["status"] == "done"
    prompt = sdk.ClaudeSDKClient.last.prompt
    assert not isinstance(prompt, str)

    async def first():
        async for message in prompt:
            return message
    message = asyncio.run(first())
    content = message["message"]["content"]
    assert content[0]["type"] == "text" and content[0]["text"].startswith("Зроби") and "images" in content[0]["text"]
    assert content[1] == {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": png}}
    saved = list((tmp_path / "images").iterdir())
    assert len(saved) == 1 and saved[0].name == "aaaaaaaa-Знімок екрана.png" and saved[0].read_bytes()[:4] == b"\x89PNG"


def test_turn_without_images_sends_text():
    async def script(client, options):
        yield ResultMessage()

    sdk = fake_sdk(script)
    run(Turn(FakeAftertime(), SPEC, sdk, lambda event: None))
    assert sdk.ClaudeSDKClient.last.prompt == "Зроби"


def test_files_of_the_task_go_to_the_attachments_folder(tmp_path):
    # 0.8.0 (Aftertime 1.39.0, B24 26088): the attachments of the Bitrix24 task in <task folder>/attachments
    import base64

    from pathlib import Path

    from aftertime_agents.runner import save_files

    files = [{"name": "палиці і окуляри.xlsx", "data": base64.b64encode(b"xlsx").decode()},
             {"name": "a/b:c.png", "data": base64.b64encode(b"png!").decode()}]
    written = save_files(files, str(tmp_path))
    assert sorted(Path(path).name for path in written) == ["a_b_c.png", "палиці і окуляри.xlsx"]
    assert (tmp_path / "attachments" / "палиці і окуляри.xlsx").read_bytes() == b"xlsx"
    assert save_files(files, str(tmp_path)) == []  # the same size is not rewritten
    assert save_files(files, None) == [] and save_files([], str(tmp_path)) == []


def test_a_batch_aftertime_rejects_does_not_block_the_turn():
    """0.9.0 (сесія #26088, 30.11): a tool result with \u0000 made Aftertime answer 500 to every batch, so the turn never
    learnt it was stopped. NUL is replaced before sending; a batch rejected 3 times goes event by event."""
    class Picky(FakeAftertime):
        def call(self, method, path, body=None):
            if path.endswith("/events") and any("BAD" in str(event) for event in body["events"]):
                self.calls.append((method, path, body))
                raise OSError(f"HTTP 500 {path}: Internal Server Error")
            if path.endswith("/events") and any("\x00" in str(event) for event in body["events"]):
                raise AssertionError("NUL reached Aftertime")
            return super().call(method, path, body)

    api = Picky()
    turn = Turn(api, dict(SPEC), fake_sdk(lambda client, options: iter(())), lambda line: None)
    turn.emit("tool_result", {"content": "a\x00b"})
    asyncio.run(turn.flush())
    assert api.events[-1]["data"]["content"] == "a\ufffdb"
    turn.emit("text", {"text": "BAD"})
    turn.emit("text", {"text": "good"})
    for _ in range(3):
        asyncio.run(turn.flush())
    assert [event["data"].get("text") for event in api.events[1:]] == [api.events[1]["data"]["text"], "good"]
    assert "не прийняв" in api.events[1]["data"]["text"] and not turn.buffer
    api.stop_after_events = 1
    turn.emit("text", {"text": "ще"})
    asyncio.run(turn.flush())
    assert turn.stop is True

def test_unattended_modes_decide_in_the_hook():
    """0.10.0 (Aftertime--ENTERPRICE#5): auto, dontAsk, bypassPermissions - the engine of Aftertime decides in PreToolUse."""
    verdicts = {"Bash": {"decision": "deny", "reason": "push заборонено"}, "Write": {"decision": "allow", "reason": "тека задачі"}}

    async def check(mode):
        api = FakeAftertime(verdicts=verdicts)
        turn = Turn(api, {**SPEC, "mode": mode}, fake_sdk(None), lambda event: None)
        assert turn.mode() == mode
        hook = turn.pre_tool_use
        deny = await hook({"tool_name": "Bash", "tool_input": {"command": "echo"}}, "u1", None)
        allow = await hook({"tool_name": "Write", "tool_input": {"file_path": "x"}}, "u2", None)
        ask = await hook({"tool_name": "Edit", "tool_input": {"file_path": "x"}}, "u3", None)
        person = await hook({"tool_name": "AskUserQuestion", "tool_input": {}}, "u4", None)
        decide_calls = sum(1 for call in api.calls if call[1].endswith("/decide"))
        return turn, api, deny, allow, ask, person, decide_calls

    for mode in ("auto", "dontAsk", "bypassPermissions"):
        turn, api, deny, allow, ask, person, calls = asyncio.run(check(mode))
        assert deny["hookSpecificOutput"]["permissionDecision"] == "deny"
        assert allow["hookSpecificOutput"]["permissionDecision"] == "allow"
        assert person["hookSpecificOutput"]["permissionDecision"] == "ask"
        assert calls == 3
        if mode == "dontAsk":
            assert ask["hookSpecificOutput"]["permissionDecision"] == "deny"
        else:
            assert ask == {} and "u3" in turn.hook_verdicts

    async def default_mode():
        api = FakeAftertime(verdicts=verdicts)
        turn = Turn(api, {**SPEC, "mode": "default"}, fake_sdk(None), lambda event: None)
        answer = await turn.pre_tool_use({"tool_name": "Write", "tool_input": {"file_path": "x"}}, "u1", None)
        return answer, api.calls

    answer, calls = asyncio.run(default_mode())
    assert answer == {} and not calls  # the old modes: the engine is asked in can_use_tool, not in the hook

    async def silent():  # an Aftertime that cannot decide: nothing runs unchecked
        turn = Turn(FakeAftertime(verdicts=None), {**SPEC, "mode": "bypassPermissions"}, fake_sdk(None), lambda event: None)
        return await turn.pre_tool_use({"tool_name": "Write", "tool_input": {}}, "u1", None)

    assert asyncio.run(silent())["hookSpecificOutput"]["permissionDecision"] == "deny"
