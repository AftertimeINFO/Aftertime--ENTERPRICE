"""Runner of Aftertime agents on the host: claims turns, runs them with the Claude Agent SDK, reports back.

One turn = one ``ClaudeSDKClient`` (``resume`` continues the session's conversation, ``fork_session`` starts a branch).
Every tool call the profile does not deny or auto-allow waits for a person in Aftertime (``can_use_tool``); denied
calls are refused by a ``PreToolUse`` hook before anyone is asked. A stop from Aftertime interrupts the client.
"""

from __future__ import annotations

import asyncio
import getpass
import json
import os
import platform
import re
import shutil
import socket
import sys
import time
from pathlib import Path
import urllib.error
import urllib.request
from typing import Any, Callable

from aftertime_agents import __version__
from aftertime_agents.rules import auto_allowed, denied, describe
from aftertime_agents.translate import events_of, finish_of, now, scrub

FLUSH_EVERY = 1.0
REJECTED = re.compile(r"HTTP (4\d\d|500) ")  # 0.9.0: Aftertime answered and refused (not an outage: 502/503/504, no connection)
REJECTED_TRIES = 3


def nul_free(data: Any) -> Any:
    """0.9.0: \\u0000 (a tool result that read a binary file) replaced - PostgreSQL text and JSONB reject it."""
    if isinstance(data, str):
        return data.replace("\x00", "�") if "\x00" in data else data
    if isinstance(data, dict):
        return {nul_free(key) if isinstance(key, str) else key: nul_free(value) for key, value in data.items()}
    if isinstance(data, list):
        return [nul_free(item) for item in data]
    return data
POLL_APPROVAL = 1.5
FINISH_PATIENCE = 3600.0  # 0.6.0: how long the end of a turn waits for Aftertime (an update, a restart)
HELLO_EVERY = 20.0
IDLE_POLL = 3.0
MODES = ("plan", "default", "acceptEdits", "auto", "dontAsk", "bypassPermissions")
# 0.10.0 (AftertimeINFO/Aftertime--ENTERPRICE#5): in these modes Claude Code does not call ``can_use_tool`` for every
# call (auto - its classifier decides, dontAsk - what is not allowed is refused, bypassPermissions - nothing is asked),
# so the permission engine of Aftertime decides in the PreToolUse hook: its «deny» holds in every mode, its «allow»
# lets the call run, its «ask» is refused in dontAsk and left to Claude Code otherwise. bypassPermissions is given by
# Aftertime only to read-only contours.
UNATTENDED = ("auto", "dontAsk", "bypassPermissions")
# Background work of a turn (Aftertime 1.14.1). A result ends one answer of Claude Code, not the turn: agents it started
# in the background go on, and the completion of each wakes the session for one more answer.
# 0.9.1 (#26088, 30.11): background shells too (Bash with run_in_background). The agent said «чекаю на результат», the
# turn ended as «Готово» and the result was lost with the live client. Checked 30.11 on the real SDK: a finished
# background Bash wakes Claude Code for one more answer (origin task-notification). A shell that never ends (a server,
# tail -f) is bounded by WAIT_RUNNING_S of silence, then the turn closes with a notice; «Зупинити» ends it at once.
WAITED_TASK_TYPES = {"local_agent", "local_workflow", "local_bash"}
SHELL_TASK_TYPES = {"local_bash"}
TERMINAL_TASK_STATUSES = {"completed", "failed", "stopped", "killed"}
WAIT_RUNNING_S = 1800.0  # silence while background agents run (their progress messages reset it)
WAIT_ANSWER_S = 120.0  # silence after the last agent finished, while the answer to it is owed
WAIT_STEP_S = 2.0  # how often a waiting turn checks the stop from Aftertime
# Live clients (1.14.1): one Claude Code process per session between its turns, as the Agent SDK recommends for chat
# (streaming input) instead of a new process with ``resume`` for each message. Closed after this idle time, when more
# sessions are live than the limit (the oldest idle one), or when a turn did not end cleanly; then the next turn resumes.
PERSON_ONLY = ("ExitPlanMode", "AskUserQuestion")  # a plan and a question are always for a person
SCRIPT_LIMIT = 300_000
IDLE_CLOSE_S = float(os.environ.get("AFTERTIME_AGENTS_IDLE_S") or 900)
LIVE_LIMIT = int(os.environ.get("AFTERTIME_AGENTS_LIVE_LIMIT") or 4)
# 0.9.2: one line of the Claude Code stream (a tool result with a screenshot, a big file, a long log) may exceed 1 MB -
# the default buffer of the SDK - and the turn failed with «CLIJSONDecodeError: JSON message exceeded maximum buffer
# size of 1048576 bytes». The events of Aftertime are clipped by translate.py, so only the reading buffer grows.
MAX_BUFFER_MB = max(1, int(os.environ.get("AFTERTIME_AGENTS_MAX_BUFFER_MB") or 64))
# Tools that wake a session by themselves later: with a live client their messages would land in the next person's
# turn, so a session has none.
SESSION_TIMERS = ("CronCreate", "CronDelete", "ScheduleWakeup")


class BackgroundTasks:
    """Background agents of a turn from the SDK task messages, and whether an answer to a finished one is still owed."""

    def __init__(self) -> None:
        self.running: dict[str, str] = {}
        self.owed = False
        self.spoke = False  # the main agent answered in this turn

    def see(self, message: Any) -> None:
        name = type(message).__name__
        task_id = getattr(message, "task_id", None)
        if name == "TaskStartedMessage" and getattr(message, "task_type", None) in WAITED_TASK_TYPES:
            description = str(getattr(message, "description", "") or "") or str(task_id)
            shell = getattr(message, "task_type", None) in SHELL_TASK_TYPES
            self.running[task_id] = f"команда «{description}»" if shell else description
        elif name in ("TaskNotificationMessage", "TaskUpdatedMessage") and task_id in self.running:
            status = getattr(message, "status", None) or (getattr(message, "patch", None) or {}).get("status")
            if status in TERMINAL_TASK_STATUSES:
                del self.running[task_id]
                self.owed = True
        elif name == "AssistantMessage" and getattr(message, "parent_tool_use_id", None) is None:
            self.owed = False  # the main agent spoke after the completion: it has seen it
            self.spoke = True

    def settled(self, result: Any) -> bool:
        """Whether this result ends the turn.

        A successful result before the main agent said anything is not the answer: on ``resume`` Claude Code first
        reports agents of the previous turn as stopped and closes that with an empty result (``num_turns`` 0), then
        answers the prompt (29.11, session 26089). An error result always ends the turn.
        """
        if getattr(result, "is_error", False):
            return True
        if not self.spoke:
            return False
        return not self.running and not self.owed

    def wait_s(self) -> float:
        return WAIT_RUNNING_S if self.running else WAIT_ANSWER_S


