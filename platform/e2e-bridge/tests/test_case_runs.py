from pathlib import Path

from e2e_bridge.runner import Binding, Screen, Settings
from e2e_bridge.service import CaseRuns, Screens, screens_of


class FakeAftertime:
    def __init__(self):
        self.cases = []
        self.events = {}

    def start_case(self, run_id, case, binding):
        child = f"child-{len(self.cases) + 1}"
        self.cases.append((run_id, case, binding, child))
        return {"id": child}

    def report(self, run_id, events):
        self.events.setdefault(run_id, []).extend(events)
        return {}


def binding(case, phases=("order", "issue"), screens=None):
    return Binding(id=case, title=case, phases=list(phases), cases=[case], run_folder_mask="*",
                   proof_pattern=r"-(?P<phase>[a-z]+)\.json$", extra={"screens": screens} if screens is not None else {})


def test_every_test_of_a_suite_run_gets_its_own_run_between_its_marks():
    aftertime = FakeAftertime()
    bindings = {"a": binding("a"), "b": binding("b"), "suite": Binding("suite", "s", [], ["a", "b"], "*", "x")}
    runs = CaseRuns(aftertime, "parent", bindings, Settings(center_url="", run_root=Path(".")))
    for line in ("== suite first:", "  >> CASE|start|a", "  >> PREP|ok|1|2|clean|10||Clean", "  >> CASE|end|a|passed",
                 "between the tests", "CASE|start|b", "b is running", "CASE|start|unknown", "CASE|end|unknown|passed"):
        runs.line(line)
    runs.close("failed")
    # the binding made for a test alone wins over a suite binding that lists it too
    assert [(parent, case, bound) for parent, case, bound, _ in aftertime.cases] == [("parent", "a", "a"), ("parent", "b", "b")]
    first, second = aftertime.events["child-1"], aftertime.events["child-2"]
    assert [event["line"] for event in first if event["type"] == "log"] == [
        "  >> CASE|start|a", "  >> PREP|ok|1|2|clean|10||Clean", "  >> CASE|end|a|passed"]
    assert [event["status"] for event in first if event["type"] == "finished"] == ["passed"]
    # b never said it ended: a new test begins (unknown has no binding) and b is closed as stopped
    assert [event["status"] for event in second if event["type"] == "finished"] == ["stopped"]
    assert "between the tests" not in [event.get("line") for event in first + second]


def test_marks_printed_again_while_a_test_runs_neither_stop_it_nor_open_ghost_runs():
    """env_ai_dev#26: run fa77141d — the stand re-printed its progress file while chain-a-solo-24h ran."""
    aftertime = FakeAftertime()
    bindings = {case: binding(case) for case in ("a", "b", "c")}
    runs = CaseRuns(aftertime, "parent", bindings, Settings(center_url="", run_root=Path(".")))
    for line in ("  >> CASE|start|a", "  >> CASE|end|a|failed", "  >> CASE|start|b", "  >> CASE|end|b|failed",
                 "  >> CASE|start|c", "  >> PREP|ok|1|1|x|1||X",
                 # the replay of the whole file
                 "  >> CASE|start|a", "  >> CASE|end|a|failed", "  >> CASE|start|b", "  >> CASE|end|b|failed",
                 "  >> CASE|start|c", "  >> PREP|ok|1|1|x|1||X",
                 "  >> CASE|end|c|passed"):
        runs.line(line)
    runs.close("failed")
    assert [case for _, case, _, _ in aftertime.cases] == ["a", "b", "c"]
    third = aftertime.events["child-3"]
    assert [event["status"] for event in third if event["type"] == "finished"] == ["passed"]


def test_each_suite_report_is_imported_once_when_its_suite_ends(tmp_path, monkeypatch):
    """env_ai_dev#27: the report of a suite comes in when the suite ends; the end of the run adds only the rest."""
    import datetime as dt

    from e2e_bridge import service

    uploaded = []

    class FakeUploader:
        def __init__(self, url):
            pass

        def upload(self, folder, e2e_run_id=None):
            uploaded.append((folder.name, e2e_run_id))
            return {"launch_id": f"L-{folder.name}"}

    monkeypatch.setattr(service, "Uploader", FakeUploader)
    since = dt.datetime.now() - dt.timedelta(seconds=5)
    settings = Settings(center_url="", run_root=Path("."), results_root=tmp_path)
    events, skip = [], set()

    def launch(name):
        folder = tmp_path / name
        folder.mkdir()
        (folder / "x-result.json").write_text("{}", encoding="utf-8")

    assert service.SUITE_END.search("23:09:36  suite booking-replace: PASSED (39,9 min)")
    assert not service.SUITE_END.search("  >> CASE|end|a|failed")
    launch("20261114-222924")
    service.import_report(settings, binding("a"), "run", since, events.append, every_launch=True, skip=skip)
    launch("20261114-230918")
    service.import_report(settings, binding("a"), "run", since, events.append, every_launch=True, skip=skip)
    service.import_report(settings, binding("a"), "run", since, events.append, every_launch=True, skip=skip, quiet=True)
    assert uploaded == [("20261114-222924", "run"), ("20261114-230918", "run")]
    assert not [event for event in events if event.get("type") == "log"]


