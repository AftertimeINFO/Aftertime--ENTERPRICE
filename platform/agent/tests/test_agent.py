"""The Aftertime agent: server clock, Vanessa step file, spool (ski_hire/DEV/env_ai_dev#34)."""

import json
import time
from datetime import datetime, timedelta, timezone

UTC = timezone.utc
from pathlib import Path

from aftertime_agent import agent as module
from aftertime_agent.agent import Agent, ServerClock, Spool

SERVER = datetime(2026, 11, 16, 12, 0, tzinfo=UTC)


def test_server_clock_follows_the_server_not_the_local_date(monkeypatch):
    clock = ServerClock(lambda: {"now": SERVER.isoformat()})
    assert clock.sync()
    # the machine's date jumps a day ahead: the server time moves only by the elapsed monotonic time
    real = time.time
    monkeypatch.setattr(module.time, "time", lambda: real() + 86400)
    assert abs((clock.now() - SERVER).total_seconds()) < 2


class FakeApi:
    def __init__(self):
        self.sent = []
        self.run = None

    def call(self, method, path, body=None):
        if path == "/agent/time":
            return {"now": SERVER.isoformat()}
        if path.startswith("/agent/case-run"):
            if not self.run:
                import urllib.error
                raise urllib.error.HTTPError(path, 404, "no run", {}, None)
            return {"id": self.run}
        if path.endswith("/steps"):
            self.sent.extend(body["events"])
            return {"stored": len(body["events"])}
        raise AssertionError(path)


def test_steps_of_vanessa_wait_for_the_run_and_go_with_server_times(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(module.tempfile, "gettempdir", lambda: str(tmp_path))
    api = FakeApi()
    agent = Agent(api, tmp_path / "work")
    agent.clock.sync()
    reply = agent.case_start("ski-a")
    events_file = Path(reply["events_file"])
    # Vanessa finds the events file through the path file in the temp folder
    assert (tmp_path / module.PATH_FILE_NAME).read_text(encoding="utf-8") == str(events_file)
    now_ms = time.time() * 1000
    with events_file.open("a", encoding="utf-8-sig") as file:
        file.write(json.dumps({"event": "start", "ms": now_ms, "line": "12", "text": "И я нажимаю", "status": "Started"}) + "\n")
        file.write(json.dumps({"event": "end", "ms": now_ms, "line": "12", "text": "И я нажимаю", "status": "Success"}) + "\n")
        file.write('{"event": "start", "ms"')  # a line still being written
    agent.cases["ski-a"].poll()
    agent.flush("ski-a")
    assert api.sent == []  # no run on the server yet: the steps wait in the spool
    api.run = "run-1"
    agent.case_end("ski-a", "passed")
    assert [item["seq"] for item in api.sent] == [1, 2]
    assert api.sent[1]["status"] == "Success" and api.sent[1]["line"] == "12"
    assert abs((datetime.fromisoformat(api.sent[0]["at"]) - SERVER).total_seconds()) < 5
    assert not (tmp_path / module.PATH_FILE_NAME).exists()  # Vanessa stops writing after the case
    assert agent.spool.take("ski-a") == []


def test_spool_keeps_events_until_cleared(tmp_path: Path):
    spool = Spool(tmp_path)
    spool.add("c", [{"seq": 1}, {"seq": 2}])
    assert spool.cases() == ["c"] and [item["seq"] for item in spool.take("c")] == [1, 2]
    spool.clear("c")
    assert spool.cases() == []


def test_gate_asks_the_server_and_stays_open_without_it(tmp_path):
    # env_ai_dev#35: the runner waits on pause, ends on stop; no server (or an old one) never blocks a run
    class GateApi(FakeApi):
        def __init__(self, reply):
            super().__init__()
            self.reply = reply

        def call(self, method, path, body=None):
            if path.startswith("/agent/gate"):
                if isinstance(self.reply, Exception):
                    raise self.reply
                return self.reply
            return super().call(method, path, body)

    assert Agent(GateApi({"pause": True, "stop": False, "run": "r"}), tmp_path).gate("a") == {"pause": True, "stop": False, "run": "r"}
    assert Agent(GateApi({"stop": True}), tmp_path).gate("a")["stop"] is True
    closed = Agent(GateApi(OSError("down")), tmp_path).gate("a")
    assert closed["pause"] is False and closed["stop"] is False


# ---------------------------------------------------------------- files of the machine (Aftertime 1.7.0)

def test_files_only_under_allowed_roots_and_big_files_end(tmp_path):
    root = tmp_path / "logs"
    run = root / "issue-setup-1"
    run.mkdir(parents=True)
    (run / "setup.log").write_bytes("﻿помилка ПРРО".encode("utf-8"))
    (run / "big.log").write_bytes(b"a" * 1_200_000 + b"THE END")
    (tmp_path / "secret.txt").write_text("no")
    agent = Agent(FakeApi(), tmp_path / "work", file_roots=[root])

    listing = agent.answer_file({"kind": "list", "path": str(root)})
    assert [entry["name"] for entry in listing["entries"]] == ["issue-setup-1"]
    assert listing["entries"][0]["dir"] is True

    text = agent.answer_file({"kind": "read", "path": str(run / "setup.log")})
    assert text["content"] == "помилка ПРРО" and text["encoding"] == "utf-8-sig" and not text["truncated"]

    big = agent.answer_file({"kind": "read", "path": str(run / "big.log")})
    assert big["truncated"] and big["content"].endswith("THE END") and len(big["content"]) == 1_000_000

    import pytest
    for outside in (tmp_path / "secret.txt", run / ".." / ".." / "secret.txt"):
        with pytest.raises(PermissionError):
            agent.answer_file({"kind": "read", "path": str(outside)})