class Aftertime:
    """The agents plugin API with the token of an Aftertime agent."""

    def __init__(self, url: str, token: str, timeout: float = 30) -> None:
        self.base = url.rstrip("/") + "/plugins/agents"
        self.token = token
        self.timeout = timeout

    def call(self, method: str, path: str, body: Any = None) -> Any:
        request = urllib.request.Request(
            self.base + path, method=method,
            data=json.dumps(body, default=str).encode("utf-8") if body is not None else None,
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.token}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                raw = response.read()
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")[:300]
            raise OSError(f"HTTP {error.code} {path}: {detail}") from None
        return json.loads(raw) if raw else None

    def patient(self, method: str, path: str, body: Any = None, patience: float = 1800,
                note: Callable[[str], None] | None = None) -> Any:
        """0.6.0: a call the turn depends on survives an update of Aftertime: while the API is unreachable (connection
        refused, timeout, 502/503/504 of a restarting proxy) it is repeated with a growing pause, up to ``patience``
        seconds; an answer of the API itself (4xx, 500) is raised at once."""
        deadline = time.monotonic() + patience
        pause, told = 2.0, False
        while True:
            try:
                answer = self.call(method, path, body)
                if told and note:
                    note(f"Aftertime знову доступний: {path}")
                return answer
            except OSError as error:
                if not transient(error) or time.monotonic() + pause > deadline:
                    raise
                if not told and note:
                    note(f"Aftertime недоступний ({error}); хід агента триває, виклик {path} повторюю до {int(patience)} с")
                    told = True
                time.sleep(pause)
                pause = min(pause * 2, 15.0)


def transient(error: BaseException) -> bool:
    """The API is away (restarting, updated), not answering «no»: worth waiting for."""
    text = str(error)
    if text.startswith("HTTP "):
        return text[5:8] in ("502", "503", "504")
    return True  # URLError, ConnectionRefused/Reset, timeouts - all OSError without an HTTP status


def temp_folders() -> list[str]:
    """The TEMP of the runner user: an agent's scratch folder, where Aftertime lets it write without asking."""
    return sorted({value for value in (os.environ.get("TEMP"), os.environ.get("TMP")) if value})


SCRIPT_PATH = re.compile(r"""(?:"([^"\n]+?\.ps1)"|'([^'\n]+?\.ps1)'|([^\s"';&|<>()]+\.ps1))""", re.IGNORECASE)
CD_PATH = re.compile(r"""\bcd\s+(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"';&|<>()]+))""")


def windows_path(text: str) -> str:
    found = re.match(r"^/([a-zA-Z])(/.*)?$", text)
    return f"{found.group(1)}:{(found.group(2) or '/')}" if found else text


def scripts_of(tool_input: Any, cwd: str | None) -> dict[str, str]:
    """PowerShell scripts a shell call names that already exist (``-File x.ps1``): Aftertime decides by their text."""
    command = str((tool_input or {}).get("command") or "") if isinstance(tool_input, dict) else ""
    if ".ps1" not in command.lower():
        return {}
    bases = [base for base in [cwd] + [windows_path(next(filter(None, found.groups()))) for found in CD_PATH.finditer(command)] if base]
    found: dict[str, str] = {}
    for match in SCRIPT_PATH.finditer(command):
        raw = windows_path(next(filter(None, match.groups())))
        candidates = [Path(raw)] if Path(raw).is_absolute() else [Path(base) / raw for base in bases]
        for path in candidates:
            try:
                if path.is_file() and path.stat().st_size <= SCRIPT_LIMIT:
                    found[str(path.resolve())] = path.read_text(encoding="utf-8-sig", errors="replace")
                    break
            except OSError:
                continue
    return found


def save_files(files: list[dict[str, Any]] | None, work_dir: str | None) -> list[str]:
    """0.8.0: copies of the files of the task (attachments of the Bitrix24 task) in ``<task folder>/attachments``; a file
    already there with the same size is not rewritten (the agent may have it open). Returns the paths written now."""
    if not files or not work_dir:
        return []
    import base64  # noqa: PLC0415
    folder = Path(work_dir) / "attachments"
    folder.mkdir(parents=True, exist_ok=True)
    written = []
    for item in files:
        name = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", str(item.get("name") or "")).strip(" .")[:120] or "file"
        target = folder / name
        data = base64.b64decode(str(item.get("data") or ""))
        if target.exists() and target.stat().st_size == len(data):
            continue
        target.write_bytes(data)
        written.append(str(target))
    return written


def save_images(images: list[dict[str, Any]] | None, work_dir: str | None) -> list[str]:
    """0.7.0: copies of the pictures of the message in ``<task folder>/images`` - the agent can name, open or attach
    the file (Claude Code sees the picture itself from the image block); nothing is written without a folder."""
    if not images or not work_dir:
        return []
    import base64  # noqa: PLC0415
    folder = Path(work_dir) / "images"
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for item in images:
        name = re.sub(r"[^\w.() -]+", "_", str(item.get("name") or "image"))[:80].strip() or "image"
        if "." not in name:
            name += ".png"
        target = folder / f"{str(item.get('id') or '')[:8]}-{name}"
        target.write_bytes(base64.b64decode(str(item.get("data") or "")))
        paths.append(str(target))
    return paths


def prompt_content(prompt: str, images: list[dict[str, Any]] | None, paths: list[str]) -> list[dict[str, Any]]:
    """The content of the user message: the text (with where the copies lie) and an image block per picture."""
    text = prompt or ""
    if paths:
        text = (text + "\n\n" if text else "") + "Вкладені картинки (копії в теці задачі):\n" + "\n".join(f"- {one}" for one in paths)
    content: list[dict[str, Any]] = [{"type": "text", "text": text or "(картинка без тексту)"}]
    for item in images or []:
        content.append({"type": "image", "source": {"type": "base64", "media_type": item.get("media_type") or "image/png",
                                                    "data": item.get("data") or ""}})
    return content


def hook_answer(decision: str, reason: str) -> dict[str, Any]:
    """The answer of the PreToolUse hook: allow, deny or ask, with the reason Claude Code shows the agent."""
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": decision, "permissionDecisionReason": reason}}