def test_scenarios_from_aftertime_are_written_to_the_stand_before_a_run(tmp_path):
    """env_ai_dev#28: Aftertime is the source of the Vanessa features; only changed files are written."""
    from e2e_bridge import service

    features = tmp_path / "features"
    features.mkdir()
    (features / "43_a.feature").write_bytes("старий текст\n".encode("utf-8"))
    (features / "44_b.feature").write_bytes("# ДЖЕРЕЛО: Aftertime\nСценарий: b\n".encode("utf-8"))

    class Scenarios:
        def scenarios(self):
            return [{"test_id": "a", "version": 2, "feature": "43_a.feature"},
                    {"test_id": "b", "version": 1, "feature": "44_b.feature"},
                    {"test_id": "evil", "version": 1, "feature": "..\\x.feature"}]

        def feature(self, test_id):
            return {"a": "# ДЖЕРЕЛО: Aftertime\nСценарий: a\n", "b": "# ДЖЕРЕЛО: Aftertime\nСценарий: b\n"}[test_id]

    events = []
    settings = Settings(center_url="", run_root=tmp_path / "logs")
    assert service.write_scenarios(Scenarios(), settings, events.append) == 1
    assert (features / "43_a.feature").read_bytes() == "# ДЖЕРЕЛО: Aftertime\nСценарий: a\n".encode("utf-8")
    assert not (tmp_path / "x.feature").exists()
    assert "a v2" in events[-1]["line"] and "b v1" not in events[-1]["line"]


def test_a_test_records_only_the_windows_set_for_it():
    settings = Settings(center_url="", run_root=Path("."), screens=[
        Screen("screen", "VM", "vm"), Screen("client", "Client", "client"), Screen("equipment", "Equipment", "eq")])
    sink = type("Sink", (), {"aftertime": FakeAftertime()})()
    assert [screen.id for screen, _ in Screens(settings, sink, "r", screens_of(binding("a", screens=["client"]))).recorders] == ["client"]
    assert len(Screens(settings, sink, "r", screens_of(binding("a"))).recorders) == 3
    assert Screens(settings, sink, "r", []).recorders == []
    recorder = Screens(settings, sink, "r1", None, "case-x").recorders[0][1]
    assert recorder.env == {"BRIDGE_RECORDING_ID": "r1", "BRIDGE_CASE": "case-x"}


def test_bridge_settings_name_the_settings_folder_instead_of_a_fixed_path(tmp_path, monkeypatch):
    (tmp_path / "e2e").mkdir()
    (tmp_path / "e2e" / "screens.json").write_text('[{"id": "web", "title": "Web", "command": "w"}]', encoding="utf-8")
    (tmp_path / "e2e" / "bridge.env").write_text(
        "SCREENS_FILE=%AFTERTIME_CONFIG_DIR%\e2e\screens.json\nPACKS_DIR=${AFTERTIME_CONFIG_DIR}\nLIVE_COMMAND=run %AFTERTIME_CONFIG_DIR%\live.ps1\n",
        encoding="utf-8")
    monkeypatch.delenv("AFTERTIME_CONFIG_DIR", raising=False)
    settings = Settings.load(tmp_path)
    assert [screen.id for screen in settings.screens] == ["web"]
    assert settings.packs_dir == tmp_path.resolve() and settings.live_command == f"run {tmp_path.resolve()}\live.ps1"


def test_scenario_in_a_subfolder_of_the_features_is_written_but_never_outside(tmp_path):
    """ski_hire/DEV/e2e#11: server-check features sit in features/server-check; a path out of the features is skipped."""
    from e2e_bridge import service

    features = tmp_path / "features"
    features.mkdir()

    class Scenarios:
        def scenarios(self):
            return [{"test_id": "s", "version": 1, "feature": "server-check/s.feature"},
                    {"test_id": "up", "version": 1, "feature": "../up.feature"},
                    {"test_id": "abs", "version": 1, "feature": "/abs.feature"},
                    {"test_id": "drive", "version": 1, "feature": "C:/drive.feature"}]

        def feature(self, test_id):
            return f"# ДЖЕРЕЛО: Aftertime\nСценарий: {test_id}\n"

    events = []
    settings = Settings(center_url="", run_root=tmp_path / "logs")
    assert service.write_scenarios(Scenarios(), settings, events.append) == 1
    assert (features / "server-check" / "s.feature").read_bytes() == "# ДЖЕРЕЛО: Aftertime\nСценарий: s\n".encode("utf-8")
    assert not (tmp_path / "up.feature").exists()
    assert [path.name for path in tmp_path.rglob("*.feature")] == ["s.feature"]
