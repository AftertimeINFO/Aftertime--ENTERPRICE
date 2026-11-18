"""env_ai_dev#41: Aftertime asks the bridge (in the reply to a state push) to stop jobs no Aftertime run owns."""

from e2e_bridge.center import CenterError
from e2e_bridge.service import push_state


class FakeCenter:
    def __init__(self, fail: bool = False) -> None:
        self.stopped: list[str] = []
        self.fail = fail

    def state(self):
        return {"running": "job-1", "queue": []}

    def stop(self, job: str) -> bool:
        if self.fail:
            raise CenterError("center away")
        self.stopped.append(job)
        return True


class FakeAftertime:
    def __init__(self, reply) -> None:
        self.reply = reply
        self.pushed = []

    def push_state(self, state):
        self.pushed.append(state)
        return self.reply


def test_jobs_in_the_reply_are_stopped_in_the_center():
    center, events = FakeCenter(), []
    push_state(FakeAftertime({"ok": True, "stop": ["job-1"]}), center, events.append)
    assert center.stopped == ["job-1"]
    assert {"type": "center-stop", "job": "job-1", "ok": True} in events


def test_no_stop_in_the_reply_stops_nothing():
    center = FakeCenter()
    push_state(FakeAftertime({"ok": True}), center, lambda event: None)
    push_state(FakeAftertime(None), center, lambda event: None)
    assert center.stopped == []


def test_a_center_error_is_reported_not_raised():
    center, events = FakeCenter(fail=True), []
    push_state(FakeAftertime({"stop": ["job-1"]}), center, events.append)
    assert events and events[0]["type"] == "error" and "job-1" in events[0]["message"]