class Turn:
    def __init__(self, api: Any, spec: dict[str, Any], sdk: Any, echo: Callable[[dict], None]) -> None:
        self.api = api
        self.spec = spec
        self.sdk = sdk
        self.echo = echo
        self.id = spec["turn_id"]
        self.profile = spec.get("profile") or {}
        self.buffer: list[dict[str, Any]] = []
        self.unsent = False
        self.rejected = 0  # 0.9.0: tries of a batch Aftertime answered with 4xx/500
        self.sdk_session: str | None = None
        self.stop = False
        self.client: Any = None
        self.result: Any = None
        self.closing = False
        self.settled = False  # the turn ended on an answer with nothing left running: its live client may stay
        # 0.2.2: calls waiting for a person (an approval, a question): while one waits, the silence of the stream is
        # the person's, not the agent's - the first question of a live session closed the turn after 2 min (26089).
        self.asking = 0
        self.hook_verdicts: dict[str, dict[str, Any]] = {}  # 0.10.0: tool_use_id -> the verdict the hook already got

    # ---------------------------------------------------------- events and stop

    def call_patient(self, method: str, path: str, body: Any = None, patience: float = 1800) -> Any:
        """A call of the turn that waits out an update of Aftertime (``Api.patient``); a test double without it - one try."""
        note = lambda text: self.echo({"type": "info", "turn": self.id, "message": text})  # noqa: E731
        if hasattr(self.api, "patient"):
            return self.api.patient(method, path, body, patience, note)
        return self.api.call(method, path, body)

    def emit(self, kind: str, data: dict[str, Any]) -> None:
        self.buffer.append({"kind": kind, "at": now(), "data": data})

    async def flush(self) -> None:
        events, self.buffer = [nul_free(event) for event in self.buffer], []  # 0.9.0: PostgreSQL rejects \u0000
        try:
            answer = await asyncio.to_thread(self.api.call, "POST", f"/runner/turns/{self.id}/events",
                                             {"events": events, "sdk_session_id": self.sdk_session})
        except OSError as error:
            if REJECTED.match(str(error)) and events:
                # 0.9.0: an answer of Aftertime itself (4xx, 500), not an outage: the same batch would fail for ever and
                # the turn would never learn it is stopped (26088, 30.11) - after a few tries events go one by one
                self.rejected += 1
                if self.rejected >= REJECTED_TRIES:
                    self.rejected = 0
                    await self.flush_apart(events)
                    return
            self.buffer = events + self.buffer
            if not self.unsent:  # 0.6.0: once per outage, not every second while Aftertime is updated
                self.echo({"type": "error", "turn": self.id, "message": f"події не передано, зберігаю до відновлення Aftertime: {error}"})
            self.unsent = True
            return
        self.rejected = 0
        if self.unsent:
            self.echo({"type": "info", "turn": self.id, "message": f"Aftertime доступний, передано подій: {len(events)}"})
            self.unsent = False
        if (answer or {}).get("stop") and not self.stop:
            await self.interrupt("Зупинено в Aftertime")

    async def flush_apart(self, events: list[dict[str, Any]]) -> None:
        """0.9.0: a batch Aftertime rejects - each event on its own; one it rejects again becomes a short notice."""
        for index, event in enumerate(events):
            try:
                answer = await asyncio.to_thread(self.api.call, "POST", f"/runner/turns/{self.id}/events",
                                                 {"events": [event], "sdk_session_id": self.sdk_session})
            except OSError as error:
                if not REJECTED.match(str(error)):  # Aftertime went away meanwhile: the rest waits in the buffer
                    self.buffer = events[index:] + self.buffer
                    return
                self.echo({"type": "error", "turn": self.id, "message": f"подію {event.get('kind')} не прийнято, замінено приміткою: {error}"})
                note = {"kind": "notice", "at": event.get("at") or now(),
                        "data": {"text": f"Подію «{event.get('kind')}» Aftertime не прийняв: {str(error)[:300]}"}}
                try:
                    answer = await asyncio.to_thread(self.api.call, "POST", f"/runner/turns/{self.id}/events", {"events": [note]})
                except OSError:
                    continue
            if (answer or {}).get("stop") and not self.stop:
                await self.interrupt("Зупинено в Aftertime")

    async def interrupt(self, why: str) -> None:
        self.stop = True
        self.emit("status", {"status": "interrupting", "why": why})
        if self.client is not None:
            try:
                await self.client.interrupt()
            except Exception as error:  # the client may already be finishing
                self.echo({"type": "error", "turn": self.id, "message": f"interrupt: {error}"})

    async def flush_loop(self) -> None:
        # Ends by the flag, never by cancel: a cancel in the middle of flush() lost the events it had taken (1.14.1).
        while not self.closing:
            await asyncio.sleep(FLUSH_EVERY)
            await self.flush()

    # ---------------------------------------------------------- permissions

    async def pre_tool_use(self, input_data: dict[str, Any], tool_use_id: str | None, context: Any) -> dict[str, Any]:
        tool = str(input_data.get("tool_name") or "")
        reason = denied(self.profile, tool, input_data.get("tool_input"))
        if reason:
            self.emit("denied", {"tool": tool, "tool_use_id": tool_use_id, "rule": reason})
            return hook_answer("deny", f"Заборонено правилом Aftertime ({reason}). Не обходь заборону іншим інструментом; якщо дія потрібна - попроси людину.")
        mode = self.mode()
        if mode not in UNATTENDED:
            return {}
        if tool in PERSON_ONLY:  # a plan and a question stay with a person in every mode
            return hook_answer("ask", "Питання й план вирішує людина в Aftertime")
        tool_input = input_data.get("tool_input") or {}
        verdict = await self.policy(tool, tool_input)
        if verdict is None:  # Aftertime does not answer: nothing runs unchecked
            return hook_answer("deny", "Підсистема дозволів Aftertime не відповіла: виклик не виконано. Повтори пізніше або попроси людину.")
        decision = verdict.get("decision")
        if decision in ("allow", "deny"):
            self.emit("policy", {"tool": tool, "tool_use_id": tool_use_id, "decision": decision, "layer": verdict.get("layer"),
                                 "reason": verdict.get("reason"), "rule": verdict.get("rule"), "mode": mode})
        if decision == "deny":
            return hook_answer("deny", f"Заборонено підсистемою дозволів Aftertime: {verdict.get('reason') or verdict.get('rule') or ''}. "
                                       "Не обходь заборону іншим інструментом; якщо дія потрібна - попроси людину.")
        if decision == "allow":
            return hook_answer("allow", f"Дозволено Aftertime: {verdict.get('reason') or verdict.get('rule') or ''}")
        if mode == "dontAsk":
            self.emit("policy", {"tool": tool, "tool_use_id": tool_use_id, "decision": "deny", "layer": "режим",
                                 "reason": "режим «Не питати»: правила не дозволяють", "mode": mode})
            return hook_answer("deny", "Режим «Не питати»: правила Aftertime цей виклик не дозволяють, людину не питаю. "
                                       "Зроби інакше або скажи людині, якого дозволу бракує.")
        if tool_use_id:  # auto, bypassPermissions: Claude Code decides; if it asks, can_use_tool reuses this verdict
            self.hook_verdicts[tool_use_id] = verdict
        return {}

    async def can_use_tool(self, tool: str, tool_input: dict[str, Any], context: Any) -> Any:
        sdk = self.sdk
        reason = denied(self.profile, tool, tool_input)
        if reason:
            return sdk.PermissionResultDeny(message=f"Заборонено правилом Aftertime ({reason})")
        if self.stop:
            return sdk.PermissionResultDeny(message="Зупинено", interrupt=True)
        verdict = None
        if tool not in PERSON_ONLY:
            # 0.3.0 (Aftertime 1.16.0): the permission engine of Aftertime decides first; a person only when it says «ask»
            known = self.hook_verdicts.pop(str(getattr(context, "tool_use_id", None) or ""), None)
            verdict = known or await self.policy(tool, tool_input)
            if verdict is None and auto_allowed(self.profile, tool):  # an Aftertime before 1.16.0: the old rule
                return sdk.PermissionResultAllow(updated_input=tool_input)
            if verdict and verdict.get("decision") in ("allow", "deny"):
                self.emit("policy", {"tool": tool, "tool_use_id": getattr(context, "tool_use_id", None), "decision": verdict["decision"],
                                     "layer": verdict.get("layer"), "reason": verdict.get("reason"), "rule": verdict.get("rule")})
                if verdict["decision"] == "allow":
                    return sdk.PermissionResultAllow(updated_input=tool_input)
                return sdk.PermissionResultDeny(message=f"Заборонено підсистемою дозволів Aftertime: {verdict.get('reason') or verdict.get('rule') or ''}. "
                                                        "Не обходь заборону іншим інструментом; якщо дія потрібна - попроси людину.")
        await self.flush()  # the call the person decides on is already in the session
        self.asking += 1
        try:
            return await self.ask_person(tool, tool_input, context, verdict)
        finally:
            self.asking -= 1

    async def policy(self, tool: str, tool_input: dict[str, Any]) -> dict[str, Any] | None:
        """The decision of Aftertime on a call, or None when it cannot decide (an older Aftertime, no connection)."""
        body = {"tool": tool, "input": tool_input, "cwd": self.spec.get("cwd"), "temp": [self.spec["work_dir"]] if self.spec.get("work_dir") else temp_folders(),
                "files": scripts_of(tool_input, self.spec.get("cwd"))}
        try:
            verdict = await asyncio.to_thread(self.call_patient, "POST", f"/runner/turns/{self.id}/decide", body, 900)
        except OSError as error:
            if "HTTP 404" not in str(error):
                self.echo({"type": "error", "turn": self.id, "message": f"дозволи: {error}"})
            return None
        return verdict if isinstance(verdict, dict) and verdict.get("decision") in ("allow", "ask", "deny") else None

    async def ask_person(self, tool: str, tool_input: dict[str, Any], context: Any, verdict: dict[str, Any] | None = None) -> Any:
        sdk = self.sdk
        description = getattr(context, "description", None) or getattr(context, "title", None) or describe(tool, tool_input)
        try:
            asked = await asyncio.to_thread(self.call_patient, "POST", f"/runner/turns/{self.id}/approvals", {
                "tool": tool, "input": tool_input, "tool_use_id": getattr(context, "tool_use_id", None), "description": description,
                **({"policy": {key: verdict.get(key) for key in ("reason", "layer", "steps", "suggest", "analysis")}} if verdict else {})}, 3600)
        except OSError as error:  # 0.6.0: not a crash of the turn - the agent gets a refusal it can report
            return sdk.PermissionResultDeny(message=f"Aftertime недоступний, виклик не схвалено: {error}. Повтори пізніше або попроси людину.")
        if not asked.get("id") or asked.get("stop"):
            return sdk.PermissionResultDeny(message=asked.get("message") or "Зупинено", interrupt=True)
        limit = time.monotonic() + int(self.spec.get("approval_timeout_s") or 3600) + 120
        state = asked
        while state.get("status") == "pending":
            if time.monotonic() > limit:
                return sdk.PermissionResultDeny(message="Час на схвалення минув")
            await asyncio.sleep(POLL_APPROVAL)
            try:
                state = await asyncio.to_thread(self.api.call, "GET", f"/runner/approvals/{asked['id']}")
            except OSError as error:
                self.echo({"type": "error", "turn": self.id, "message": f"схвалення: {error}"})
                continue
            if state.get("stop") and state.get("status") == "pending":
                return sdk.PermissionResultDeny(message="Зупинено", interrupt=True)
        if state.get("status") == "allow" and tool == "AskUserQuestion":
            # the answers go back as the tool's input: {questions, answers: {question text: label(s) or own text}}
            answered: dict[str, Any] = {"questions": tool_input.get("questions") or [], "answers": state.get("answers") or {}}
            if state.get("response"):
                answered["response"] = state["response"]
            return sdk.PermissionResultAllow(updated_input=answered)
        if state.get("status") == "allow":
            updates = None
            mode_after = state.get("mode_after")
            if mode_after in MODES and hasattr(sdk, "PermissionUpdate"):
                updates = [sdk.PermissionUpdate(type="setMode", mode=mode_after, destination="session")]
            return sdk.PermissionResultAllow(updated_input=tool_input, updated_permissions=updates)
        message = state.get("message") or "Людина відхилила цей виклик"
        return sdk.PermissionResultDeny(message=message, interrupt=bool(state.get("stop")))

    # ---------------------------------------------------------- the turn

    def mode(self) -> str:
        return self.spec.get("mode") if self.spec.get("mode") in MODES else "default"

    def signature(self) -> str:
        """What a live client of the session was started with: a turn with another one needs a new client."""
        keys = ("cwd", "system_append", "setting_sources", "profile", "env", "effort", "connection", "max_turns")
        return json.dumps({key: self.spec.get(key) for key in keys}, sort_keys=True, default=str)

    def options(self, owner: Any = None, resume: str | None = None) -> Any:
        """Claude Agent SDK options of the turn: its contour profile and its connection (sign-in, model, effort, budget).

        ``owner`` - the live session whose callbacks pass each request to the turn it runs now (default: this turn);
        ``resume`` - the conversation to continue instead of the one in the spec.
        """
        sdk, spec = self.sdk, self.spec
        owner = owner or self
        conn = spec.get("connection") or {}
        values: dict[str, Any] = {
            "cwd": spec.get("cwd") or None,
            "model": spec.get("model") or None,
            "permission_mode": self.mode(),
            "system_prompt": {"type": "preset", "preset": "claude_code", "append": spec.get("system_append") or ""},
            "setting_sources": spec.get("setting_sources") or [],
            "disallowed_tools": list(self.profile.get("disallowed_tools") or []) + [tool for tool in SESSION_TIMERS if tool not in (self.profile.get("disallowed_tools") or [])],
            "max_turns": int(spec.get("max_turns") or 80),
            "can_use_tool": owner.can_use_tool,
            "hooks": {"PreToolUse": [sdk.HookMatcher(matcher=None, hooks=[owner.pre_tool_use])]},
            "env": {str(key): str(value) for key, value in (spec.get("env") or {}).items()},
            "max_buffer_size": MAX_BUFFER_MB * 1024 * 1024,
        }
        if resume:
            spec = {**spec, "resume": resume, "fork": False}
        if conn.get("fallback_model"):
            values["fallback_model"] = conn["fallback_model"]
        if spec.get("effort"):
            values["effort"] = spec["effort"]
        if conn.get("max_budget_usd"):
            values["max_budget_usd"] = float(conn["max_budget_usd"])
        if conn.get("thinking") == "summarized":
            values["thinking"] = {"type": "adaptive", "display": "summarized"}
        if conn.get("cli_path"):
            values["cli_path"] = conn["cli_path"]
        if spec.get("resume"):
            values["resume"] = spec["resume"]
            values["fork_session"] = bool(spec.get("fork"))
        return sdk.ClaudeAgentOptions(**values)

    async def receive(self, client: Any) -> None:
        """Messages of the turn until its work is done.

        A result ends the turn only when no background agent is running and none finished after the main agent last
        spoke; otherwise the runner keeps reading for the answer Claude Code gives when they finish (before 1.14.1 the
        turn ended at the first result and closed the client with its agents: the first live session stopped at
        «коли обидва агенти повернуться, складу план»). A stop ends the turn at the next result.
        """
        stream = client.receive_messages().__aiter__()
        tasks = BackgroundTasks()
        waiting = False
        pending: asyncio.Future | None = None
        try:
            while True:
                pending = asyncio.ensure_future(stream.__anext__())
                silence = 0.0
                while not pending.done():
                    await asyncio.wait({pending}, timeout=WAIT_STEP_S)
                    if pending.done() or not waiting:
                        continue
                    if self.asking:  # a person decides: Claude Code is silent on purpose
                        silence = 0.0
                        continue
                    silence += WAIT_STEP_S
                    if self.stop:  # stopped while only background agents work: no result will come
                        return
                    if silence >= tasks.wait_s():
                        left = ", ".join(tasks.running.values()) or "відповідь на завершені підагенти"
                        self.emit("notice", {"text": f"Хід закрито: {int(tasks.wait_s())} с без повідомлень, не дочекались: {left}"})
                        return
                try:
                    message = pending.result()
                except StopAsyncIteration:
                    return
                pending = None
                self.handle(message, tasks)
                if type(message).__name__ != "ResultMessage":
                    continue
                self.result = message
                if self.stop or tasks.settled(message):
                    self.settled = not self.stop and not getattr(message, "is_error", False)
                    return
                if not tasks.spoke:
                    waiting = True
                    continue
                if not waiting or tasks.running:
                    what = (f"фонових завдань: {len(tasks.running)} ({', '.join(tasks.running.values())})" if tasks.running
                            else "відповіді на завершені фонові завдання")
                    self.emit("notice", {"text": f"Агент відповів, хід триває: чекаю {what}"})
                waiting = True
        finally:
            if pending is not None and not pending.done():
                pending.cancel()
                try:
                    await pending
                except (asyncio.CancelledError, StopAsyncIteration, Exception):
                    pass
            closer = getattr(stream, "aclose", None)
            if closer is not None:  # the client's message stream stays open for the next turn of a live client
                try:
                    await closer()
                except Exception:  # noqa: BLE001
                    pass

    def handle(self, message: Any, tasks: BackgroundTasks) -> None:
        events, session_id = events_of(message)
        if session_id:
            self.sdk_session = session_id
        self.buffer.extend(events)
        tasks.see(message)

    async def converse(self, client: Any) -> None:
        self.client = client
        images = self.spec.get("images") or []
        if images:  # 0.7.0: pictures pasted into the message go to Claude Code as image blocks
            try:
                paths = save_images(images, self.spec.get("work_dir"))
            except (OSError, ValueError) as problem:
                paths = []
                self.echo({"type": "error", "turn": self.id, "message": f"копії картинок: {problem}"})
            content = prompt_content(self.spec.get("prompt") or "", images, paths)

            async def message() -> Any:
                yield {"type": "user", "message": {"role": "user", "content": content}, "parent_tool_use_id": None}
            self.emit("notice", {"text": f"Картинок у повідомленні: {len(images)}" + (f" (копії - {Path(paths[0]).parent})" if paths else "")})
            await client.query(message())
        else:
            await client.query(self.spec.get("prompt") or "")
        await self.receive(client)

    def keep_files(self) -> None:
        """0.8.0: the files of the task (spec ``files``) into the task folder; the agent learns their paths from the system prompt."""
        try:
            written = save_files(self.spec.get("files"), self.spec.get("work_dir"))
        except (OSError, ValueError) as problem:
            self.echo({"type": "error", "turn": self.id, "message": f"вкладення задачі: {problem}"})
            return
        if written:
            self.emit("notice", {"text": f"Вкладення задачі збережено в теці задачі: {len(written)} ({Path(written[0]).parent})"})

    async def run(self, live: Any = None) -> dict[str, Any]:
        """The turn with its own client, or on the live client of its session (``live``, run inside that session's
        worker task: the SDK client must be used in the task that connected it)."""
        self.echo({"type": "turn", "turn": self.id, "session": self.spec.get("session_id"), "mode": self.spec.get("mode"),
                   "connection": (self.spec.get("connection") or {}).get("id"), "model": self.spec.get("model"),
                   "live": live is not None})
        if self.spec.get("work_dir"):
            try:  # 1.17.0: the folder of the temporary files of the task, also TEMP/TMP of Claude Code
                os.makedirs(self.spec["work_dir"], exist_ok=True)
            except OSError as problem:
                self.echo({"type": "error", "turn": self.id, "message": f"тека задачі {self.spec['work_dir']}: {problem}"})
        self.keep_files()
        flusher = asyncio.create_task(self.flush_loop())
        error = None
        try:
            if live is None:
                async with self.sdk.ClaudeSDKClient(options=self.options()) as client:
                    await self.converse(client)
            else:
                await self.converse(await live.acquire(self))
        except Exception as exc:  # the turn fails, the runner goes on
            error = scrub(f"{type(exc).__name__}: {exc}")[:2000]
        finally:
            self.client = None
            if live is not None:
                await live.release(self, keep=self.settled and error is None)
            self.closing = True
            try:
                await flusher  # at most FLUSH_EVERY plus the flush under way
            except Exception as exc:  # noqa: BLE001 - what it did not send goes with the final flush below
                self.echo({"type": "error", "turn": self.id, "message": f"flush: {exc}"})
        if self.result is not None and error is None:
            body = finish_of(self.result, self.stop)
        else:
            body = {"status": "stopped" if self.stop and not error else "error", "error": error,
                    "sdk_session_id": self.sdk_session}
            if self.result is not None:
                body.update({key: value for key, value in finish_of(self.result, self.stop).items() if key in ("cost_usd", "usage", "num_turns", "api_error_status")})
        if error:
            self.emit("error", {"text": error})
        # 0.6.0: the end of a turn is not lost while Aftertime is updated - events and the finish wait for the API
        deadline = time.monotonic() + FINISH_PATIENCE
        while True:
            try:
                await self.flush()
            except OSError:
                pass
            if not self.buffer or time.monotonic() > deadline:
                break
            await asyncio.sleep(5)
        try:
            await asyncio.to_thread(self.call_patient, "POST", f"/runner/turns/{self.id}/finish", body, FINISH_PATIENCE)
        except OSError as exc:
            self.echo({"type": "error", "turn": self.id, "message": f"кінець повідомлення не передано: {exc}"})
        self.echo({"type": "turn-finished", "turn": self.id, "status": body.get("status")})
        return body


