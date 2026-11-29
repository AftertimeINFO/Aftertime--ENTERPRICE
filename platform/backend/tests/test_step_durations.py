"""Step durations (Aftertime 1.15.0, B24 26027): merge_steps gives every step its time, step_durations sums them up."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services import step_events

T0 = datetime(2026, 11, 29, 10, 0, tzinfo=timezone.utc)


def event(seq, kind, sec, line, block=0, step=0, status="passed", phase="issue"):
    return SimpleNamespace(seq=seq, event=kind, at=T0 + timedelta(seconds=sec), line=line, file="f.feature", text=f"line {line}",
                           block_index=block, step_index=step, phase=phase, context=False,
                           status="started" if kind == "start" else status, error=None)


def test_reported_and_implied_ends_give_durations():
    rows = [event(1, "start", 0, 10, 0, 0), event(2, "end", 1.5, 10, 0, 0),
            event(3, "start", 2, 11, 0, 1),                      # no end: done when the next step begins
            event(4, "start", 7.25, 12, 1, 0)]                   # still going on
    steps = step_events.merge_steps(rows, "running", None)
    assert [step["duration_ms"] for step in steps] == [1500, 5250, None]
    assert steps[1]["implied"] is True and steps[2]["status"] == "started"


def test_last_step_of_a_passed_run_ends_with_the_run():
    rows = [event(1, "start", 0, 10)]
    steps = step_events.merge_steps(rows, "passed", T0 + timedelta(seconds=3))
    assert steps[0]["duration_ms"] == 3000 and steps[0]["implied"] is True


def test_durations_over_runs_sum_loop_passes_and_keep_the_newest_as_last():
    newest = [{"block_index": 0, "step_index": 0, "duration_ms": 1000, "status": "passed"},
              {"block_index": 0, "step_index": 0, "duration_ms": 500, "status": "passed"},   # the same line again (loop)
              {"block_index": -1, "step_index": None, "duration_ms": 200, "status": "passed"},  # header line: skipped
              {"block_index": 1, "step_index": 2, "duration_ms": None, "status": "started"}]   # not finished: skipped
    older = [{"block_index": 0, "step_index": 0, "duration_ms": 3500, "status": "failed"}]
    lines = step_events.step_durations([newest, older])
    assert lines == [{"block_index": 0, "step_index": 0, "last_ms": 1500, "avg_ms": 2500, "max_ms": 3500, "min_ms": 1500,
                      "runs": 2, "passes_last": 2, "status_last": "passed", "text": None}]
