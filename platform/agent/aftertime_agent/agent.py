"""The Aftertime agent (ski_hire/DEV/env_ai_dev#34).

Runs in the interactive session of the machine under test, beside the runner:

- the runner tells it where a test case begins and ends (``POST http://127.0.0.1:<port>/case``);
- for the case it points the patched Vanessa Automation at a JSONL file of step events
  (``<TEMP>\\aftertime-va-events.path``), follows the file and sends every step to the server as it happens;
- every timestamp is on the server clock: the agent keeps ``server time = synced server time + monotonic elapsed``,
  so a shifted clock of the machine (tests that span days) never moves the steps on the timeline;
- what the server cannot take now waits in a spool folder and is sent later (nothing is lost while the server is away).

Settings (environment or ``agent.env`` beside the token): ``AFTERTIME_URL`` (http://<host>:8000/api/v1),
``AFTERTIME_TOKEN_FILE``, ``AFTERTIME_AGENT_PORT`` (8770), ``AFTERTIME_AGENT_DIR`` (work folder),
``AFTERTIME_AGENT_FILE_ROOTS`` (folders the UI may read through the agent, ``;``-separated; Aftertime 1.7.0).
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

UTC = timezone.utc
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable

PATH_FILE_NAME = "aftertime-va-events.path"
# ТекущаяУниверсальнаяДатаВМиллисекундах() of 1C: milliseconds since 0001-01-01 UTC; minus this = Unix milliseconds
ONE_C_EPOCH_SHIFT_MS = 62135596800000


def log(message: str) -> None:
    print(f"{datetime.now().strftime('%H:%M:%S')} {message}", flush=True)


class ServerClock:
    """Server time from a monotonic clock: synced with ``GET /agent/time``, immune to changes of the local clock."""

    def __init__(self, fetch: Callable[[], dict[str, Any]], resync_seconds: float = 60) -> None:
        self._fetch = fetch
        self._resync = resync_seconds
        self._base: datetime | None = None
        self._mono = 0.0
        self._synced = 0.0

    def sync(self) -> bool:
        before = time.monotonic()
        try:
            reply = self._fetch()
        except Exception as exc:  # the server is away: keep the last sync
            log(f"годинник: сервер недоступний ({exc})")
            return False
        after = time.monotonic()
        self._base = datetime.fromisoformat(reply["now"])
        self._mono = (before + after) / 2  # the server read its clock half way through the request
        self._synced = after
        return True

    def now(self) -> datetime:
        if self._base is None or time.monotonic() - self._synced > self._resync:
            self.sync()
        if self._base is None:
            return datetime.now(UTC)  # never synced: the local clock is the best there is
        return self._base + timedelta(seconds=time.monotonic() - self._mono)


class Api:
    def __init__(self, base_url: str, token: str, timeout: float = 15) -> None:
        self.base = base_url.rstrip("/")
        self.token = token
        self.timeout = timeout

    def call(self, method: str, path: str, body: Any = None) -> Any:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method=method)
        request.add_header("Authorization", f"Bearer {self.token}")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            raw = response.read()
        return json.loads(raw) if raw else None


class Spool:
    """Events not yet accepted by the server, kept on disk per case: a restart of the agent does not lose them."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.folder.mkdir(parents=True, exist_ok=True)

    def path(self, case: str) -> Path:
        return self.folder / f"{case}.pending.jsonl"

    def add(self, case: str, events: list[dict[str, Any]]) -> None:
        with self.path(case).open("a", encoding="utf-8") as file:
            for event in events:
                file.write(json.dumps(event, ensure_ascii=False) + "\n")

    def take(self, case: str) -> list[dict[str, Any]]:
        path = self.path(case)
        if not path.exists():
            return []
        events = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
        return events

    def clear(self, case: str) -> None:
        self.path(case).unlink(missing_ok=True)

    def cases(self) -> list[str]:
        return [path.name.removesuffix(".pending.jsonl") for path in self.folder.glob("*.pending.jsonl")]


