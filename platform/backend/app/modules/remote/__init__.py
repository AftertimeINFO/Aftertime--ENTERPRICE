"""Module «Віддалений доступ» (remote 0.2.0, Aftertime 1.55.0): remote control of the nodes of a contour.

Switched on per contour (``model.modules.remote``): the nodes with ``access`` of that contour, whether their port
answers, and a session of Apache Guacamole (VNC, RDP, SSH) in a window of Aftertime - from the tab «Віддалений доступ»
of the contour or from a node of its Deployment diagram. Before 1.55.0 it was the plugin «Віддалений доступ» of the
«Розробка» section with one global switch.

The windows are Guacamole behind the nginx of the interface (``/guacamole/``); ``GUACAMOLE_URL`` (for the API, default
``http://guacamole:8080/guacamole``) and ``GUACAMOLE_PUBLIC_PATH`` (for the browser, default ``/guacamole/``) are
settings of the platform, the same for every contour. Each connection is an event ``remote.connect`` of the journal.
The port check is a TCP connect only: no protocol greeting, so UltraVNC does not count it as a failed login.
"""

from __future__ import annotations

import os
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import secret_store
from app.auth import secret_policy
from app.auth.permissions import allowed_in_contour
from app.db import get_db
from app.models import LabEnvironment, LabSecret
from app.modules import Module, enabled_in
from app.modules.remote import guacamole as g
from app.services import audit


def guacamole_url() -> str:
    return os.environ.get("GUACAMOLE_URL", "http://guacamole:8080/guacamole").rstrip("/")


def public_path() -> str:
    return os.environ.get("GUACAMOLE_PUBLIC_PATH", "/guacamole/")


