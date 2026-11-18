"""Vanessa scenarios kept in Aftertime: the test is the source of truth, the stand gets a generated .feature (env_ai_dev#28).

A scenario is the feature split into what a person reads and edits:

- ``header``   every line before ``Сценарий:`` (language, tags, ``Функционал``, ``Контекст``) except the source line;
- ``scenario`` the ``Сценарий: ...`` line itself;
- ``blocks``   the scenario body in order, each ``{"title", "phase", "steps": [lines]}``.

Blocks follow the stand's own markers: a ``# ---- <text> ----`` comment opens a block titled by its text, and a check
``... имеет значение "SKI_CHAIN_<PHASE>_VERIFIED"`` names the phase of the block it ends. The verification lines that
follow a phase check (system commands and their assertions) stay with that phase; the next action opens a new block.
Lines are kept byte for byte (indentation, comments, blank lines), so ``render(parse(text))`` gives the text back,
except the one source line that says the file is generated from Aftertime.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any

SOURCE_PREFIX = "# ДЖЕРЕЛО: Aftertime"
# Source lines a generator wrote before (the stand's own generator, or Aftertime itself): replaced on render.
SOURCE_LINE = re.compile(r"^#\s*(ЗГЕНЕРОВАНО|ДЖЕРЕЛО: Aftertime)\b")
SCENARIO_LINE = re.compile(r"^\s*(Сценарий|Scenario)\s*:")
MARKER = re.compile(r"^\s*#\s*-{3,}\s*(.*?)\s*-{3,}\s*$")
PHASE_CHECK = re.compile(r'имеет значение\s+"SKI_CHAIN_([A-Z0-9]+)_VERIFIED"')
CHECK_LINE = re.compile(r"(я выполняю команду системы|Тогда переменная .+ имеет значение|И Я запоминаю значение выражения 'СокрЛП)")

PHASE_TITLES = {
    "order": "Замовлення", "desks": "Столи", "issue": "Видача", "deposit": "Застава", "pay": "Оплата",
    "ride": "Катання", "return": "Повернення", "extra": "Доплата", "noextra": "Без доплати",
    "depositreturn": "Повернення застави", "closed": "Закриття замовлення",
}


class ScenarioError(ValueError):
    pass


def _new_block(title: str = "", phase: str | None = None) -> dict[str, Any]:
    return {"title": title, "phase": phase, "steps": []}


def parse(text: str) -> dict[str, Any]:
    """Split a .feature into header, scenario line and blocks; raises ScenarioError when it has no scenario."""
    lines = text.split("\n")
    trailing_newline = text.endswith("\n")
    if trailing_newline:
        lines = lines[:-1]
    start = next((index for index, line in enumerate(lines) if SCENARIO_LINE.match(line)), None)
    if start is None:
        raise ScenarioError("У тексті немає рядка «Сценарий:»")
    header = [line for line in lines[:start] if not SOURCE_LINE.match(line)]
    blocks: list[dict[str, Any]] = []
    current = _new_block()
    checked = False  # the current block already ended with its phase check: only verification lines may follow
    for line in lines[start + 1:]:
        marker = MARKER.match(line)
        if marker:
            if current["steps"]:
                blocks.append(current)
            current, checked = _new_block(marker.group(1)), False
            current["steps"].append(line)
            continue
        if checked and line.strip() and not CHECK_LINE.search(line):
            blocks.append(current)
            current, checked = _new_block(), False
        current["steps"].append(line)
        phase = PHASE_CHECK.search(line)
        if phase:
            if current["phase"] and current["phase"] != phase.group(1).lower():
                # two phase checks without a marker between them: the second one opens its own block here
                last = current["steps"].pop()
                blocks.append(current)
                current = _new_block(phase=phase.group(1).lower())
                current["steps"].append(last)
            current["phase"] = phase.group(1).lower()
            checked = True
    if current["steps"]:
        blocks.append(current)
    for block in blocks:
        if not block["title"]:
            block["title"] = PHASE_TITLES.get(block["phase"] or "", block["phase"] or "Кроки")
    return {"header": header, "scenario": lines[start], "blocks": blocks, "trailing_newline": trailing_newline}


def source_line(test_id: str, version: int) -> str:
    return (f"{SOURCE_PREFIX}, тест {test_id}, версія {version}. Сценарій редагується в Aftertime; "
            f"цей файл перезаписується перед прогоном - не редагувати тут.")


def render(scenario: dict[str, Any], test_id: str, version: int) -> str:
    """The .feature for the stand: the header with the source line after ``# encoding``, the scenario line, the blocks."""
    header = list(scenario.get("header") or [])
    at = next((index + 1 for index, line in enumerate(header) if line.lstrip().startswith("# encoding")), 0)
    header.insert(at, source_line(test_id, version))
    body = [line for block in scenario.get("blocks") or [] for line in block.get("steps") or []]
    text = "\n".join(header + [scenario["scenario"]] + body)
    return text + ("\n" if scenario.get("trailing_newline", True) else "")