class CaseSession:
    """One test case: follows the Vanessa JSONL of its steps and sends them to the run of the case on the server."""

    def __init__(self, agent: "Agent", case: str) -> None:
        self.agent = agent
        self.case = case
        self.events_file = agent.work / "va-steps" / f"{case}-{int(time.time())}.jsonl"
        self.events_file.parent.mkdir(parents=True, exist_ok=True)
        self.events_file.write_text("", encoding="utf-8")
        self.offset = 0
        self.seq = 0
        self.run_id: str | None = None
        self.ended = False
        self.lock = threading.Lock()

    def start(self) -> None:
        # Vanessa reads this file at every step: from now on it writes the steps of this case to events_file
        self.agent.path_file.write_text(str(self.events_file), encoding="utf-8")

    def stop(self) -> None:
        if self.agent.path_file.exists() and self.agent.path_file.read_text(encoding="utf-8").strip() == str(self.events_file):
            self.agent.path_file.unlink(missing_ok=True)

    def poll(self) -> None:
        """New lines of the JSONL become events stamped on the server clock and go to the spool."""
        try:
            with self.events_file.open("rb") as file:
                file.seek(self.offset)
                chunk = file.read()
        except OSError:
            return
        if not chunk:
            return
        complete = chunk.rfind(b"\n") + 1
        if complete == 0:
            return  # a line still being written
        self.offset += complete
        now = self.agent.clock.now()
        wall_now = time.time() * 1000
        events = []
        for raw in chunk[:complete].decode("utf-8-sig", errors="replace").splitlines():
            raw = raw.strip().lstrip("﻿")
            if not raw:
                continue
            try:
                item = json.loads(raw)
            except ValueError:
                continue
            # the step happened a moment before we read it: that moment is measured on the machine's own clock,
            # which is good for a few seconds even when its date is shifted
            try:
                ms = float(item.get("ms") or wall_now)
                if ms > ONE_C_EPOCH_SHIFT_MS:
                    ms -= ONE_C_EPOCH_SHIFT_MS  # 1C counts milliseconds from 0001-01-01, not from 1970
                ago = max(0.0, min(5000.0, wall_now - ms))
            except (TypeError, ValueError):
                ago = 0.0
            self.seq += 1
            events.append({"seq": self.seq, "event": item.get("event"), "at": (now - timedelta(milliseconds=ago)).isoformat(),
                           "line": item.get("line"), "file": item.get("file"), "text": item.get("text"),
                           "status": item.get("status"), "error": item.get("error"), "context": bool(item.get("context"))})
        if events:
            self.agent.spool.add(self.case, events)


