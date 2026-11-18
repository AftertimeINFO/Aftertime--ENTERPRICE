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


def merge_timeline(current: list[dict[str, Any]], derived: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The run timeline with its phase entries replaced by the derived ones (status, prep and suite entries stay)."""
    kept = [entry for entry in current or [] if "phase" not in entry]
    return sorted(kept + derived, key=lambda entry: entry.get("t") or "")