class LiveSession:
    """The live Claude Code client of one Aftertime session and the worker task that owns it.

    Turns of the session are queued to the worker and run one after another on the same client: the conversation,
    its context and its background agents stay in one process. The SDK requires that a client is connected, used and
    disconnected in one task - hence the worker. A turn with other settings (connection, effort, profile) gets a new
    client that resumes the conversation; mode and model change on the live one.
    """

    def __init__(self, pool: "LivePool", key: str) -> None:
        self.pool, self.key = pool, key
        self.queue: asyncio.Queue = asyncio.Queue()
        self.client: Any = None
        self.signature: str | None = None
        self.model: str | None = None
        self.sdk_session: str | None = None
        self.turn: Any = None
        self.closed = False
        self.used = time.monotonic()
        self.task = asyncio.create_task(self.work())

    # callbacks of the client: the request belongs to the turn that runs now
    async def can_use_tool(self, tool: str, tool_input: dict[str, Any], context: Any) -> Any:
        return await self.turn.can_use_tool(tool, tool_input, context)

    async def pre_tool_use(self, input_data: dict[str, Any], tool_use_id: str | None, context: Any) -> dict[str, Any]:
        return await self.turn.pre_tool_use(input_data, tool_use_id, context)

    def submit(self, turn: Any) -> "asyncio.Future[dict[str, Any]]":
        future = asyncio.get_running_loop().create_future()
        self.queue.put_nowait((turn, future))
        return future

    def finish(self) -> None:
        """Close when the queue is done (set at once: the pool gives no more turns to it)."""
        self.closed = True
        self.queue.put_nowait(None)

    async def work(self) -> None:
        try:
            while True:
                try:
                    item = await asyncio.wait_for(self.queue.get(), IDLE_CLOSE_S)
                except asyncio.TimeoutError:
                    self.closed = True
                    break
                if item is None:
                    break
                turn, future = item
                self.turn = turn
                try:
                    body = await turn.run(live=self)
                    if not future.done():
                        future.set_result(body)
                except BaseException as error:  # noqa: BLE001 - the caller sees it, the worker goes on
                    if not future.done():
                        future.set_exception(error)
                    if isinstance(error, asyncio.CancelledError):
                        raise
                finally:
                    self.turn = None
                    self.used = time.monotonic()
        finally:
            self.closed = True
            await self.close()
            while not self.queue.empty():  # cannot happen (closed is set before), kept as a guard
                item = self.queue.get_nowait()
                if item:
                    item[1].set_exception(RuntimeError("live session closed"))
            self.pool.forget(self)

    async def acquire(self, turn: Any) -> Any:
        """The client for this turn: the live one (mode and model set to the turn's) or a new one."""
        signature = turn.signature()
        if self.client is not None and signature != self.signature:
            turn.emit("notice", {"text": "Налаштування сесії змінились - новий процес Claude Code продовжує розмову"})
            await self.close()
        if self.client is None:
            resume = self.sdk_session  # after a closed client of this worker; else the session's from Aftertime
            try:  # 0.6.0: the session may continue on another Claude account (pool of connections)
                if carry_transcript(resume or turn.spec.get("resume"), turn.spec.get("env") or {}, turn.echo):
                    turn.emit("notice", {"text": "Розмову перенесено в теку іншого облікового запису Claude - продовжую її"})
            except OSError as error:
                turn.emit("notice", {"text": f"Розмову не перенесено в теку облікового запису: {error}"})
            client = turn.sdk.ClaudeSDKClient(options=turn.options(owner=self, resume=resume))
            await client.connect()
            self.client, self.signature, self.model = client, signature, turn.spec.get("model")
            return client
        model = turn.spec.get("model") or None
        if model != self.model:
            await self.client.set_model(model)
            self.model = model
        await self.client.set_permission_mode(turn.mode())
        turn.emit("notice", {"text": "Продовження в тому самому процесі Claude Code"})
        return self.client

    async def release(self, turn: Any, keep: bool) -> None:
        if turn.sdk_session:
            self.sdk_session = turn.sdk_session
        if not keep:
            await self.close()

    async def close(self) -> None:
        client, self.client = self.client, None
        if client is not None:
            try:
                await client.disconnect()
            except Exception as error:  # noqa: BLE001 - the process is gone either way
                self.pool.echo({"type": "error", "session": self.key, "message": f"disconnect: {scrub(str(error))}"})