class Agent:
    def __init__(self, api: Api, work: Path, port: int = 8770, file_roots: list[Path] | None = None) -> None:
        self.api = api
        # Aftertime 1.7.0: folders whose files the UI may read through the agent (read-only)
        self.file_roots = [root.resolve() for root in (file_roots or [])]
        self.work = work
        self.port = port
        self.clock = ServerClock(lambda: api.call("GET", "/agent/time"))
        self.spool = Spool(work / "spool")
        self.path_file = Path(tempfile.gettempdir()) / PATH_FILE_NAME
        self.cases: dict[str, CaseSession] = {}
        self.run_ids: dict[str, str] = {}
        self.lock = threading.Lock()
        self.stopped = threading.Event()

    # ----------------------------------------------------------- commands of the runner
    def case_start(self, case: str) -> dict[str, Any]:
        with self.lock:
            session = CaseSession(self, case)
            self.cases[case] = session
            self.run_ids.pop(case, None)
            session.start()
        log(f"кейс {case}: початок, кроки -> {session.events_file}")
        return {"case": case, "events_file": str(session.events_file)}

    def case_end(self, case: str, status: str = "") -> dict[str, Any]:
        with self.lock:
            session = self.cases.get(case)
        if session:
            session.poll()
            session.stop()
            session.ended = True
        self.flush(case)
        log(f"кейс {case}: кінець {status}")
        return {"case": case, "pending": len(self.spool.take(case))}

    # ----------------------------------------------------------- delivery
    def run_of(self, case: str) -> str | None:
        if case in self.run_ids:
            return self.run_ids[case]
        try:
            reply = self.api.call("GET", "/agent/case-run?case=" + urllib.parse.quote(case))
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                log(f"кейс {case}: прогін не знайдено ({exc.code})")
            return None
        except Exception as exc:
            log(f"кейс {case}: сервер недоступний ({exc})")
            return None
        self.run_ids[case] = reply["id"]
        return reply["id"]

    def flush(self, case: str) -> None:
        events = self.spool.take(case)
        if not events:
            return
        run_id = self.run_of(case)
        if not run_id:
            return  # the server has not opened the run of the case yet: the events wait
        try:
            for start in range(0, len(events), 400):
                self.api.call("POST", f"/agent/runs/{run_id}/steps", {"events": events[start:start + 400]})
        except Exception as exc:
            log(f"кейс {case}: події не прийнято ({exc}), чекають у {self.spool.path(case)}")
            return
        self.spool.clear(case)

    # ----------------------------------------------------------- pause and stop (env_ai_dev#35)
    def gate(self, case: str = "") -> dict[str, Any]:
        """Whether the run on the stand is paused or stopped: the runner asks before every case.

        No server (or an old one) means no gate: the run goes on as before.
        """
        try:
            reply = self.api.call("GET", "/agent/gate" + ("?case=" + urllib.parse.quote(case) if case else "")) or {}
        except Exception as exc:  # noqa: BLE001
            return {"pause": False, "stop": False, "error": str(exc)[:200]}
        return {"pause": bool(reply.get("pause")), "stop": bool(reply.get("stop")), "run": reply.get("run")}

    def end_suite(self) -> list[str]:
        """The run was stopped in Aftertime: end the runner and the test clients of this machine.

        The bridge ends the job on the host only; the suite on the VM kept running cases (17.11, twice).
        """
        # the whole tree of a runner (fixture preparation, COM scripts are its children), then what is left of the clients
        # only PowerShell runners and 1C clients, never this query itself (its own command line holds the pattern too:
        # a first version matched the shells that ran it)
        script = ("Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and "
                  "$_.Name -match '^(pwsh|powershell|1cv8c?)\\.exe$' -and $_.CommandLine -notmatch 'Get-CimInstance' -and "
                  "$_.CommandLine -match 'run-ski-[a-z-]*suite\\.ps1|run-multiepisode-check\\.ps1|session-screen\\.ps1|/TESTCLIENT' } | "
                  "ForEach-Object { $null = taskkill /PID $_.ProcessId /T /F 2>&1; "
                  "'{0} {1}' -f $_.ProcessId, $_.Name }")
        try:
            out = subprocess.run(["powershell", "-NoProfile", "-Command", script],
                                 capture_output=True, text=True, timeout=60).stdout
        except (OSError, subprocess.SubprocessError) as exc:
            log(f"зупинка набору не вдалась: {exc}")
            return []
        ended = [line.strip() for line in out.splitlines() if line.strip()]
        log("прогін зупинено в Aftertime: завершено " + (", ".join(ended) or "нічого"))
        return ended

    def watch_stop(self, every: float = 15.0) -> None:
        """Ask every ``every`` seconds whether the run on the stand was stopped; if so, end the suite here.

        Not only during a case: on 17.11 a stop came while the suite still prepared its fixtures on the VM (no case
        yet) and the preparation went on. One stopped run is ended once (the flag stays until the bridge closes it).
        """
        handled: str | None = None
        while not self.stopped.wait(every):
            gate = self.gate()
            if not gate.get("stop") or not gate.get("run"):
                handled = None  # a resumed run (same id) may be paused or stopped again
                continue
            if gate.get("run") == handled:
                continue
            handled = gate.get("run")
            self.end_suite()
            with self.lock:
                for session in self.cases.values():
                    session.ended = True

    # ----------------------------------------------------------- files of this machine for the UI (Aftertime 1.7.0)
    def _allowed(self, raw: str) -> Path:
        path = Path(raw).resolve()
        for root in self.file_roots:
            if path == root or root in path.parents:
                return path
        raise PermissionError("шлях поза дозволеними теками агента: " + "; ".join(str(r) for r in self.file_roots))

    @staticmethod
    def _decode(data: bytes) -> tuple[str, str]:
        if data.startswith(b"\xff\xfe") or data.startswith(b"\xfe\xff"):
            return data.decode("utf-16", errors="replace"), "utf-16"
        if data.startswith(b"\xef\xbb\xbf"):
            return data[3:].decode("utf-8", errors="replace"), "utf-8-sig"
        try:
            return data.decode("utf-8"), "utf-8"
        except UnicodeDecodeError:
            return data.decode("cp1251", errors="replace"), "cp1251"

    def answer_file(self, request: dict[str, Any]) -> dict[str, Any]:
        limit = 1_000_000
        path = self._allowed(str(request.get("path") or ""))
        if not path.exists():
            raise FileNotFoundError(f"немає {path}")
        if path.is_dir():
            entries = []
            for item in path.iterdir():
                try:
                    stat = item.stat()
                except OSError:
                    continue
                entries.append({"name": item.name, "dir": item.is_dir(), "size": 0 if item.is_dir() else stat.st_size,
                                "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
                                "_m": stat.st_mtime})
            entries.sort(key=lambda entry: entry["_m"], reverse=True)
            for entry in entries:
                entry.pop("_m")
            return {"entries": entries[:500]}
        size = path.stat().st_size
        with path.open("rb") as handle:
            if size > limit:  # the end of a log says more than its start
                handle.seek(size - limit)
            data = handle.read(limit)
        content, encoding = self._decode(data)
        return {"content": content, "size": size, "truncated": size > limit, "encoding": encoding}

    def watch_files(self, every: float = 3.0) -> None:
        """Take the file requests of the UI (``GET /agent/vm-files``) and answer them; an old server has none."""
        quiet = False
        while not self.stopped.wait(every):
            try:
                requests = self.api.call("GET", "/agent/vm-files") or []
                quiet = False
            except urllib.error.HTTPError as exc:
                if exc.code == 404 and not quiet:  # server older than 1.7.0
                    log("файли: сервер не підтримує запити файлів (404)")
                quiet = True
                continue
            except Exception:  # noqa: BLE001 - the server is away: ask again later
                continue
            for request in requests:
                try:
                    answer = self.answer_file(request)
                except Exception as exc:  # noqa: BLE001
                    answer = {"error": f"{type(exc).__name__}: {exc}"}
                try:
                    self.api.call("POST", f"/agent/vm-files/{request['id']}", answer)
                    log(f"файли: {request.get('kind')} {request.get('path')} -> {'помилка' if answer.get('error') else 'надіслано'}")
                except Exception as exc:  # noqa: BLE001
                    log(f"файли: відповідь не прийнято ({exc})")

    def loop(self) -> None:
        self.clock.sync()
        threading.Thread(target=self.watch_stop, daemon=True).start()
        threading.Thread(target=self.watch_files, daemon=True).start()
        while not self.stopped.is_set():
            with self.lock:
                sessions = list(self.cases.values())
            for session in sessions:
                if not session.ended:
                    session.poll()
            for case in self.spool.cases():
                self.flush(case)
            self.stopped.wait(0.3)

    # ----------------------------------------------------------- local HTTP for the runner
    def serve(self) -> ThreadingHTTPServer:
        agent = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: Any) -> None:  # quiet
                return

            def _reply(self, code: int, body: Any) -> None:
                data = json.dumps(body, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self) -> None:
                if self.path.startswith("/health"):
                    self._reply(200, {"ok": True, "cases": list(agent.cases), "server_time": agent.clock.now().isoformat()})
                elif self.path.startswith("/gate"):
                    query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                    self._reply(200, agent.gate((query.get("case") or [""])[0]))
                else:
                    self._reply(404, {"error": "unknown"})

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length") or 0)
                try:
                    body = json.loads(self.rfile.read(length) or b"{}")
                except ValueError:
                    self._reply(400, {"error": "json"})
                    return
                case = str(body.get("case") or "")
                if self.path.startswith("/case") and case:
                    if body.get("state") == "start":
                        self._reply(200, agent.case_start(case))
                    elif body.get("state") == "end":
                        self._reply(200, agent.case_end(case, str(body.get("status") or "")))
                    else:
                        self._reply(400, {"error": "state: start|end"})
                else:
                    self._reply(404, {"error": "unknown"})

        server = ThreadingHTTPServer(("127.0.0.1", self.port), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        return server


def load_settings(folder: Path) -> dict[str, str]:
    values = dict(os.environ)
    env_file = folder / "agent.env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values.setdefault(key.strip(), value.strip())
    return values


def default_gateway() -> str:
    """The default gateway of the machine: on a Hyper-V VM it is the host, whose address may change after a restart."""
    import subprocess
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command",
                              "(Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1).NextHop"],
                             capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return "127.0.0.1"
    return out or "127.0.0.1"


