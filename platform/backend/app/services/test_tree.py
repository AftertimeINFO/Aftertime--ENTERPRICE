"""Tree of test groups (ski_hire/DEV/env_ai_dev#36).

A group holds groups and tests; the depth is not limited. A group or test without a parent lies in the root.
Inside a parent, groups come first, then tests; each keeps its own ``position``. The tree is a view of Aftertime:
the suites of the stand do not change.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LabTest, LabTestGroup

KINDS = ("group", "test")


class TreeError(ValueError):
    """A move or edit the tree cannot take (unknown node, a group into itself)."""


def groups_payload(db: Session) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabTestGroup).order_by(LabTestGroup.position, LabTestGroup.title))
    return [{"id": row.id, "parent_id": row.parent_id, "title": row.title, "description": row.description,
             "position": row.position} for row in rows]


def _parents(db: Session) -> dict[str, str | None]:
    return {row.id: row.parent_id for row in db.scalars(select(LabTestGroup))}


def ancestors(parents: dict[str, str | None], group_id: str | None) -> list[str]:
    """The group itself and every group above it (a broken loop in stored data stops the walk)."""
    seen: list[str] = []
    while group_id and group_id not in seen:
        seen.append(group_id)
        group_id = parents.get(group_id)
    return seen


def _check_parent(db: Session, parent_id: str | None) -> None:
    if parent_id and not db.get(LabTestGroup, parent_id):
        raise TreeError("Групу не знайдено")


def _siblings(db: Session, kind: str, parent_id: str | None) -> list[Any]:
    model = LabTestGroup if kind == "group" else LabTest
    column = model.parent_id if kind == "group" else model.group_id
    query = select(model).where(column.is_(None) if parent_id is None else column == parent_id)
    order = (model.position, model.title) if kind == "group" else (model.position, model.number.nulls_last(), model.id)
    return list(db.scalars(query.order_by(*order)))


def _next_position(db: Session, kind: str, parent_id: str | None) -> int:
    rows = _siblings(db, kind, parent_id)
    return (max((row.position or 0) for row in rows) + 1) if rows else 0


def create_group(db: Session, title: str, parent_id: str | None = None, description: str | None = None) -> LabTestGroup:
    title = (title or "").strip()
    if not title:
        raise TreeError("Назва групи порожня")
    _check_parent(db, parent_id)
    row = LabTestGroup(title=title[:300], parent_id=parent_id, description=(description or "").strip() or None,
                       position=_next_position(db, "group", parent_id))
    db.add(row)
    db.flush()
    return row


def delete_group(db: Session, group_id: str) -> dict[str, int]:
    """Remove a group; its groups and tests go one level up, after what is already there (nothing is lost)."""
    row = db.get(LabTestGroup, group_id)
    if not row:
        raise TreeError("Групу не знайдено")
    parent = row.parent_id
    groups = _siblings(db, "group", group_id)
    tests = _siblings(db, "test", group_id)
    start_group, start_test = _next_position(db, "group", parent), _next_position(db, "test", parent)
    for offset, child in enumerate(groups):
        child.parent_id, child.position = parent, start_group + offset
    for offset, test in enumerate(tests):
        test.group_id, test.position = parent, start_test + offset
    db.delete(row)
    db.flush()
    return {"groups": len(groups), "tests": len(tests)}


# Ukrainian (and Russian) letters in an id made from a title
TRANSLIT = dict(zip("абвгґдеєжзиіїйклмнопрстуфхцчшщьюяыэёъ",
                    ["a", "b", "v", "h", "g", "d", "e", "ie", "zh", "z", "y", "i", "i", "i", "k", "l", "m", "n", "o", "p", "r", "s",
                     "t", "u", "f", "kh", "ts", "ch", "sh", "shch", "", "iu", "ia", "y", "e", "e", ""]))


def slug(title: str) -> str:
    text = "".join(TRANSLIT.get(char, char) for char in title.lower())
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:60]


def create_test(db: Session, title: str, test_id: str | None = None, group_id: str | None = None,
                description: str | None = None) -> LabTest:
    """A test made by hand: it lives in Aftertime (its scenario is written here) and the stand catalog keeps it."""
    title = (title or "").strip()
    if not title:
        raise TreeError("Назва тесту порожня")
    _check_parent(db, group_id)
    wanted = (test_id or "").strip()
    if wanted and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", wanted):
        raise TreeError("Ідентифікатор: латиниця, цифри, крапка, дефіс, підкреслення")
    if wanted and db.get(LabTest, wanted):
        raise TreeError(f"Тест {wanted} уже є")
    if not wanted:
        base = slug(title) or "test"
        wanted, number = base, 2
        while db.get(LabTest, wanted):
            wanted, number = f"{base}-{number}", number + 1
    row = LabTest(id=wanted, title=title[:500], suites=[], active=True, manual=True, group_id=group_id,
                  description=(description or "").strip() or None, position=_next_position(db, "test", group_id))
    db.add(row)
    db.flush()
    return row


def move(db: Session, items: list[dict[str, Any]], parent_id: str | None, before: dict[str, Any] | None = None) -> dict[str, int]:
    """Put groups and tests into ``parent_id`` (None - the root), before ``before`` or at the end of their kind.

    A group cannot go into itself or into a group under it.
    """
    _check_parent(db, parent_id)
    parents = _parents(db)
    above = set(ancestors(parents, parent_id))
    moved: dict[str, list[Any]] = {"group": [], "test": []}
    for item in items:
        kind, node_id = item.get("kind"), item.get("id")
        if kind not in KINDS or not node_id:
            raise TreeError("Невідомий вузол дерева")
        row = db.get(LabTestGroup if kind == "group" else LabTest, node_id)
        if not row:
            raise TreeError("Вузол дерева не знайдено")
        if kind == "group" and node_id in above:
            raise TreeError("Групу не можна вкласти саму в себе чи в її підгрупу")
        if row not in moved[kind]:
            moved[kind].append(row)
    for kind, rows in moved.items():
        if not rows:
            continue
        ids = {row.id for row in rows}
        rest = [row for row in _siblings(db, kind, parent_id) if row.id not in ids]
        at = len(rest)
        if before and before.get("kind") == kind:
            at = next((index for index, row in enumerate(rest) if row.id == before.get("id")), at)
        ordered = rest[:at] + rows + rest[at:]
        for index, row in enumerate(ordered):
            row.position = index
            if kind == "group":
                row.parent_id = parent_id
            else:
                row.group_id = parent_id
    db.flush()
    return {kind: len(rows) for kind, rows in moved.items()}