class LivePool:
    """Live sessions of the runner by Aftertime session id."""

    def __init__(self, echo: Callable[[dict], None], limit: int | None = None) -> None:
        self.echo = echo
        self.limit = limit or LIVE_LIMIT
        self.sessions: dict[str, LiveSession] = {}

    async def run(self, turn: Any) -> dict[str, Any]:
        key = str(turn.spec.get("session_id") or turn.id)
        live = self.sessions.get(key)
        if live is None or live.closed:
            self.evict()
            live = LiveSession(self, key)
            self.sessions[key] = live
        return await live.submit(turn)

    def evict(self) -> None:
        """Make room for one more: the longest idle session is closed."""
        idle = [item for item in self.sessions.values() if item.turn is None and item.queue.empty() and not item.closed]
        while len([item for item in self.sessions.values() if not item.closed]) >= self.limit and idle:
            oldest = min(idle, key=lambda item: item.used)
            idle.remove(oldest)
            oldest.finish()

    def forget(self, live: LiveSession) -> None:
        if self.sessions.get(live.key) is live:
            del self.sessions[live.key]

    async def close(self) -> None:
        for live in list(self.sessions.values()):
            live.finish()
        await asyncio.gather(*(live.task for live in list(self.sessions.values())), return_exceptions=True)