def without_source(text: str) -> str:
    """The text with the generator's source line removed: what two versions of a feature are compared by."""
    return "\n".join(line for line in text.split("\n") if not SOURCE_LINE.match(line))


def digest(scenario: dict[str, Any]) -> str:
    """Hash of the content (not of the version number): an unchanged scenario is not saved again."""
    body = "\n".join(scenario.get("header") or []) + "\n" + scenario.get("scenario", "") + "\n" + "\n".join(
        line for block in scenario.get("blocks") or [] for line in block.get("steps") or [])
    return hashlib.sha256(body.encode("utf-8")).hexdigest()[:16]


def layout(blocks: list[dict[str, Any]] | None) -> list[tuple[str, str | None, int]]:
    """How the lines are split into blocks: (title, phase, number of lines) of each block."""
    return [(str(block.get("title") or ""), block.get("phase") or None, len(block.get("steps") or [])) for block in blocks or []]


def split_by_phases(scenario: dict[str, Any], phases: list[str], rules: dict[str, str]) -> tuple[list[dict[str, Any]], list[str]]:
    """The scenario lines split into one block per phase of the test's binding (ski_hire/DEV/env_ai_dev#34).

    ``rules`` are the binding's step rules ({phase: regex}): the line that matches the rule of a phase proves it, so the
    phase's block ends there; the lines after the last proof stay in the last block. Phases are taken in process order,
    a rule is looked for only after the previous proof. The lines (and so the .feature) do not change.
    Returns (blocks, phases that got no line of their own).
    """
    lines = [line for block in scenario.get("blocks") or [] for line in block.get("steps") or []]
    compiled = {phase: re.compile(rules[phase]) for phase in phases if rules.get(phase)}
    ordered = [phase for phase in phases if phase in compiled]

    def matches(phase: str, start: int, stop: int) -> list[int]:
        return [index for index in range(start, stop)
                if not lines[index].lstrip().startswith("#") and compiled[phase].search(lines[index])]

    # Phases in process order: a phase begins at its first proof after the previous phase and ends at its last proof
    # before the next phase's first one (several scans are one "serials"; an early stock check is not "verify").
    cuts: list[tuple[str, int]] = []
    position = 0
    for number, phase in enumerate(ordered):
        found = matches(phase, position, len(lines))
        if not found:
            continue
        first = found[0]
        following = None
        for later in ordered[number + 1:]:
            later_found = matches(later, first + 1, len(lines))
            if later_found:
                following = later_found[0]
                break
        last = matches(phase, first, following if following is not None else len(lines))[-1]
        cuts.append((phase, last))
        position = last + 1
    blocks: list[dict[str, Any]] = []
    start = 0
    for phase, last in cuts:
        blocks.append({"title": phase, "phase": phase, "steps": lines[start:last + 1]})
        start = last + 1
    if start < len(lines):
        if blocks:
            blocks[-1]["steps"].extend(lines[start:])
        else:
            blocks.append({"title": "Кроки", "phase": None, "steps": lines[start:]})
    covered = {phase for phase, _ in cuts}
    return blocks, [phase for phase in phases if phase not in covered]


