from e2e_bridge.service import AftertimeSink


class FakeAftertime:
    def __init__(self):
        self.calls = []
        self.stop = False

    def report(self, run_id, events):
        self.calls.append(list(events))
        return {"stop_requested": self.stop}


def test_poll_stop_asks_aftertime_without_waiting_for_a_full_batch():
    # env_ai_dev#34: a suite logs ~2 lines a test; the stop must be seen within seconds, not after 20 lines
    api = FakeAftertime()
    sink = AftertimeSink(api, "run")
    sink({"type": "log", "line": "CASE|start|a"})
    assert api.calls == [] and sink.poll_stop(every=60) is False
    api.stop = True
    assert sink.poll_stop(every=0) is True
    assert api.calls == [[{"type": "log", "line": "CASE|start|a"}]]  # the buffered line went with the question
    assert sink.poll_stop(every=0) is True and len(api.calls) == 1  # once known, not asked again