def load_sdk() -> tuple[Any, str | None]:
    try:
        import claude_agent_sdk  # noqa: PLC0415 - optional: without it the runner only reports itself
    except Exception as error:
        return None, f"{type(error).__name__}: {error}"
    return claude_agent_sdk, None


class CommandTurn:
    """Another agent's CLI (``engine: command``): the prompt goes into its arguments, its output into the session.

    Aftertime cannot approve or deny its separate calls; the server gives such turns only for connections a person
    marked as trusted. A stop kills the process tree.
    """

    def __init__(self, api: Any, spec: dict[str, Any], echo: Callable[[dict], None]) -> None:
        self.api, self.spec, self.echo, self.id = api, spec, echo, spec["turn_id"]

    def call(self, path: str, body: dict[str, Any]) -> Any:
        if hasattr(self.api, "patient"):  # 0.6.0: waits out an update of Aftertime
            return self.api.patient("POST", f"/runner/turns/{self.id}{path}", body, FINISH_PATIENCE,
                                    lambda text: self.echo({"type": "info", "turn": self.id, "message": text}))
        return self.api.call("POST", f"/runner/turns/{self.id}{path}", body)

    async def run(self) -> dict[str, Any]:
        conn = self.spec.get("connection") or {}
        prompt = self.spec.get("prompt") or ""
        try:  # 0.8.0: the files of the task, as for Claude Code
            save_files(self.spec.get("files"), self.spec.get("work_dir"))
        except (OSError, ValueError) as problem:
            self.echo({"type": "error", "turn": self.id, "message": f"вкладення задачі: {problem}"})
        try:  # 0.7.0: another CLI gets no image blocks - only the paths of the copies in the task folder
            paths = save_images(self.spec.get("images"), self.spec.get("work_dir"))
        except (OSError, ValueError):
            paths = []
        if paths:
            prompt = (prompt + "\n\n" if prompt else "") + "Вкладені картинки: " + ", ".join(paths)
        values = {"prompt": prompt, "model": self.spec.get("model") or "", "cwd": self.spec.get("cwd") or ""}
        args = [part.replace("{prompt}", values["prompt"]).replace("{model}", values["model"]).replace("{cwd}", values["cwd"])
                for part in conn.get("command") or []]
        args = [part for part in args if part != ""]
        env = {**os.environ, **{str(k): str(v) for k, v in (self.spec.get("env") or {}).items()}}
        stopped = False
        try:
            process = await asyncio.create_subprocess_exec(*args, cwd=self.spec.get("cwd") or None, env=env,
                                                           stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        except OSError as error:
            body = {"status": "error", "error": scrub(f"Команду не запущено: {error}")}
            await asyncio.to_thread(self.call, "/finish", body)
            return body
        await asyncio.to_thread(self.call, "/events", {"events": [{"kind": "system", "at": now(), "data": {
            "subtype": "init", "model": values["model"] or conn.get("title"), "tools": 0, "claude_code_version": f"CLI {args[0]}"}}]})
        chunk: list[str] = []
        last = time.monotonic()
        assert process.stdout is not None
        while True:
            try:
                line = await asyncio.wait_for(process.stdout.readline(), timeout=FLUSH_EVERY)
            except asyncio.TimeoutError:
                line = None
            if line:
                chunk.append(line.decode("utf-8", errors="replace"))
            if chunk and (time.monotonic() - last >= FLUSH_EVERY or line == b""):
                answer = await asyncio.to_thread(self.call, "/events", {"events": [{"kind": "text", "at": now(), "data": {"text": scrub("".join(chunk))}}]})
                chunk, last = [], time.monotonic()
                if (answer or {}).get("stop") and process.returncode is None:
                    stopped = True
                    kill_tree(process.pid)
            elif line is None:
                answer = await asyncio.to_thread(self.call, "/events", {"events": []})
                if (answer or {}).get("stop") and process.returncode is None:
                    stopped = True
                    kill_tree(process.pid)
            if line == b"":
                break
        code = await process.wait()
        body = {"status": "stopped" if stopped else ("done" if code == 0 else "error"),
                "error": None if code == 0 or stopped else f"Команда завершилась з кодом {code}"}
        await asyncio.to_thread(self.call, "/finish", body)
        self.echo({"type": "turn-finished", "turn": self.id, "status": body["status"]})
        return body


def kill_tree(pid: int) -> None:
    import subprocess

    if sys.platform == "win32":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], capture_output=True)
    else:
        os.kill(pid, 9)