def split_by_starts(scenario: dict[str, Any], phases: list[str],
                    starts: dict[str, Any]) -> tuple[list[dict[str, Any]], list[str]]:
    """The scenario lines split at the first line of every phase (env_ai_dev#34): a phase is what the screen shows.

    ``split_by_phases`` ends a phase at its proof, so the lines that finish an action on screen (closing a form, the
    keypad after a cell button) fell into the next phase and the BPMN lit a task the video was not showing yet.
    ``starts`` is the binding's ``steps.starts``: ``{phase: regex}`` or ``{phase: {"after": regex, "match": regex,
    "before": regex}}`` - the phase opens at the first ``match`` that follows the first ``after`` line and comes before
    the first ``before`` line (a phase a test does not have, e.g. desks of a one-person chain, then gets no block).
    A regex that begins with ``#`` (or ``^\\s*#``) looks at the comment lines too: the stand's ``# ---- <step> ----``
    markers. Phases are looked for in process order, each after the start of the previous one; the lines before the
    first start belong to the first phase found. The lines (and so the .feature) do not change.
    Returns (blocks, phases that got no line of their own).
    """
    lines = [line for block in scenario.get("blocks") or [] for line in block.get("steps") or []]

    def finder(regex: str):
        pattern = re.compile(regex)
        comments = regex.startswith("#") or regex.startswith("^\\s*#")

        def hit(index: int) -> bool:
            text = lines[index]
            if not text.strip() or (text.lstrip().startswith("#") and not comments):
                return False
            return bool(pattern.search(text))
        return hit

    def first(regex: str, begin: int) -> int | None:
        hit = finder(regex)
        return next((index for index in range(begin, len(lines)) if hit(index)), None)

    cuts: list[tuple[str, int]] = []
    position = 0
    for phase in phases:
        rule = starts.get(phase)
        if not rule:
            continue
        if isinstance(rule, dict):
            after, match, before = rule.get("after"), rule.get("match"), rule.get("before")
        else:
            after, match, before = None, rule, None
        begin = position
        if after:
            # the anchor may come before the previous phase's start (desks and issue both follow the order check)
            anchor = first(after, 0)
            if anchor is None:
                continue
            begin = max(position, anchor + 1)
        found = first(match, begin)
        if found is None:
            continue
        if before:
            limit = first(before, begin)
            if limit is not None and limit < found:
                continue
        # a comment right above the first line explains it: it opens the phase with it
        while found > position and lines[found - 1].lstrip().startswith("#"):
            found -= 1
        cuts.append((phase, found))
        position = found + 1
    blocks: list[dict[str, Any]] = []
    for number, (phase, begin) in enumerate(cuts):
        end = cuts[number + 1][1] if number + 1 < len(cuts) else len(lines)
        blocks.append({"title": phase, "phase": phase, "steps": lines[0 if number == 0 else begin:end]})
    if not blocks:
        blocks.append({"title": "Кроки", "phase": None, "steps": lines})
    covered = {phase for phase, _ in cuts}
    return blocks, [phase for phase in phases if phase not in covered]


def validate(scenario: dict[str, Any]) -> None:
    if not SCENARIO_LINE.match(str(scenario.get("scenario") or "")):
        raise ScenarioError("Рядок сценарію має починатися з «Сценарий:»")
    blocks = scenario.get("blocks")
    if not isinstance(blocks, list) or not blocks:
        raise ScenarioError("Сценарій без кроків")
    for block in blocks:
        steps = block.get("steps") if isinstance(block, dict) else None
        if not isinstance(steps, list) or not all(isinstance(line, str) and "\n" not in line for line in steps):
            raise ScenarioError("Кроки блоку - список рядків без переносів")
