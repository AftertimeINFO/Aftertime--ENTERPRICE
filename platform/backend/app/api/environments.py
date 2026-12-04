"""Contours (their C4 model, entry points, secrets) and API tests written as templates, run without video."""

from __future__ import annotations

import base64
import binascii
import json
import os
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import (
    CenterSnapshot,
    LabApiRun, LabApiTemplate, LabApiTemplateVersion, LabEnvironment, LabEnvironmentVersion, LabSecret, LabTest,
)
from app import modules, secret_store
from app.auth import permissions, secret_policy
from app.services import api_runner, audit, c4, c4_types, lanstate
from app.services.reports import import_launch

router = APIRouter(prefix="/api/v1/lab", tags=["environments"])

API_SUITE = {"id": "api-templates", "title": "API-тести за шаблонами (Aftertime, без браузера й відео): http і https точок входу контуру, політики доступу"}


def _config_dir() -> Path:
    return Path(os.environ.get("AFTERTIME_CONFIG_DIR", "/config"))


# ---------------------------------------------------------------- contours


def _environment(row: LabEnvironment, full: bool = True) -> dict[str, Any]:
    model = row.model or {}
    endpoints = model.get("endpoints") or []
    data = {
        "id": row.id, "title": row.title, "description": row.description, "position": row.position,
        "revision": row.revision, "updated_at": row.updated_at, "readonly": bool(model.get("readonly")),
        "counts": {kind: len(model.get(kind) or []) for kind in ("people", "systems", "containers", "nodes", "relations", "endpoints")},
        "schemes": sorted({str(item.get("url", "")).split(":", 1)[0] for item in endpoints if isinstance(item, dict) and item.get("url")}),
    }
    if full:
        data["model"] = model
        data["problems"] = api_runner.validate_model(model)
    return data


@router.get("/environments")
def list_environments(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabEnvironment).order_by(LabEnvironment.position, LabEnvironment.id))
    return [_environment(row, full=False) for row in rows]