_STATE_CACHE: dict[str, Any] = {}
STATE_TTL = 300.0


def _run(args: list[str], env: dict[str, str] | None = None) -> str:
    import subprocess

    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=30, env=env, encoding="utf-8", errors="replace").stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def claude_state(sdk: Any) -> dict[str, Any]:
    """Who the runner runs as and whether that user signed in to Claude Code (the «runner user's login» connections).

    Asked with ``claude auth status --json`` (an API key in the environment is blanked: the login itself is checked),
    at most every 5 minutes; without a CLI - by the credentials file.
    """
    if _STATE_CACHE and time.monotonic() - _STATE_CACHE["at"] < STATE_TTL:
        return _STATE_CACHE["value"]
    config = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
    cli = shutil.which("claude")
    version = _run([cli, "--version"]).strip()[:80] or None if cli else None
    bundled = bundled_cli = None
    if sdk is not None:
        folder = Path(sdk.__file__).parent / "_bundled"
        if (folder / "claude.version").is_file():
            bundled = (folder / "claude.version").read_text(encoding="utf-8", errors="replace").strip()[:80]
        candidate = folder / ("claude.exe" if sys.platform == "win32" else "claude")
        bundled_cli = str(candidate) if candidate.is_file() else None
    probe = bundled_cli or cli
    own = account_status(probe, None, config)
    value = {"os_user": getpass.getuser(), "claude_config_dir": str(config), "claude_login": own["login"], "claude_auth": own.get("method"),
             "claude_email": own.get("email"), "claude_plan": own.get("plan"),
             "claude_logins": {folder: account_status(probe, folder) for folder in CONFIG_DIRS},
             "cli_path": cli, "cli_version": version, "bundled_cli": bundled}
    _STATE_CACHE.update({"at": time.monotonic(), "value": value})
    return value


