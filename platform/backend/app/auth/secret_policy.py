"""Who may do what with which secret (Aftertime 1.106.0, AftertimeINFO/Aftertime--ENTERPRICE#3).

Every secret belongs to an area:

- ``contour:<id>`` - the secrets of one contour: passwords of the remote access (``remote.<contour>.…``), parameters of
  integrations (``param.<contour>.…``), keys of the APIs of blocks (``api.<contour>.…``), access we issued
  (``issued.<contour>.…``); a secret with a free name - the area set by an administrator of the stand, otherwise the one
  contour that uses it;
- ``system`` - everything else: plugins (``plugin.…``), connections of the agents, pipelines, and a free-named secret
  used by several contours or by none.

Actions: ``view`` (the name and whether it is set), ``use`` (Aftertime puts it into a connection or a call made for the
person - the value never reaches the person), ``reveal`` (see the value, journaled), ``change`` (set, replace, remove).

Rights: an administrator of the stand - everything. Anyone else - nothing in ``system``; in a contour - what the role's
``secrets`` say for that contour (``{"*": [...], "prod": [...]}``, the contour's own entry wins over ``*``), and without
that entry - by the level in the section «Контури» (view, use from «Перегляд», change from «Адміністрування») and the
flag ``secrets.reveal``. A **protected** secret is changed and removed only by an administrator of the stand, whatever
the role says.
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException

from app.auth import permissions

ACTIONS = ("view", "use", "reveal", "change")
ACTION_TITLES = {"view": "Бачити", "use": "Використовувати", "reveal": "Переглядати значення", "change": "Змінювати"}
CONTOUR_PREFIXES = ("remote.", "param.", "api.", "issued.")
SYSTEM = "system"


def area_of(name: str, explicit: str | None = None, users: set[str] | None = None) -> str:
    """The area of a secret: ``contour:<id>`` or ``system``. ``explicit`` - set by an administrator of the stand;
    ``users`` - the contours whose models name this secret (for a free name)."""
    if explicit:
        return explicit
    for prefix in CONTOUR_PREFIXES:
        if name.startswith(prefix):
            contour = name[len(prefix):].split(".", 1)[0]
            if contour:
                return f"contour:{contour}"
    if users and len(users) == 1:
        return f"contour:{next(iter(users))}"
    return SYSTEM


def contour_of(area: str) -> str | None:
    return area.split(":", 1)[1] if area.startswith("contour:") else None


def _identity_roles(identity: Any) -> list[str] | None:
    """Roles of the caller; ``None`` - no sign-in (AUTH_MODE off/optional anonymous): everything, as before 1.56.0."""
    if identity is None:
        return None
    if getattr(identity, "kind", "") in ("agent", "agent-session"):
        return []
    return list(getattr(identity, "roles", []) or [])


def actions_of(roles: list[str] | None, area: str) -> set[str]:
    """The actions the roles give in an area (protection is applied separately by ``allowed``)."""
    if roles is None or permissions.is_stand_admin(roles):
        return set(ACTIONS)
    contour = contour_of(area)
    if contour is None:
        return set()
    known = permissions.all_roles()
    granted: set[str] = set()
    for name in roles:
        role = known.get(name)
        if role is None:
            continue
        rules = role.secrets or {}
        if contour in rules or "*" in rules:
            granted |= set(rules.get(contour, rules.get("*")) or [])
            continue
        level = role.level("contours")
        if level >= permissions.RANK["view"]:
            granted |= {"view", "use"}
        if level >= permissions.RANK["admin"]:
            granted.add("change")
        if "secrets.reveal" in role.flags and level >= permissions.RANK["view"]:
            granted.add("reveal")
    return granted & set(ACTIONS)


def allowed(identity: Any, area: str, action: str, protected: bool = False) -> bool:
    roles = _identity_roles(identity)
    if action == "change" and protected and roles is not None and not permissions.is_stand_admin(roles):
        return False
    if getattr(identity, "preview", None) and action in ("change", "reveal"):
        return False                                   # the test connection only looks
    return action in actions_of(roles, area)


def require(identity: Any, area: str, action: str, protected: bool = False, name: str = "") -> None:
    if not allowed(identity, area, action, protected):
        what = f"«{ACTION_TITLES[action]}»" + (f" для секрету {name}" if name else "")
        where = "налаштувань стенда" if area == SYSTEM else f"контуру {contour_of(area)}"
        extra = " (секрет захищений: змінює лише адміністратор стенда)" if protected and action == "change" else ""
        raise HTTPException(403, f"Немає права {what} у секретах {where}{extra}")


def validate_rules(value: Any, contours: set[str] | None = None) -> tuple[dict[str, list[str]], list[str]]:
    """``secrets`` of a role from the form: {"*" | <contour>: [actions]}."""
    if value in (None, {}):
        return {}, []
    if not isinstance(value, dict):
        return {}, ["secrets: об'єкт {контур або *: [дії]}"]
    rules: dict[str, list[str]] = {}
    problems: list[str] = []
    for key, actions in value.items():
        if key != "*" and contours is not None and key not in contours:
            problems.append(f"secrets: контуру «{key}» немає")
            continue
        if not isinstance(actions, list) or any(action not in ACTIONS for action in actions):
            problems.append(f"secrets.{key}: список з {', '.join(ACTIONS)}")
            continue
        chosen = sorted(set(actions), key=ACTIONS.index)
        if chosen and "view" not in chosen:
            chosen = ["view", *chosen]                # any other action shows the name anyway
        rules[key] = chosen
    return rules, problems


def secret_area(db: Any, name: str) -> tuple[str, bool]:
    """The area and the protection of a stored or named secret (database: the catalogue row and the contour models)."""
    import json  # noqa: PLC0415

    from sqlalchemy import select  # noqa: PLC0415

    from app.models import LabEnvironment, LabSecret  # noqa: PLC0415 - models import the whole app

    row = db.get(LabSecret, name)
    explicit = (row.area or None) if row is not None else None
    protected = bool(row.protected) if row is not None else False
    if explicit or any(name.startswith(prefix) for prefix in CONTOUR_PREFIXES):
        return area_of(name, explicit), protected
    quoted = json.dumps(name, ensure_ascii=False)
    users = {environment.id for environment in db.scalars(select(LabEnvironment))
             if quoted in json.dumps(environment.model or {}, ensure_ascii=False)}
    return area_of(name, None, users), protected


def check(request: Any, db: Any, name: str, action: str) -> None:
    """Raises 403 unless the caller of ``request`` may do ``action`` with the secret ``name``."""
    area, protected = secret_area(db, name)
    require(getattr(request.state, "identity", None), area, action, protected, name)


def can(request: Any, db: Any, name: str, action: str) -> bool:
    area, protected = secret_area(db, name)
    return allowed(getattr(request.state, "identity", None), area, action, protected)