def main() -> int:
    folder = Path(os.environ.get("AFTERTIME_AGENT_DIR") or Path(__file__).resolve().parent.parent)
    settings = load_settings(folder)
    url = settings.get("AFTERTIME_URL") or "http://127.0.0.1:8000/api/v1"
    if "{gateway}" in url:  # the Aftertime host is the default gateway of the VM
        url = url.replace("{gateway}", default_gateway())
    token_file = Path(settings.get("AFTERTIME_TOKEN_FILE") or folder / "aftertime-agent.token")
    if not token_file.exists():
        log(f"немає файла токена {token_file}: створіть агента в Aftertime (Тести -> Агенти) і запишіть токен у цей файл")
        return 2
    token = token_file.read_text(encoding="utf-8-sig").strip()
    work = Path(settings.get("AFTERTIME_AGENT_WORK") or folder / "work")
    roots = [Path(part.strip()) for part in (settings.get("AFTERTIME_AGENT_FILE_ROOTS")
             or r"C:\DEV2\E2E\vanessa\logs;C:\DEV2\Stage;C:\DEV2\Aftertime-agent").split(";") if part.strip()]
    agent = Agent(Api(url, token), work, int(settings.get("AFTERTIME_AGENT_PORT") or 8770), roots)
    agent.serve()
    log(f"агент Aftertime: сервер {url}, локальний порт {agent.port}, тека {work}")
    try:
        agent.loop()
    except KeyboardInterrupt:
        agent.stopped.set()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
