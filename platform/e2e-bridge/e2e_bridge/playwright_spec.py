"""Scenario of a Playwright test, read from its spec file (ski_hire/DEV/e2e#12).

A web test has no Vanessa .feature: its scenario is the ``test(...)`` block of the spec the stand runs. The bridge
reads it with the catalog, so the test card shows the steps (``S(...)`` / ``test.step(...)`` titles) and the code.
The spec stays the source: it is changed in the web application's repository, never in Aftertime.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

_TEST = re.compile(r"(?<![\w.])test\(\s*([\"'`])")
_STEP = re.compile(r"(?<![\w.])(?:S|test\.step)\(\s*([\"'`])")
MAX_CODE = 60_000


def _literal_end(text: str, start: int, quote: str) -> int:
    """Index just past the string literal opened at ``start`` (``${...}`` of a template may hold nested literals)."""
    i = start + 1
    while i < len(text):
        ch = text[i]
        if ch == "\\":
            i += 2
            continue
        if ch == quote:
            return i + 1
        if quote == "`" and text.startswith("${", i):
            i = _block_end(text, i + 1, "{", "}")
            continue
        i += 1
    return len(text)


def _block_end(text: str, start: int, open_ch: str, close_ch: str) -> int:
    """Index just past the bracket matching ``text[start]`` (strings and comments are skipped)."""
    depth, i = 0, start
    while i < len(text):
        ch = text[i]
        if ch in "\"'`":
            i = _literal_end(text, i, ch)
            continue
        if text.startswith("//", i):
            nl = text.find("\n", i)
            i = len(text) if nl < 0 else nl
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = len(text) if end < 0 else end + 2
            continue
        if ch == open_ch:
            depth += 1
        elif ch == close_ch:
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(text)


def _title_pattern(title: str) -> re.Pattern[str]:
    """A test title with ``${...}`` parts as a pattern: ``size-options-${f.n}: ...`` matches ``size-options-3: ...``."""
    parts = re.split(r"\$\{[^}]*\}", title)
    return re.compile(".+?".join(re.escape(part) for part in parts), re.S)


def _line_start(text: str, index: int) -> int:
    return text.rfind("\n", 0, index) + 1


def extract(text: str, case_id: str) -> dict[str, Any] | None:
    """The ``test(...)`` of a case: its title begins with ``<case_id>:``. None when the spec has no such test."""
    for match in _TEST.finditer(text):
        if "//" in text[_line_start(text, match.start()):match.start()]:
            continue  # a test in a comment line
        quote = match.group(1)
        lit_start = match.end() - 1
        title = text[lit_start + 1:_literal_end(text, lit_start, quote) - 1]
        head = title.split(":", 1)[0]
        if not (head == case_id or (quote == "`" and _title_pattern(head).fullmatch(case_id))):
            continue
        open_paren = match.end() - len(match.group(0)) + match.group(0).index("(")
        end = _block_end(text, open_paren, "(", ")")
        if text[end:end + 1] == ";":
            end += 1
        start = _line_start(text, match.start())
        # a test made in a loop: the loop is the scenario (its values decide which case runs)
        loop = None
        if "${" in title:
            for found in re.finditer(r"^for\s*\(.*$", text[:match.start()], re.M):
                loop = found
            if loop is not None:
                start = loop.start()
                end = _block_end(text, text.index("{", loop.end() - 1), "{", "}")
        code = text[start:end].rstrip()
        steps = []
        for step in _STEP.finditer(code):
            q = step.group(1)
            lit = step.end() - 1
            steps.append(code[lit + 1:_literal_end(code, lit, q) - 1])
        return {"title": title, "steps": steps, "code": code[:MAX_CODE], "line": text.count("\n", 0, start) + 1}
    return None


def scenario(specs_dir: Path | None, spec: str | None, case_id: str) -> dict[str, Any] | None:
    """``{"kind": "playwright", "file", "line", "title", "steps", "code"}`` of the case, or None."""
    if not specs_dir or not spec or "\\" in spec or any(part in ("", "..") for part in spec.split("/")):
        return None
    path = Path(specs_dir).joinpath(*spec.split("/"))
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return None
    found = extract(text, case_id)
    if not found:
        return None
    return {"kind": "playwright", "file": spec, **found}