def router(module: Module) -> APIRouter:
    api = APIRouter()
    contour = enabled_in(module)

    def can(request: Request, row: LabEnvironment, permission: str) -> bool:
        """1.56.0: a signed-in caller within its roles and the contour's ``permissions``; anonymous - as before (optional mode)."""
        identity = getattr(request.state, "identity", None)
        return identity is None or allowed_in_contour(row.model or {}, permission, identity.roles)

    def guard(request: Request, config: dict[str, Any], row: LabEnvironment | None = None) -> str:
        if row is not None and not can(request, row, "remote.view"):
            raise HTTPException(403, f"Немає права «remote.view» (віддалений доступ) у контурі {row.id}")
        address = g.client_address(request)
        if not g.allowed(address, config.get("allowed_clients") or ""):
            raise HTTPException(403, f"Віддалений доступ з адреси {address} для цього контуру не дозволено (модуль, «Дозволені адреси браузерів»)")
        return address

    @api.get("/status")
    def status(request: Request, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour)) -> dict[str, Any]:
        row, config = found
        state = "не перевірено"
        try:
            response = httpx.get(guacamole_url() + "/api/languages", timeout=3)
            state = "працює" if response.status_code == 200 else f"HTTP {response.status_code}"
        except httpx.HTTPError as error:
            state = f"недоступний: {type(error).__name__}"
        return {"configured": len(os.environ.get(g.KEY_ENV, "").strip()) == 32, "guacamole": state,
                "allow_control": bool(config.get("allow_control")), "public_path": public_path(),
                "can_control": bool(config.get("allow_control")) and can(request, row, "remote.control")}

    @api.get("/nodes")
    def nodes(found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour), db: Session = Depends(get_db)) -> dict[str, Any]:
        row, _ = found
        names = secret_store.names(db)
        result = g.reachable_nodes(row.model or {}, row.id)       # 1.68.0: own secret of a node without credential
        for node in result:
            for item in node["access"]:
                item["credential_set"] = bool(item["credential"]) and item["credential"] in names
        return {"environment": row.id, "title": row.title, "nodes": result}

    @api.post("/check")
    def check(body: dict[str, Any], request: Request, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour)) -> dict[str, Any]:
        row, config = found
        guard(request, config, row)
        wanted = set(body.get("nodes") or [])
        targets = []
        for node in g.reachable_nodes(row.model or {}):
            if wanted and node["id"] not in wanted:
                continue
            host = str((node["ip"] or [""])[0]).split()[0] if node["ip"] else ""
            if host:
                targets.append((node["id"], host, int(node["access"][0]["port"])))
        timeout = max(0.2, float(config.get("check_timeout_ms") or 1500) / 1000)
        with ThreadPoolExecutor(max_workers=32) as pool:
            states = list(pool.map(lambda item: g.tcp_open(item[1], item[2], timeout), targets))
        return {"checked_at": datetime.now(UTC).isoformat(), "open": {item[0]: state for item, state in zip(targets, states, strict=True)}}

    @api.post("/connect")
    def connect(body: dict[str, Any], request: Request, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour),
                db: Session = Depends(get_db)) -> dict[str, Any]:
        row, config = found
        address = guard(request, config, row)
        key = g.secret_key()
        model = row.model or {}
        node = next((item for item in model.get("nodes") or [] if isinstance(item, dict) and item.get("id") == body.get("node")), None)
        if not node:
            raise HTTPException(404, f"Вузла {body.get('node')} немає в контурі {row.id}")
        options = [item for item in node.get("access") or [] if isinstance(item, dict) and item.get("type") in g.DEFAULT_PORT]
        index = int(body.get("index") or 0)
        if not 0 <= index < len(node.get("access") or []) or node["access"][index] not in options:
            raise HTTPException(400, "Вузол не має такого способу віддаленого доступу (поле access моделі контуру)")
        # 1.68.0: without credential in the model - the node's own password set from its panel (remote.<contour>.<node>.<type>)
        access = {**node["access"][index], "credential": g.credential_of(row.id, node["id"], node["access"][index])}
        read_only = not (bool(body.get("control")) and bool(config.get("allow_control")) and can(request, row, "remote.control"))
        # 1.104.3: the test connection of an administrator (roles of an invitation) only looks at the screen
        preview = getattr(getattr(request.state, "identity", None), "preview", None)
        if preview:
            read_only = True
        names = {access.get("credential"), access.get("user_secret")} - {None, ""}
        for name in names:                                # 1.106.0: only secrets of this contour, and the right to use them
            area, protected = secret_policy.secret_area(db, name)
            if area != f"contour:{row.id}":
                raise HTTPException(403, f"Секрет {name} належить іншій області ({area}): вузол контуру {row.id} "
                                         "може використовувати лише секрет цього контуру")
            secret_policy.require(getattr(request.state, "identity", None), area, "use", protected, name)
        secrets = secret_store.get_many(db, names)       # 1.67.0: from the secret store (OpenBao or the database)
        title = f"{node.get('name') or node['id']} · {access['type'].upper()}{' · перегляд' if read_only else ''}"
        session_id = uuid.uuid4().hex[:12]
        # the name of a connection is its identifier in Guacamole, which the browser encodes with btoa (Latin-1 only)
        name = g.connection_name(node["id"], access["type"], read_only)
        parameters = g.parameters(node, access, secrets, read_only, config)
        payload = {"username": f"aftertime-{session_id}", "expires": int((time.time() + 60) * 1000),
                   "connections": {name: {"protocol": access["type"], "parameters": parameters}}}
        url = guacamole_url() + "/api/tokens"
        try:
            response = httpx.post(url, data={"data": g.sign_and_encrypt(payload, key)}, timeout=10)
        except httpx.HTTPError as error:
            raise HTTPException(502, f"Guacamole недоступний ({url}): {type(error).__name__}") from error
        if response.status_code != 200:
            raise HTTPException(502, f"Guacamole не прийняв дані підключення: HTTP {response.status_code} "
                                     "(чи той самий GUACAMOLE_JSON_SECRET_KEY у Guacamole і в API?)")
        token = response.json().get("authToken")
        audit.record(db, "remote.connect", environment=row.id, object=node["id"], client=address,
                     actor=getattr(request.state, "actor", "") or "",
                     data={"name": node.get("name"), "ip": parameters["hostname"], "type": access["type"], "read_only": read_only,
                           **({"preview_invite": preview.get("invite")} if preview else {}),
                           "credential": "password" in parameters, "session": session_id})
        db.commit()
        return {"url": g.client_url(public_path(), name, token), "title": title, "read_only": read_only,
                "password_from_secret": "password" in parameters, "session": session_id}

    # ------------------------------------------------------------ 1.68.0: the password of a node from its panel

    def access_of(row: LabEnvironment, node_id: str, index: int) -> tuple[dict[str, Any], dict[str, Any]]:
        node = next((item for item in (row.model or {}).get("nodes") or [] if isinstance(item, dict) and item.get("id") == node_id), None)
        if not node:
            raise HTTPException(404, f"Вузла {node_id} немає в контурі {row.id} (збережіть контур, якщо вузол новий)")
        items = node.get("access") or []
        if not 0 <= index < len(items) or not isinstance(items[index], dict) or items[index].get("type") not in g.DEFAULT_PORT:
            raise HTTPException(400, "Вузол не має такого способу віддаленого доступу (поле access збереженої моделі контуру)")
        return node, items[index]

    def password_view(db: Session, row: LabEnvironment, node: dict[str, Any], access: dict[str, Any], index: int) -> dict[str, Any]:
        name = g.credential_of(row.id, node["id"], access)
        shared = [item.get("id") for item in (row.model or {}).get("nodes") or [] if isinstance(item, dict)
                  and any(isinstance(way, dict) and way.get("credential") == name for way in item.get("access") or [])]
        secret = db.get(LabSecret, name)
        return {"node": node["id"], "index": index, "type": access["type"], "credential": name, "own": not access.get("credential"),
                "shared_with": [item for item in shared if item != node["id"]], "set": secret is not None,
                "updated_at": secret.updated_at if secret else None, "store": secret_store.backend().title}

    def may_set(request: Request, row: LabEnvironment) -> None:
        if not can(request, row, "admin"):
            raise HTTPException(403, "Паролі віддаленого доступу задає адміністратор (право «admin»)")

    @api.get("/nodes/{node_id}/password")
    def password_state(node_id: str, index: int = 0, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour),
                       db: Session = Depends(get_db)) -> dict[str, Any]:
        row, _ = found
        node, access = access_of(row, node_id, index)
        return password_view(db, row, node, access, index)

    @api.put("/nodes/{node_id}/password")
    def set_password(node_id: str, body: dict[str, Any], request: Request, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour),
                     db: Session = Depends(get_db)) -> dict[str, Any]:
        """The value goes to the secret store (OpenBao), never back; the journal records who changed it, not the value."""
        row, config = found
        address = guard(request, config, row)
        may_set(request, row)
        index = int(body.get("index") or 0)
        node, access = access_of(row, node_id, index)
        value = str(body.get("password") or "")
        if not value:
            raise HTTPException(400, "Порожній пароль: щоб прибрати, натисніть «прибрати»")
        name = g.credential_of(row.id, node["id"], access)
        secret_policy.check(request, db, name, "change")   # 1.106.0: area and protection of the secret
        description = None if secret_store.exists(db, name) else f"Віддалений доступ {access['type'].upper()}: {node.get('name') or node['id']} ({row.id})"
        secret_store.put(db, name, value, description)
        audit.record(db, "remote.password", environment=row.id, object=node["id"], client=address,
                     actor=getattr(request.state, "actor", "") or "", data={"type": access["type"], "credential": name, "set": True})
        db.commit()
        return password_view(db, row, node, access, index)

    @api.delete("/nodes/{node_id}/password")
    def delete_password(node_id: str, request: Request, index: int = 0, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour),
                        db: Session = Depends(get_db)) -> dict[str, Any]:
        row, config = found
        address = guard(request, config, row)
        may_set(request, row)
        node, access = access_of(row, node_id, index)
        if not access.get("credential"):           # a shared secret of the model is removed only in «Контури → Секрети»
            name = g.own_credential(row.id, node["id"], access["type"])
            secret_policy.check(request, db, name, "change")   # 1.106.0
            if secret_store.delete(db, name):
                audit.record(db, "remote.password", environment=row.id, object=node["id"], client=address,
                             actor=getattr(request.state, "actor", "") or "", data={"type": access["type"], "credential": name, "set": False})
            db.commit()
        else:
            raise HTTPException(409, f"Спільний секрет {access['credential']} прибирається в «Контури → Секрети»")
        return password_view(db, row, node, access, index)

    @api.get("/log")
    def log(limit: int = 100, found: tuple[LabEnvironment, dict[str, Any]] = Depends(contour), db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        row, _ = found
        return [{"at": item["at"], "action": item["action"], "node": item["object"], "client": item["client"], "actor": item["actor"], **item["data"]}
                for item in audit.events(db, environment=row.id, action_prefix="remote.", limit=limit)]

    return api


MODULE = Module(
    id="remote",
    name="Віддалений доступ",
    version="0.3.1",
    description="Віддалене керування вузлами контуру (VNC, RDP, SSH) у вікні Aftertime через Apache Guacamole: вузли з полем access, "
                "згруповані за зонами й залами; перевірка порту; перегляд або керування; паролі - секрети Aftertime; журнал підключень.",
    permissions={"remote.view": "Переглядати екран вузлів контуру", "remote.control": "Керувати вузлами контуру (клавіатура й миша)"},
    settings=[
        {"key": "allow_control", "title": "Дозволити керування (клавіатура й миша)", "type": "boolean", "default": False,
         "help": "Вимкнено - лише перегляд. RDP до ПК з Windows-клієнтом викидає людину, що за ним працює"},
        {"key": "vnc_cursor", "title": "Курсор VNC", "type": "select", "default": "auto", "options": ["auto", "remote", "local"],
         "help": "auto: у перегляді remote (курсор малює сервер VNC), у керуванні local. UltraVNC залів курсор у картинку не вставляє"},
        {"key": "vnc_encodings", "title": "Кодування VNC", "type": "string", "default": "",
         "help": "Порожньо - як у Guacamole; список через пробіл"},
        {"key": "allowed_clients", "title": "Дозволені адреси браузерів", "type": "string", "default": "",
         "help": "IP або мережі через кому; порожньо - будь-хто, хто відкрив Aftertime (до входу користувачів 1.56.0)"},
        {"key": "check_timeout_ms", "title": "Очікування відповіді порту, мс", "type": "number", "default": 1500},
    ],
    router=router,
)
