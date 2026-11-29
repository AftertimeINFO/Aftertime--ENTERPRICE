"""Step events of a test run: the unit of truth for its scenario, its BPMN phases and its video (ski_hire/DEV/env_ai_dev#34).

The machine under test reports every executed step (patched Vanessa Automation, Playwright ``S(...)``) through the
Aftertime agent; each event carries the line of the .feature the stand ran and a time on the server clock. The .feature
is generated from the test's scenario (``test_scenarios.render``), so a line points to exactly one scenario line:

    rendered line ``n`` (1-based) = header lines (with the source line) ``1..H``, the scenario line ``H+1``,
    then the lines of the blocks in order.

A block belongs to a phase (``block.phase``), a phase to a BPMN element (the binding). The phase states and the phase
timeline of the run are derived from the events alone, so the steps marked in the scenario, the task lit in BPMN and
the moment of the video cannot disagree. Runs without events keep the old inference (``inferred: true``).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

FAILED = {"failed", "broken", "pending", "undefined", "error"}
PASSED = {"success", "passed"}


def line_map(scenario: dict[str, Any] | None) -> tuple[int, list[tuple[int, int]]]:
    """``(first_body_line, [(block_index, step_index), ...])``: the body line ``first_body_line + i`` is entry ``i``.

    Header lines (``Контекст`` steps) have no block: events on them get ``block_index`` -1.
    """
    if not scenario:
        return 0, []
    header = list(scenario.get("header") or [])
    rendered_header = len(header) + 1  # the source line the render inserts
    first_body = rendered_header + 2   # 1-based: header lines, then the scenario line
    entries = [(block_index, step_index)
               for block_index, block in enumerate(scenario.get("blocks") or [])
               for step_index, _ in enumerate(block.get("steps") or [])]
    return first_body, entries


def locate(scenario: dict[str, Any] | None, line: int | None) -> tuple[int | None, int | None, str | None]:
    """Block, step and phase of a rendered .feature line; ``(-1, None, None)`` for a header (context) line."""
    if not scenario or not line or line < 1:
        return None, None, None
    first_body, entries = line_map(scenario)
    if line < first_body:
        return -1, None, None
    index = line - first_body
    if index >= len(entries):
        return None, None, None
    block_index, step_index = entries[index]
    return block_index, step_index, (scenario["blocks"][block_index].get("phase") or None)


def normalize_status(event: str, status: str | None) -> str:
    if event == "start":
        return "started"
    value = (status or "").strip().lower()
    if value in PASSED:
        return "passed"
    if value in FAILED:
        return "failed" if value != "broken" else "broken"
    if value in ("skipped", "skip"):
        return "skipped"
    return value or "passed"


def derive(phases: list[dict[str, Any]], events: list[dict[str, Any]], outcome: str | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Phase states and phase timeline entries from step events.

    ``phases``: the run's states in process order (``phase``, ``element``, ...).
    ``events``: ``{"at": datetime, "phase": str|None, "status": started|passed|failed|broken|skipped}`` in time order.
    ``outcome``: the run's final status when it ended (``passed``/``failed``/...), else None.

    A phase is active from its first step; it is done when a later phase starts or the run ends; it failed when one of
    its steps failed. Phases with no step of their own follow the run outcome and stay marked ``inferred``.
    """
    order = [item["phase"] for item in phases]
    first: dict[str, datetime] = {}
    last: dict[str, datetime] = {}
    failed: dict[str, datetime] = {}
    for event in events:
        phase = event.get("phase")
        if phase not in order:
            continue
        at = event["at"]
        first.setdefault(phase, at)
        last[phase] = at
        if event.get("status") in ("failed", "broken") and phase not in failed:
            failed[phase] = at
    started = [phase for phase in order if phase in first]
    reached = max((order.index(phase) for phase in started), default=-1)
    states, timeline = [], []
    for index, item in enumerate(phases):
        phase = item["phase"]
        state, inferred = "pending", True
        if phase in failed:
            state, inferred = "failed", False
        elif phase in first:
            inferred = False
            if any(other in first for other in order[index + 1:]):
                state = "passed"          # a later phase began: this one is done
            elif outcome is None:
                state = "active"          # the run goes on in this phase
            elif outcome == "passed":
                state = "passed"
            elif outcome == "stopped":
                state = "stopped"
            else:
                state = "failed"          # the run failed while this phase was the last one going
        elif outcome == "passed":
            state = "passed"
        elif outcome is not None:
            state = "not-reached" if index > reached else "passed"
        states.append({**item, "state": state, "inferred": inferred,
                       **({"evidence": "steps"} if not inferred else {})})
        if phase in first:
            timeline.append({"t": first[phase].isoformat(), "phase": phase, "state": "active"})
            if state in ("passed", "failed"):
                later = [first[other] for other in order[index + 1:] if other in first]
                end = failed.get(phase) or (min(later) if later else last[phase])
                timeline.append({"t": end.isoformat(), "phase": phase, "state": state})
    return states, timeline