@router.get("/environments/{environment_id}")
def get_environment(environment_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    return _environment(row)


def _layout_problems(model: dict[str, Any]) -> list[str]:
    """1.78.0: ``layout`` - positions set by hand on the diagram: ``{"<level>:<focus>:<TB|LR>": {"<element>": [x, y] | [x, y, w, h]}}``."""
    value = model.get("layout")
    if value is None:
        return []
    if not isinstance(value, dict) or len(value) > 500:
        return ["layout: об'єкт {подання: {елемент: [x, y]}} (до 500 подань)"]
    problems = []
    for key, positions in value.items():
        if not isinstance(positions, dict) or len(positions) > 5000:
            problems.append(f"layout.{key}: об'єкт {{елемент: [x, y]}}")
            continue
        for element, point in positions.items():
            # 1.81.0: [x, y] or [x, y, width, height] (a block or the frame of a deployment node sized by hand)
            if not (isinstance(point, list) and len(point) in (2, 4) and all(isinstance(item, (int, float)) and not isinstance(item, bool)
                                                                              and -1e6 < item < 1e6 for item in point)
                    and (len(point) == 2 or (point[2] > 0 and point[3] > 0))):
                problems.append(f"layout.{key}.{element}: [x, y] або [x, y, ширина, висота] - числа")
                break
    return problems


def _unknown_access_secrets(db: Session, model: dict[str, Any]) -> list[str]:
    """1.70.1: ``credential`` / ``user_secret`` of remote access must name an existing secret. Anything else may be a
    password typed into the name field: the model (and its history of revisions) would keep it in the open. The value is
    not repeated in the message."""
    wanted: list[tuple[str, str]] = []
    for node in model.get("nodes") or []:
        if not isinstance(node, dict):
            continue
        for index, access in enumerate(node.get("access") or []):
            if not isinstance(access, dict):
                continue
            for field in ("credential", "user_secret"):
                if access.get(field):
                    wanted.append((f"nodes.{node.get('id')}.access[{index}].{field}", str(access[field])))
    # 1.85.0: a parameter «секрет» of a system type holds the name of a shared secret, or nothing (the element's own secret)
    types = {item["key"]: item for item in _system_types(db)[0]}
    for collection in ("systems", "containers"):
        for item in model.get(collection) or []:
            if not isinstance(item, dict) or not isinstance(item.get("params"), dict):
                continue
            kind = types.get(str(item.get("system_type") or ""))
            for param in (kind or {}).get("params") or []:
                value = item["params"].get(param["key"])
                if param.get("kind") == "secret" and value:
                    wanted.append((f"{collection}.{item.get('id')}.params.{param['key']}", str(value)))
    if not wanted:
        return []
    known = secret_store.names(db)
    return [f"{where}: невідомий секрет - тут лише назва секрету з «Контури → Секрети» (пароль вузла задається в полі "
            "«Пароль» форми й зберігається в сховищі секретів)" for where, name in wanted if name not in known]


def _saved(db: Session, environment_id: str) -> None:
    """1.93.0: plugins learn that a contour was saved (e.g. «Документація» rewrites the index of the documentation of blocks)."""
    from app.plugins import hooks

    hooks.contour_saved(db, environment_id)


def _save_environment(db: Session, row: LabEnvironment | None, environment_id: str, body: dict[str, Any], note: str) -> LabEnvironment:
    model = body.get("model")
    if model is None and row is not None:
        model = row.model
    model = model or {}
    problems = api_runner.validate_model(model) + modules.validate(model)  # 1.55.0: modules of the contour
    problems += permissions.validate_model(model)  # 1.56.0: who may do what in the contour
    problems += _unknown_access_secrets(db, model)
    from app.api import block_apis

    problems += block_apis.problems(model)  # 1.100.0: API (Swagger) of blocks
    from app.api import issued_access

    problems += issued_access.problems(model)  # 1.104.0: access we issued
    problems += _layout_problems(model)  # 1.78.0: blocks moved by hand on the diagram  # 1.70.1: a password typed instead of a secret name is never saved
    if problems:
        raise HTTPException(400, {"errors": problems})
    title = str(body.get("title") or (row.title if row else environment_id)).strip()
    if row is None:
        row = LabEnvironment(id=environment_id, title=title, revision=1, position=int(body.get("position") or 0))
        db.add(row)
    else:
        if body.get("revision") is not None and int(body["revision"]) != row.revision:
            raise HTTPException(409, "Контур змінив хтось інший; оновіть сторінку й повторіть зміни")
        row.revision += 1
    row.title = title
    row.description = body.get("description", row.description)
    if body.get("position") is not None:
        row.position = int(body["position"])
    row.model = model
    db.flush()
    db.add(LabEnvironmentVersion(environment_id=row.id, revision=row.revision, title=row.title, description=row.description,
                                 model=model, note=note[:300]))
    return row


def _guard_permissions(request: Request, before: dict[str, Any] | None, body: dict[str, Any]) -> None:
    """1.106.0: the ``permissions`` of a contour (who may do what in it) are changed only by an administrator of the
    stand - otherwise an administrator of a contour could grant himself rights he does not have."""
    model = body.get("model")
    if not isinstance(model, dict):
        return
    identity = getattr(request.state, "identity", None)
    if identity is None or (not getattr(identity, "preview", None) and permissions.is_stand_admin(identity.roles)):
        return
    if (model.get("permissions") or {}) != ((before or {}).get("permissions") or {}):
        raise HTTPException(403, "Права в контурі (permissions) змінює лише адміністратор стенда")


@router.post("/environments")
def create_environment(body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    environment_id = str(body.get("id") or "").strip().lower()
    if not api_runner.TEMPLATE_ID.match(environment_id):
        raise HTTPException(400, "id контуру: латиниця, цифри, . _ -")
    if db.get(LabEnvironment, environment_id):
        raise HTTPException(409, "Контур з таким id уже є")
    _guard_permissions(request, None, body)
    row = _save_environment(db, None, environment_id, body, str(body.get("note") or "створено"))
    db.commit()
    _saved(db, environment_id)
    return _environment(row)


@router.put("/environments/{environment_id}")
def save_environment(environment_id: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    _guard_permissions(request, row.model, body)
    _save_environment(db, row, environment_id, body, str(body.get("note") or ""))
    db.commit()
    _saved(db, environment_id)
    return _environment(row)


def _system_types(db: Session) -> tuple[list[dict[str, Any]], bool]:
    row = db.get(CenterSnapshot, c4_types.SNAPSHOT_ID)
    types = ((row.data or {}).get("types") if row is not None else None) or []
    return (types, True) if types else ([dict(item) for item in c4_types.DEFAULT_TYPES], False)


@router.get("/c4/system-types")
def system_types(db: Session = Depends(get_db)) -> dict[str, Any]:
    """1.84.0: the types of systems and the parameters each needs («Контури → Типи систем»)."""
    types, custom = _system_types(db)
    return {"types": types, "custom": custom, "kinds": c4_types.KINDS}


@router.put("/c4/system-types")
def save_system_types(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """1.84.0: ``{"types": [...]}`` - all the types in order; ``{"reset": true}`` - the types out of the box."""
    row = db.get(CenterSnapshot, c4_types.SNAPSHOT_ID)
    if body.get("reset"):
        types: list[dict[str, Any]] = []
    else:
        types, errors = c4_types.normalize(body.get("types"))
        if errors:
            raise HTTPException(422, "; ".join(errors))
    if row is None:
        db.add(CenterSnapshot(id=c4_types.SNAPSHOT_ID, data={"types": types}, received_at=datetime.now(UTC)))
    else:
        row.data, row.received_at = {"types": types}, datetime.now(UTC)
    db.commit()
    return system_types(db)


@router.get("/environments/{environment_id}/c4.dsl")
def environment_dsl(environment_id: str, db: Session = Depends(get_db)) -> Response:
    """The contour as Structurizr DSL (System Context, Container, Deployment views) for Structurizr and the documentation."""
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    body = c4.to_structurizr({"id": row.id, "title": row.title, "description": row.description, "model": row.model or {}})
    return Response(body, media_type="text/plain; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="c4-{row.id}.dsl"'})


@router.post("/environments/{environment_id}/import-lanstate")
def import_lanstate(environment_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """1.54.0: the halls of a 10-Strike LANState map (``.lsm``) as deployment nodes of the contour.

    Nothing is saved: the answer is the model with the nodes of the map (a previous import replaced, hand-made fields of
    a node kept) and a summary; the interface puts it into the draft and the person saves it. The hints of the map, which
    may hold passwords, are not read. ``body``: ``content`` (base64 of the file), ``model`` (the draft, else the saved
    model), ``client`` (container of a workstation), ``cash`` (containers of a cash desk), ``access`` (remote access of a
    workstation, e.g. ``{"type": "vnc", "port": 5900}``).
    """
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, "Контур не знайдено")
    try:
        data = base64.b64decode(str(body.get("content") or ""), validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(400, f"content: base64 файлу карти ({error})") from error
    if not data or len(data) > 20_000_000:
        raise HTTPException(400, "content: порожній файл або понад 20 МБ")
    parsed = lanstate.parse(lanstate.decode(data))
    if not parsed["halls"]:
        raise HTTPException(400, "На карті немає ні залів (підписів-областей), ні вузлів з IP")
    model = body.get("model") if isinstance(body.get("model"), dict) else (row.model or {})
    containers = {item.get("id") for item in model.get("containers") or [] if isinstance(item, dict)}
    people = {item.get("id") for item in model.get("people") or [] if isinstance(item, dict)}
    client = body.get("client") if body.get("client") in containers else None
    cash = [item for item in body.get("cash") or [] if item in containers]
    access = body.get("access") if isinstance(body.get("access"), dict) and body["access"].get("type") else None
    if access:
        access = {key: access[key] for key in ("type", "port", "credential", "read_only") if access.get(key) not in (None, "")}
    nodes = lanstate.to_nodes(parsed, client=client, cash_containers=cash, access=access)
    for node in nodes:
        if "users" in node:
            node["users"] = [user for user in node["users"] if user in people]
    result = lanstate.merge(model, nodes)
    hosts = [host for hall in parsed["halls"] for host in hall["hosts"]]
    return {
        "model": result, "problems": api_runner.validate_model(result), "skipped": parsed["skipped"],
        "summary": {"halls": len(parsed["halls"]), "hosts": len(hosts),
                    **{role: sum(host["role"] == role for host in hosts) for role in ("operator", "cash", "pos", "other")},
                    "by_hall": [{"name": hall["name"], "hosts": len(hall["hosts"])} for hall in parsed["halls"]]},
    }


@router.get("/environments/{environment_id}/versions")
def environment_versions(environment_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabEnvironmentVersion).where(LabEnvironmentVersion.environment_id == environment_id)
                      .order_by(LabEnvironmentVersion.revision.desc()).limit(100))
    return [{"id": row.id, "revision": row.revision, "note": row.note, "saved_at": row.saved_at} for row in rows]


@router.get("/environment-versions/{version_id}")
def environment_version(version_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabEnvironmentVersion, version_id)
    if not row:
        raise HTTPException(404, "Версію не знайдено")
    return {"id": row.id, "environment_id": row.environment_id, "revision": row.revision, "title": row.title,
            "description": row.description, "model": row.model, "note": row.note, "saved_at": row.saved_at}


@router.post("/environments/import-config")
def import_config(body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Take contours (environments/*.json) and API templates (api-templates/*.yaml) from the settings folder.

    Only what Aftertime does not have yet is taken; ``force`` replaces it too (the previous state stays a version).
    """
    force = bool((body or {}).get("force"))
    root = _config_dir()
    taken: dict[str, list[str]] = {"environments": [], "templates": [], "skipped": [], "errors": []}
    for path in sorted((root / "environments").glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            environment_id = str(data.get("id") or path.stem)
            row = db.get(LabEnvironment, environment_id)
            if row and not force:
                taken["skipped"].append(environment_id)
                continue
            _save_environment(db, row, environment_id, {key: value for key, value in data.items() if key != "revision"},
                              f"з налаштувань: {path.name}")
            taken["environments"].append(environment_id)
        except (ValueError, HTTPException) as error:
            taken["errors"].append(f"{path.name}: {getattr(error, 'detail', error)}")
    for path in sorted((root / "api-templates").glob("*.y*ml")):
        try:
            source = path.read_text(encoding="utf-8")
            data = api_runner.parse_template(source)
            row = db.get(LabApiTemplate, data["id"])
            if row and not force:
                taken["skipped"].append(data["id"])
                continue
            _save_template(db, row, source, f"з налаштувань: {path.name}")
            taken["templates"].append(data["id"])
        except (api_runner.TemplateError, HTTPException) as error:
            taken["errors"].append(f"{path.name}: {getattr(error, 'detail', error)}")
    db.commit()
    return taken


# ---------------------------------------------------------------- secrets


@router.get("/secrets")
def list_secrets(request: Request, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Names of the secrets and whether each is set: the values never leave Aftertime.
    1.106.0: only the secrets the caller may see (auth.secret_policy), each with its area, protection and the caller's rights."""
    used: dict[str, list[str]] = {}
    own: dict[str, list[str]] = {}
    types = {item["key"]: item for item in _system_types(db)[0]}
    for environment in db.scalars(select(LabEnvironment)):
        for endpoint in (environment.model or {}).get("endpoints") or []:
            name = ((endpoint or {}).get("auth") or {}).get("secret")
            if name:
                used.setdefault(name, []).append(f"{environment.id}.{endpoint.get('id')}")
        # 1.54.0: passwords of the remote access of the nodes (a shared secret is listed once per contour)
        for node in (environment.model or {}).get("nodes") or []:
            for access in (node or {}).get("access") or []:
                for name in {(access or {}).get("credential"), (access or {}).get("user_secret")} - {None, ""}:
                    where = f"{environment.id}: віддалений доступ"
                    if where not in used.setdefault(name, []):
                        used[name].append(where)
                # 1.68.0: the node's own password set from its panel (listed only once it is set)
                if isinstance(access, dict) and not access.get("credential") and access.get("type") in ("vnc", "rdp", "ssh") and node.get("id"):
                    own.setdefault(f"remote.{environment.id}.{node['id']}.{access['type']}", []).append(
                        f"{environment.id}: віддалений доступ, вузол {node.get('name') or node['id']}")
        # 1.85.0: secrets of the parameters of integrations (shared by name, or the element's own `param.<contour>.<element>.<key>`)
        for collection in ("systems", "containers"):
            for item in (environment.model or {}).get(collection) or []:
                if not isinstance(item, dict) or not item.get("system_type"):
                    continue
                kind = types.get(str(item["system_type"]))
                for param in (kind or {}).get("params") or []:
                    if param.get("kind") != "secret":
                        continue
                    where = f"{environment.id}: {item.get('name') or item.get('id')} · {param.get('title') or param['key']}"
                    value = (item.get("params") or {}).get(param["key"]) if isinstance(item.get("params"), dict) else None
                    if value:
                        used.setdefault(str(value), []).append(where)
                    else:
                        own.setdefault(f"param.{environment.id}.{item.get('id')}.{param['key']}", []).append(where)
        # 1.100.0: keys of the APIs (Swagger) of blocks - a shared secret by name or the API's own `api.<contour>.<block>.<id>`
        from app.api.block_apis import COLLECTIONS as _API_COLLECTIONS, apis_of

        for collection in _API_COLLECTIONS:
            for item in (environment.model or {}).get(collection) or []:
                if not isinstance(item, dict):
                    continue
                for api in apis_of(item):
                    auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
                    if (auth.get("type") or "none") == "none":
                        continue
                    where = f"{environment.id}: {item.get('name') or item.get('id')} · API {api.get('title') or api.get('id')}"
                    if auth.get("secret"):
                        used.setdefault(str(auth["secret"]), []).append(where)
                    else:
                        own.setdefault(f"api.{environment.id}.{item.get('id')}.{api.get('id')}", []).append(where)
        # 1.104.0: access we issued to others - a shared secret by name or the block's own `issued.<contour>.<block>.<id>`
        from app.api.issued_access import issued_of, secret_name as _issued_name

        for collection in _API_COLLECTIONS:
            for item in (environment.model or {}).get(collection) or []:
                if not isinstance(item, dict):
                    continue
                for entry in issued_of(item):
                    name, own_secret = _issued_name(environment.id, str(item.get("id")), entry)
                    where = f"{environment.id}: видано нами → {item.get('name') or item.get('id')} · {entry.get('title') or entry.get('id')}"
                    (own if own_secret else used).setdefault(name, []).append(where)
    rows = {row.name: row for row in db.scalars(select(LabSecret))}
    for name, places in own.items():
        if name in rows:
            used.setdefault(name, []).extend(places)
    names = sorted(set(rows) | set(used))
    identity = getattr(request.state, "identity", None)
    result = []
    for name in names:
        row = rows.get(name)
        contours = {place.split(":", 1)[0].split(".", 1)[0] for place in used.get(name, [])}
        area = secret_policy.area_of(name, (row.area or None) if row is not None else None, contours)
        protected = bool(row.protected) if row is not None else False
        if not secret_policy.allowed(identity, area, "view", protected):
            continue
        result.append({"name": name, "set": row is not None, "description": row.description if row is not None else None,
                       "updated_at": row.updated_at if row is not None else None, "used_by": used.get(name, []),
                       "area": area, "area_explicit": (row.area or None) if row is not None else None, "protected": protected,
                       "can_change": secret_policy.allowed(identity, area, "change", protected),
                       "can_policy": identity is None or (not getattr(identity, "preview", None) and permissions.is_stand_admin(identity.roles))})
    return result


@router.put("/secrets/{name}")
def save_secret(name: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    if not api_runner.TEMPLATE_ID.match(name.lower()) and not name.replace("_", "").isalnum():
        raise HTTPException(400, "Назва секрету: латиниця, цифри, _")
    secret_policy.check(request, db, name, "change")           # 1.106.0: the area of the secret and its protection
    value = str(body.get("value") or "")
    if not value:
        raise HTTPException(400, "Порожнє значення: щоб прибрати секрет, видаліть його")
    # 1.67.0: the value goes to the secret store (provider of AFTERTIME_SECRET_STORE), the row keeps the catalogue
    secret_store.put(db, name, value, body.get("description") if "description" in body else None)
    audit.record(db, "secret.set", object=name, actor=_actor(request), client=_client(request), data={"credential": name})
    db.commit()
    return {"name": name, "set": True}


@router.delete("/secrets/{name}")
def delete_secret(name: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    secret_policy.check(request, db, name, "change")
    if secret_store.delete(db, name):
        audit.record(db, "secret.delete", object=name, actor=_actor(request), client=_client(request), data={"credential": name})
        db.commit()
    return {"name": name, "set": False}


@router.put("/secrets/{name}/policy")
def secret_policy_set(name: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    """1.106.0: the area of a secret (``contour:<id>`` | ``system`` | empty - from its name and users) and its protection;
    an administrator of the stand only. The secret must exist (set its value first)."""
    identity = getattr(request.state, "identity", None)
    if identity is not None and (getattr(identity, "preview", None) or not permissions.is_stand_admin(identity.roles)):
        raise HTTPException(403, "Область і захист секрету задає адміністратор стенда")
    row = db.get(LabSecret, name)
    if row is None:
        raise HTTPException(404, f"Секрету {name} немає: спершу задайте значення")
    area = str(body.get("area") or "").strip() or None
    if area and area != secret_policy.SYSTEM and not (area.startswith("contour:") and db.get(LabEnvironment, area[8:]) is not None):
        raise HTTPException(422, "Область: system, contour:<код контуру> або порожньо (автоматично)")
    before = {"area": row.area, "protected": row.protected}
    row.area = area
    if "protected" in body:
        row.protected = bool(body.get("protected"))
    audit.record(db, "secret.policy", object=name, actor=_actor(request), client=_client(request),
                 data={"before": before, "after": {"area": row.area, "protected": row.protected}})
    db.commit()
    return {"name": name, "area": row.area, "protected": row.protected}


# ---------------------------------------------------------------- 1.85.0: secrets of the parameters of an integration


def _param_secret(db: Session, environment_id: str, element_id: str, key: str) -> tuple[LabEnvironment, dict[str, Any], str, bool]:
    """The saved element, the name of its secret for ``key`` (shared from the model or its own) and whether it is its own."""
    row = db.get(LabEnvironment, environment_id)
    if row is None:
        raise HTTPException(404, f"Контуру {environment_id} немає")
    model = row.model or {}
    item = next((element for collection in ("systems", "containers") for element in model.get(collection) or []
                 if isinstance(element, dict) and element.get("id") == element_id), None)
    if item is None:
        raise HTTPException(404, f"Елемента {element_id} немає в збереженому контурі (збережіть контур)")
    kind = next((entry for entry in _system_types(db)[0] if entry["key"] == item.get("system_type")), None)
    param = next((entry for entry in (kind or {}).get("params") or [] if entry["key"] == key), None)
    if param is None or param.get("kind") != "secret":
        raise HTTPException(400, f"У типу системи елемента {element_id} немає параметра-секрету {key}")
    shared = str(((item.get("params") or {}) if isinstance(item.get("params"), dict) else {}).get(key) or "")
    return row, item, shared or f"param.{environment_id}.{element_id}.{key}", not shared


def _allowed(request: Request, row: LabEnvironment, permission: str) -> bool:
    identity = getattr(request.state, "identity", None)
    return identity is None or permissions.allowed_in_contour(row.model or {}, permission, identity.roles)


def _param_view(db: Session, request: Request, row: LabEnvironment, name: str, own: bool) -> dict[str, Any]:
    secret = db.get(LabSecret, name)
    return {"credential": name, "own": own, "set": secret is not None, "updated_at": secret.updated_at if secret else None,
            "store": secret_store.backend().title,
            "can_set": _allowed(request, row, "admin") and secret_policy.can(request, db, name, "change"),
            "can_reveal": _allowed(request, row, "secrets.reveal") and secret_policy.can(request, db, name, "reveal")}


def _actor(request: Request) -> str:
    return getattr(request.state, "actor", "") or ""


def _client(request: Request) -> str:
    from app.auth import client_address  # noqa: PLC0415 - auth imports the API

    return client_address(request)


@router.get("/environments/{environment_id}/elements/{element_id}/secrets/{key}")
def param_secret_state(environment_id: str, element_id: str, key: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row, _, name, own = _param_secret(db, environment_id, element_id, key)
    return _param_view(db, request, row, name, own)


@router.put("/environments/{environment_id}/elements/{element_id}/secrets/{key}")
def param_secret_set(environment_id: str, element_id: str, key: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    """The value goes to the secret store and never comes back here; a shared secret changes for every element using it."""
    row, item, name, own = _param_secret(db, environment_id, element_id, key)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Секрети інтеграцій задає адміністратор (право «admin»)")
    secret_policy.check(request, db, name, "change")
    value = str(body.get("value") or "")
    if not value:
        raise HTTPException(400, "Порожнє значення: щоб прибрати, натисніть «🗑»")
    secret_store.put(db, name, value, None if secret_store.exists(db, name) else f"{item.get('name') or element_id}: {key} ({environment_id})")
    audit.record(db, "secret.set", environment=environment_id, object=element_id, actor=_actor(request),
                 client=request.client.host if request.client else "", data={"param": key, "credential": name})
    db.commit()
    return _param_view(db, request, row, name, own)


@router.delete("/environments/{environment_id}/elements/{element_id}/secrets/{key}")
def param_secret_delete(environment_id: str, element_id: str, key: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row, _, name, own = _param_secret(db, environment_id, element_id, key)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Секрети інтеграцій прибирає адміністратор (право «admin»)")
    secret_policy.check(request, db, name, "change")
    if not own:
        raise HTTPException(409, f"Спільний секрет {name} прибирається в «Контури → Секрети»")
    if secret_store.delete(db, name):
        audit.record(db, "secret.delete", environment=environment_id, object=element_id, actor=_actor(request),
                     client=request.client.host if request.client else "", data={"param": key, "credential": name})
    db.commit()
    return _param_view(db, request, row, name, own)


@router.post("/environments/{environment_id}/elements/{element_id}/secrets/{key}/reveal")
def param_secret_reveal(environment_id: str, element_id: str, key: str, request: Request, db: Session = Depends(get_db)) -> Response:
    """The value for a person with «secrets.reveal»; every look is in the journal (who, when, which secret - not the value)."""
    row, _, name, _ = _param_secret(db, environment_id, element_id, key)
    if not _allowed(request, row, "secrets.reveal"):
        raise HTTPException(403, "Немає права «secrets.reveal» (перегляд значень секретів)")
    secret_policy.check(request, db, name, "reveal")
    value = secret_store.get(db, name)
    if value is None:
        raise HTTPException(404, "Значення не задано")
    audit.record(db, "secret.reveal", environment=environment_id, object=element_id, actor=_actor(request),
                 client=request.client.host if request.client else "", data={"param": key, "credential": name})
    db.commit()
    return Response(content=json.dumps({"value": value}), media_type="application/json",
                    headers={"Cache-Control": "no-store", "Pragma": "no-cache"})


@router.get("/secret-store")
def secret_store_status(db: Session = Depends(get_db)) -> dict[str, Any]:
    """1.67.0: which provider keeps the values and whether it works (no values)."""
    return secret_store.status(db)


# ---------------------------------------------------------------- templates


def _template(row: LabApiTemplate, full: bool = True) -> dict[str, Any]:
    data = {"id": row.id, "title": row.title, "system": row.system, "revision": row.revision, "position": row.position,
            "archived": row.archived_at is not None, "updated_at": row.updated_at, "test_id": api_runner.test_id(row.id)}
    try:
        parsed = api_runner.parse_template(row.source)
        data.update(steps=len(parsed["steps"]), mutates=bool(parsed.get("mutates")), tags=parsed.get("tags") or [], problems=[])
    except api_runner.TemplateError as error:
        data.update(steps=0, mutates=False, tags=[], problems=[str(error)])
    if full:
        data["source"] = row.source
    return data


def _sync_test(db: Session, template: LabApiTemplate) -> None:
    """Every template is a test of Aftertime (made by hand, outside the stand catalog) that keeps its history."""
    test_id = api_runner.test_id(template.id)
    test = db.get(LabTest, test_id)
    if test is None:
        test = LabTest(id=test_id, suites=[API_SUITE], manual=True, active=True)
        db.add(test)
    test.title = template.title
    test.suites = [API_SUITE]
    test.manual = True
    test.active = template.archived_at is None and test.deleted_at is None
    test.description = f"API-тест за шаблоном {template.id} (система {template.system})"
    test.last_seen = datetime.now(UTC)


def _policy_test(db: Session, case: dict[str, Any]) -> None:
    """A check of an access policy of a contour is a test of its own, so its history is seen like any other."""
    test_id = api_runner.test_id(case["template"])
    test = db.get(LabTest, test_id)
    if test is None:
        test = LabTest(id=test_id, suites=[API_SUITE], manual=True, active=True)
        db.add(test)
    test.title = case["title"]
    test.description = f"Політика доступу точки входу {case['endpoint']}: {case['url']}"
    test.last_seen = datetime.now(UTC)


def _save_template(db: Session, row: LabApiTemplate | None, source: str, note: str, revision: int | None = None) -> LabApiTemplate:
    try:
        data = api_runner.parse_template(source)
    except api_runner.TemplateError as error:
        raise HTTPException(400, {"errors": str(error).split("; ")}) from error
    if row is None:
        row = db.get(LabApiTemplate, data["id"])
    if row is None:
        row = LabApiTemplate(id=data["id"], title=data["title"], system=str(data["system"]), source=source, revision=1)
        db.add(row)
    else:
        if data["id"] != row.id:
            raise HTTPException(400, f"id шаблону змінювати не можна ({row.id}); створіть новий шаблон")
        if revision is not None and revision != row.revision:
            raise HTTPException(409, "Шаблон змінив хтось інший; оновіть сторінку й повторіть зміни")
        row.revision += 1
        row.title, row.system, row.source = data["title"], str(data["system"]), source
        row.archived_at = None
    db.flush()
    db.add(LabApiTemplateVersion(template_id=row.id, revision=row.revision, source=source, note=note[:300]))
    _sync_test(db, row)
    return row


@router.get("/api-templates")
def list_templates(include_archived: bool = False, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    query = select(LabApiTemplate).order_by(LabApiTemplate.position, LabApiTemplate.id)
    if not include_archived:
        query = query.where(LabApiTemplate.archived_at.is_(None))
    return [_template(row, full=False) for row in db.scalars(query)]


@router.get("/api-templates/{template_id}")
def get_template(template_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    return _template(row)


@router.post("/api-templates/validate")
def validate_template(body: dict[str, Any]) -> dict[str, Any]:
    try:
        data = api_runner.parse_template(str(body.get("source") or ""))
    except api_runner.TemplateError as error:
        return {"ok": False, "errors": str(error).split("; ")}
    return {"ok": True, "errors": [], "id": data["id"], "title": data["title"], "steps": len(data["steps"])}


@router.post("/api-templates")
def create_template(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    source = str(body.get("source") or "")
    try:
        template_id = api_runner.parse_template(source)["id"]
    except api_runner.TemplateError as error:
        raise HTTPException(400, {"errors": str(error).split("; ")}) from error
    existing = db.get(LabApiTemplate, template_id)
    if existing and existing.archived_at is None:
        raise HTTPException(409, f"Шаблон {template_id} уже є")
    row = _save_template(db, existing, source, str(body.get("note") or "створено"))
    db.commit()
    return _template(row)


@router.put("/api-templates/{template_id}")
def save_template(template_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    _save_template(db, row, str(body.get("source") or ""), str(body.get("note") or ""), body.get("revision"))
    db.commit()
    return _template(row)


@router.delete("/api-templates/{template_id}")
def archive_template(template_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Archive: the template and its test leave the lists, the history and versions stay."""
    row = db.get(LabApiTemplate, template_id)
    if not row:
        raise HTTPException(404, "Шаблон не знайдено")
    row.archived_at = datetime.now(UTC)
    _sync_test(db, row)
    db.commit()
    return _template(row, full=False)


@router.get("/api-templates/{template_id}/versions")
def template_versions(template_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(select(LabApiTemplateVersion).where(LabApiTemplateVersion.template_id == template_id)
                      .order_by(LabApiTemplateVersion.revision.desc()).limit(100))
    return [{"id": row.id, "revision": row.revision, "note": row.note, "saved_at": row.saved_at, "source": row.source} for row in rows]


# ---------------------------------------------------------------- runs


def _run(row: LabApiRun, full: bool = True) -> dict[str, Any]:
    data = {"id": row.id, "environment_id": row.environment_id, "status": row.status, "request": row.request,
            "summary": row.summary, "error": row.error, "launch_id": row.launch_id, "created_at": row.created_at,
            "started_at": row.started_at, "finished_at": row.finished_at}
    if full:
        data["cases"] = row.cases
    return data


def _execute(run_id: str) -> None:
    """Run in a thread of its own: templates one after another, each on every entry point of its system."""
    with SessionLocal() as db:
        run = db.get(LabApiRun, run_id)
        environment = db.get(LabEnvironment, run.environment_id)
        run.status, run.started_at = "running", datetime.now(UTC)
        db.commit()
        try:
            model = environment.model or {}
            wanted = set(run.request.get("templates") or [])
            templates = []
            for row in db.scalars(select(LabApiTemplate).where(LabApiTemplate.archived_at.is_(None)).order_by(LabApiTemplate.position, LabApiTemplate.id)):
                if wanted and row.id not in wanted:
                    continue
                try:
                    templates.append(api_runner.parse_template(row.source))
                except api_runner.TemplateError:
                    continue
            context = api_runner.Context(
                secrets=secret_store.get_many(db),
                certificates={key: value for key, value in (model.get("certificates") or {}).items() if isinstance(value, str)},
                variables=model.get("variables") or {}, readonly=bool(model.get("readonly")), environment=environment.id,
            )
            only = set(run.request.get("endpoints") or []) or None
            pairs = api_runner.plan(templates, api_runner.endpoints_of(model), only)
            if not run.request.get("policies", True):
                pairs = [pair for pair in pairs if pair[0] is not None]
            cases: list[dict[str, Any]] = []
            for template, endpoint in pairs:
                cases.append(api_runner.run_policy(endpoint, context) if template is None else api_runner.run_template(template, endpoint, context))
                run.cases = list(cases)
                run.summary = api_runner.summary_of(cases)
                db.commit()
            environment_info = {"id": environment.id, "title": environment.title}
            if cases:
                launch = import_launch(db, {
                    "name": f"api-{environment.id}-{run.id[:8]}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}",
                    "results": api_runner.to_allure(run.id, environment_info, cases),
                    "environment": {"контур": environment.title, "режим": "API (без відео)"},
                    "executor": {"name": "Aftertime API", "type": "api", "buildName": run.id},
                })
                run.launch_id = launch.get("launch_id")
            for template in templates:
                test = db.get(LabTest, api_runner.test_id(template["id"]))
                if test:
                    test.last_seen = datetime.now(UTC)
            for case in cases:
                if case["kind"] == "policy":
                    _policy_test(db, case)
            summary = api_runner.summary_of(cases)
            run.summary = summary
            run.status = "passed" if cases and summary["failed"] == 0 and summary["broken"] == 0 else "failed" if cases else "empty"
        except Exception as error:  # the run must end with a status whatever happens
            db.rollback()
            run = db.get(LabApiRun, run_id)
            run.status, run.error = "broken", f"{type(error).__name__}: {error}"
        run.finished_at = datetime.now(UTC)
        db.commit()


@router.post("/api-runs")
def start_run(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    environment = db.get(LabEnvironment, str(body.get("environment") or ""))
    if not environment:
        raise HTTPException(400, "Оберіть контур")
    busy = db.scalar(select(LabApiRun).where(LabApiRun.environment_id == environment.id, LabApiRun.status.in_(["queued", "running"])))
    if busy:
        raise HTTPException(409, f"На контурі {environment.title} уже йде прогін API {busy.id[:8]}")
    run = LabApiRun(environment_id=environment.id, status="queued", request={
        "templates": [str(item) for item in body.get("templates") or []],
        "endpoints": [str(item) for item in body.get("endpoints") or []],
        "policies": body.get("policies", True), "title": str(body.get("title") or "")[:200]})
    db.add(run)
    db.commit()
    threading.Thread(target=_execute, args=(run.id,), daemon=True, name=f"api-run-{run.id[:8]}").start()
    return _run(run)


@router.get("/api-runs")
def list_runs(environment: str | None = None, limit: int = 30, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    query = select(LabApiRun).order_by(LabApiRun.created_at.desc()).limit(max(1, min(limit, 200)))
    if environment:
        query = query.where(LabApiRun.environment_id == environment)
    return [_run(row, full=False) for row in db.scalars(query)]


@router.get("/api-runs/{run_id}")
def get_run(run_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    return _run(row)


def _environment_info(db: Session, row: LabApiRun) -> dict[str, Any]:
    environment = db.get(LabEnvironment, row.environment_id)
    return {"id": row.environment_id, "title": environment.title if environment else row.environment_id}


@router.get("/api-runs/{run_id}/ctrf.json")
def run_ctrf(run_id: str, db: Session = Depends(get_db)) -> Response:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    body = json.dumps(api_runner.to_ctrf(row.id, _environment_info(db, row), row.cases or []), ensure_ascii=False, indent=2)
    return Response(body, media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="ctrf-{row.environment_id}-{row.id[:8]}.json"'})


@router.get("/api-runs/{run_id}/junit.xml")
def run_junit(run_id: str, db: Session = Depends(get_db)) -> Response:
    row = db.get(LabApiRun, run_id)
    if not row:
        raise HTTPException(404, "Прогін не знайдено")
    return Response(api_runner.to_junit(_environment_info(db, row), row.cases or []), media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="junit-{row.environment_id}-{row.id[:8]}.xml"'})


def recover_interrupted_runs() -> None:
    """A restart of the API ends the threads: runs left running are marked broken, not left hanging."""
    with SessionLocal() as db:
        for row in db.scalars(select(LabApiRun).where(LabApiRun.status.in_(["queued", "running"]))):
            row.status, row.error, row.finished_at = "broken", "Прогін перервано перезапуском API", datetime.now(UTC)
        db.commit()