CONFIG_DIRS: list[str] = []  # 0.6.0: account folders of the connections (from the answer to hello)


def account_status(probe: str | None, folder: str | None, default: Path | None = None) -> dict[str, Any]:
    """Who is signed in to Claude Code in an account folder (``CLAUDE_CONFIG_DIR``; None - the user's own):
    ``{login, method, email, plan}``. Only ``claude auth status`` - no token is read here."""
    path = Path(folder) if folder else (default or Path.home() / ".claude")
    out: dict[str, Any] = {"login": (path / ".credentials.json").is_file(), "method": None, "email": None, "plan": None}
    if folder and not path.is_dir():
        return {**out, "login": False, "missing": True}
    if probe:
        env = {**os.environ, "ANTHROPIC_API_KEY": "", "ANTHROPIC_AUTH_TOKEN": ""}
        if folder:
            env["CLAUDE_CONFIG_DIR"] = folder
        try:
            status = json.loads(_run([probe, "auth", "status", "--json"], env))
            out.update({"login": bool(status.get("loggedIn")), "method": status.get("authMethod"), "email": status.get("email"),
                        "plan": status.get("subscriptionType")})
        except ValueError:
            pass
    return out


def carry_transcript(session_id: str | None, env: dict[str, Any], echo: Callable[[dict], None] | None = None) -> bool:
    """0.6.0: a conversation continued on another Claude account - its journal (``projects/<folder>/<id>.jsonl`` and the
    folder of its subagents) is copied from the account folder where it is into the one of this turn, so ``resume``
    finds it. Returns True when something was copied."""
    if not session_id or not re.fullmatch(r"[0-9a-fA-F-]{8,64}", session_id):
        return False
    target = Path(str(env.get("CLAUDE_CONFIG_DIR") or os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude"))
    if list((target / "projects").glob(f"*/{session_id}.jsonl")):
        return False
    sources = [Path.home() / ".claude", *(Path(folder) for folder in CONFIG_DIRS)]
    for source in sources:
        if source.resolve() == target.resolve():
            continue
        for found in (source / "projects").glob(f"*/{session_id}.jsonl"):
            dest = target / "projects" / found.parent.name
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copy2(found, dest / found.name)
            folder = found.parent / session_id
            if folder.is_dir():
                shutil.copytree(folder, dest / session_id, dirs_exist_ok=True)
            if echo:
                echo({"type": "info", "message": f"розмову {session_id} перенесено в {target} для продовження"})
            return True
    return False


def hello_body(sdk: Any, sdk_error: str | None, active: list[str], slots: int, home: str = "", live: int = 0) -> dict[str, Any]:
    engines = {"command": "1"}
    if sdk is not None:
        engines["claude"] = getattr(sdk, "__version__", "?")
    return {"version": __version__, "host": socket.gethostname(), "python": platform.python_version(),
            "sdk_version": getattr(sdk, "__version__", None) if sdk else None, "sdk_error": sdk_error,
            "running": active, "slots": slots, "env_api_key": bool(os.environ.get("ANTHROPIC_API_KEY")),
            "engines": engines, "home": home, "live_sessions": live, **claude_state(sdk)}


def make_turn(api: Any, spec: dict[str, Any], sdk: Any, echo: Callable[[dict], None]) -> Any:
    if (spec.get("connection") or {}).get("engine") == "command":
        return CommandTurn(api, spec, echo)
    return Turn(api, spec, sdk, echo)


async def serve(api: Any, echo: Callable[[dict], None], sdk: Any = None, sdk_error: str | None = None,
                once: bool = False, home: str = "") -> None:
    tasks: dict[str, asyncio.Task] = {}
    pool = LivePool(echo)
    max_parallel = 2
    last_hello = 0.0
    echo({"type": "serving", "url": api.base, "sdk": getattr(sdk, "__version__", None), "sdk_error": sdk_error})
    while True:
        for turn_id in [key for key, task in tasks.items() if task.done()]:
            task = tasks.pop(turn_id)
            if task.exception():
                echo({"type": "error", "turn": turn_id, "message": scrub(repr(task.exception()))})
        if time.monotonic() - last_hello > HELLO_EVERY:
            try:
                answer = await asyncio.to_thread(api.call, "POST", "/runner/hello", hello_body(sdk, sdk_error, sorted(tasks), max_parallel, home, len(pool.sessions)))
                max_parallel = max(1, int((answer or {}).get("max_parallel") or max_parallel))
                dirs = [str(item) for item in (answer or {}).get("config_dirs") or [] if str(item).strip()]
                if dirs != CONFIG_DIRS:  # 0.6.0: a new account folder - check its login at the next hello
                    CONFIG_DIRS[:] = dirs
                    _STATE_CACHE.clear()
                last_hello = time.monotonic()
            except OSError as error:
                echo({"type": "error", "message": f"Aftertime недоступний: {error}"})
        spec = None
        if len(tasks) < max_parallel:  # the server gives only turns of engines this runner reported
            try:
                spec = await asyncio.to_thread(api.call, "POST", "/runner/claim")
            except OSError as error:
                echo({"type": "error", "message": f"claim: {error}"})
        if spec:
            turn = make_turn(api, spec, sdk, echo)
            tasks[spec["turn_id"]] = asyncio.create_task(pool.run(turn) if isinstance(turn, Turn) else turn.run())
            continue
        if once and not tasks:
            await pool.close()
            return
        await asyncio.sleep(IDLE_POLL)