def merge_steps(rows: list[Any], run_status: str | None = None, run_finished_at: datetime | None = None) -> list[dict[str, Any]]:
    """The steps of a run from its events (``rows`` in time order): start and end of a line merged, with the time.

    Every step gets ``duration_ms`` (Aftertime 1.15.0, B24 26027): from its start to its end, or - when Vanessa reported no
    end - to the start of the next step (``implied``); a step still going on has ``duration_ms`` None.
    """
    steps: list[dict[str, Any]] = []
    open_by_line: dict[Any, dict[str, Any]] = {}

    def new(row: Any) -> dict[str, Any]:
        return {"line": row.line, "file": row.file, "text": row.text, "block_index": row.block_index,
                "step_index": row.step_index, "phase": row.phase, "context": row.context,
                "started_at": row.at, "finished_at": None, "status": "started", "error": None}

    for row in rows:
        key = (row.line, row.file)
        if row.event == "start":
            entry = new(row)
            steps.append(entry)
            open_by_line[key] = entry
            continue
        entry = open_by_line.pop(key, None)
        if entry is None:
            entry = new(row)
            steps.append(entry)
        entry.update({"finished_at": row.at, "status": row.status, "error": row.error})
    # A step Vanessa finished by another path (no end event) is done when the next one began: Vanessa runs steps in
    # order and reports every failure; it is marked "implied" so the card can tell it from a reported end.
    for index, entry in enumerate(steps[:-1]):
        if entry["status"] == "started":
            entry.update({"status": "passed", "finished_at": steps[index + 1]["started_at"], "implied": True})
    if steps and steps[-1]["status"] == "started" and run_status == "passed" and run_finished_at:
        steps[-1].update({"status": "passed", "finished_at": run_finished_at, "implied": True})
    for entry in steps:
        end = entry["finished_at"]
        entry["duration_ms"] = max(0, int((end - entry["started_at"]).total_seconds() * 1000)) if end else None
    return steps


def step_durations(runs: list[list[dict[str, Any]]]) -> list[dict[str, Any]]:
    """Time of every scenario line over several runs of one scenario version (``runs``: ``merge_steps`` of each, newest
    first). A line run more than once in a run (a loop) counts as the sum of its passes.

    ``[{block_index, step_index, last_ms, avg_ms, max_ms, min_ms, runs, passes_last, status_last}]`` in scenario order.
    """
    per_run: list[dict[tuple[int, int], dict[str, Any]]] = []
    for steps in runs:
        lines: dict[tuple[int, int], dict[str, Any]] = {}
        for step in steps:
            block, index = step.get("block_index"), step.get("step_index")
            if block is None or block < 0 or index is None or step.get("duration_ms") is None:
                continue
            item = lines.setdefault((block, index), {"ms": 0, "passes": 0, "status": None, "text": step.get("text")})
            item["ms"] += step["duration_ms"]
            item["passes"] += 1
            item["status"] = step.get("status")
        per_run.append(lines)
    keys = sorted({key for lines in per_run for key in lines})
    result = []
    for key in keys:
        values = [lines[key]["ms"] for lines in per_run if key in lines]
        last = next((lines[key] for lines in per_run if key in lines), None)
        result.append({"block_index": key[0], "step_index": key[1], "last_ms": last["ms"] if last else None,
                       "avg_ms": int(sum(values) / len(values)), "max_ms": max(values), "min_ms": min(values),
                       "runs": len(values), "passes_last": last["passes"] if last else 0,
                       "status_last": last["status"] if last else None,
                       # the step as the stand ran it: lets a newer scenario version find its line by text
                       "text": last["text"] if last else None})
    return result


def merge_timeline(current: list[dict[str, Any]], derived: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The run timeline with its phase entries replaced by the derived ones (status, prep and suite entries stay)."""
    kept = [entry for entry in current or [] if "phase" not in entry]
    return sorted(kept + derived, key=lambda entry: entry.get("t") or "")

