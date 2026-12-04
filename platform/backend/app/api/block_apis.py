"""1.100.0: API of a block of a contour (Swagger / OpenAPI) - the methods of an integration, documented and callable.

A block (system, container, node) may describe its APIs in the model::

    "apis": [{"id": "consumer", "title": "API споживачів", "spec": "Architecture/…/api-consumer.yaml" | "https://…/openapi.json",
              "server": "https://dgw.bukovel.com/api/v1",
              "auth": {"type": "bearer" | "header" | "basic" | "none", "header": "API-Key", "secret": "<name of a secret>"}}]

The interface shows the specification in Swagger UI; «Try it out» goes through the proxy of this module, which adds the
credential from the secret store (OpenBao or the database) and sends the request to the ``server`` of the SAVED model
only. The browser never sees the token; every call is in the journal (method, path, status - no bodies, no values).
Calls and credentials need the right «admin» in the contour.
"""

from __future__ import annotations

import base64
import re
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app import secret_store
from app.auth import permissions, secret_policy
from app.db import get_db
from app.models import LabEnvironment, LabSecret
from app.services import audit

router = APIRouter(prefix="/api/v1/lab", tags=["block-apis"])
public_router = APIRouter(prefix="/api/v1/public", tags=["public-apis"])   # 1.102.0: published APIs, no login

COLLECTIONS = ("systems", "containers", "nodes", "people")
API_ID = re.compile(r"^[A-Za-z0-9_.-]{1,40}$")
SECRET_NAME = re.compile(r"^[A-Za-z0-9_.:-]{1,160}$")
HEADER = re.compile(r"^[A-Za-z0-9-]{1,60}$")
AUTH_TYPES = {"none", "bearer", "header", "basic"}
MAX_BODY = 10 * 1024 * 1024
TIMEOUT = 30.0
# what the browser may pass on to the API; credentials and cookies of Aftertime never leave it
PASS_HEADERS = {"accept", "content-type", "idempotency-key", "x-request-id", "accept-language", "if-match", "if-none-match"}
DROP_RESPONSE = {"set-cookie", "transfer-encoding", "content-encoding", "connection", "content-length", "keep-alive"}


def apis_of(item: dict[str, Any]) -> list[dict[str, Any]]:
    return [api for api in item.get("apis") or [] if isinstance(api, dict)]


def problems(model: dict[str, Any]) -> list[str]:
    """Checks of the APIs of the blocks for saving the model."""
    found: list[str] = []
    for collection in COLLECTIONS:
        for item in model.get(collection) or []:
            if not isinstance(item, dict):
                continue
            seen: set[str] = set()
            where = item.get("name") or item.get("id") or "?"
            for api in apis_of(item):
                name = str(api.get("id") or "")
                if not API_ID.match(name):
                    found.append(f"{where}: API «{api.get('title') or name}» - id латиницею, цифрами, «_», «-», «.»")
                if name in seen:
                    found.append(f"{where}: API з id {name} двічі")
                seen.add(name)
                if not str(api.get("spec") or "").strip():
                    found.append(f"{where}: API {name} - потрібна специфікація (файл vault .yaml/.json або посилання)")
                server = str(api.get("server") or "").strip()
                if server and not re.match(r"^https?://[^\s/]+", server, re.I):
                    found.append(f"{where}: API {name} - адреса сервера має починатися з http(s)://")
                auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
                kind = str(auth.get("type") or "none")
                if kind not in AUTH_TYPES:
                    found.append(f"{where}: API {name} - вхід: {', '.join(sorted(AUTH_TYPES))}")
                if kind == "header" and not HEADER.match(str(auth.get("header") or "")):
                    found.append(f"{where}: API {name} - назва заголовка ключа (напр. API-Key)")
                ca = str(api.get("ca") or "")
                if ca and (re.match(r"^[a-z]+:", ca, re.I) or not re.search(r"\.(crt|pem|cer)$", ca, re.I)):
                    found.append(f"{where}: API {name} - сертифікат центру (CA): шлях у «Документації» до .crt/.pem")
                secret = str(auth.get("secret") or "")
                if secret and not SECRET_NAME.match(secret):
                    found.append(f"{where}: API {name} - у полі секрету має бути НАЗВА секрету, а не значення")
    return found


def _allowed(request: Request, row: LabEnvironment, permission: str) -> bool:
    identity = getattr(request.state, "identity", None)
    return identity is None or permissions.allowed_in_contour(row.model or {}, permission, identity.roles)


def _api(db: Session, environment_id: str, element_id: str, api_id: str) -> tuple[LabEnvironment, dict[str, Any], dict[str, Any]]:
    row = db.get(LabEnvironment, environment_id)
    if row is None:
        raise HTTPException(404, f"Контуру {environment_id} немає")
    item = next((element for collection in COLLECTIONS for element in (row.model or {}).get(collection) or []
                 if isinstance(element, dict) and element.get("id") == element_id), None)
    if item is None:
        raise HTTPException(404, f"Блока {element_id} немає в збереженому контурі (збережіть контур)")
    api = next((entry for entry in apis_of(item) if entry.get("id") == api_id), None)
    if api is None:
        raise HTTPException(404, f"У блока {element_id} немає API {api_id} (збережіть контур)")
    return row, item, api


def _secret_name(environment_id: str, element_id: str, api: dict[str, Any]) -> tuple[str, bool]:
    """The name of the credential: a shared secret named in the model, or the API's own ``api.<contour>.<block>.<id>``."""
    auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
    shared = str(auth.get("secret") or "").strip()
    return (shared, False) if shared else (f"api.{environment_id}.{element_id}.{api.get('id')}", True)


def _view(db: Session, request: Request, row: LabEnvironment, environment_id: str, element_id: str, api: dict[str, Any]) -> dict[str, Any]:
    name, own = _secret_name(environment_id, element_id, api)
    auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
    secret = db.get(LabSecret, name)
    return {"id": api.get("id"), "title": api.get("title") or api.get("id"), "spec": api.get("spec"), "server": api.get("server") or "",
            "auth": {"type": auth.get("type") or "none", "header": auth.get("header") or ""}, "credential": name, "own": own,
            "set": secret is not None, "updated_at": secret.updated_at if secret else None, "store": secret_store.backend().title,
            "can_call": _allowed(request, row, "admin"), "can_set": _allowed(request, row, "admin"),
            "proxy": f"/api/v1/lab/environments/{environment_id}/elements/{element_id}/apis/{api.get('id')}/proxy",
            "publication": _publication_view(db, environment_id, element_id, str(api.get("id")))}


def _actor(request: Request) -> str:
    return getattr(request.state, "actor", "") or ""


def _client(request: Request) -> str:
    return request.client.host if request.client else ""


@router.get("/environments/{environment_id}/elements/{element_id}/apis/{api_id}")
def api_state(environment_id: str, element_id: str, api_id: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row, _, api = _api(db, environment_id, element_id, api_id)
    return _view(db, request, row, environment_id, element_id, api)


@router.put("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/secret")
def api_secret_set(environment_id: str, element_id: str, api_id: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    """The token / key / «login:password» of the API goes to the secret store and never comes back."""
    row, item, api = _api(db, environment_id, element_id, api_id)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Ключі API задає адміністратор (право «admin»)")
    value = str(body.get("value") or "")
    if not value:
        raise HTTPException(400, "Порожнє значення: щоб прибрати, натисніть «🗑»")
    name, _ = _secret_name(environment_id, element_id, api)
    secret_policy.check(request, db, name, "change")   # 1.106.0
    secret_store.put(db, name, value, None if secret_store.exists(db, name) else f"{item.get('name') or element_id}: API {api_id} ({environment_id})")
    audit.record(db, "secret.set", environment=environment_id, object=element_id, actor=_actor(request), client=_client(request),
                 data={"api": api_id, "credential": name})
    db.commit()
    return _view(db, request, row, environment_id, element_id, api)


@router.delete("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/secret")
def api_secret_delete(environment_id: str, element_id: str, api_id: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row, _, api = _api(db, environment_id, element_id, api_id)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Ключі API прибирає адміністратор (право «admin»)")
    name, own = _secret_name(environment_id, element_id, api)
    secret_policy.check(request, db, name, "change")   # 1.106.0
    if not own:
        raise HTTPException(409, f"Спільний секрет {name} прибирається там, де його задано («Контури → Секрети» чи параметр блока)")
    if secret_store.delete(db, name):
        audit.record(db, "secret.delete", environment=environment_id, object=element_id, actor=_actor(request), client=_client(request),
                     data={"api": api_id, "credential": name})
    db.commit()
    return _view(db, request, row, environment_id, element_id, api)


@router.get("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/spec")
def api_spec(environment_id: str, element_id: str, api_id: str, db: Session = Depends(get_db)) -> Response:
    """A specification given by a link (public sites only; a file of the vault is read through «Документація»)."""
    from app.plugins.builtin.vault import mirror

    _, _, api = _api(db, environment_id, element_id, api_id)
    spec = str(api.get("spec") or "")
    if not re.match(r"^https?://", spec, re.I):
        raise HTTPException(400, "Специфікація - файл vault: її віддає «Документація» (/plugins/vault/file)")
    try:
        _, body, kind = mirror.fetch(spec)
    except mirror.CopyError as error:
        raise HTTPException(502, f"Специфікацію не отримано: {error}") from error
    return Response(content=body, media_type="application/json" if "json" in kind else "text/yaml; charset=utf-8",
                    headers={"Cache-Control": "no-store"})


def _target(api: dict[str, Any], path: str, query: str) -> str:
    server = str(api.get("server") or "").strip().rstrip("/")
    if not server:
        raise HTTPException(409, "У API не задано адресу сервера («server») - виклики неможливі")
    clean = "/".join(part for part in path.split("/") if part not in ("", ".", ".."))
    if re.match(r"^[a-z][a-z0-9+.-]*:", clean, re.I):
        raise HTTPException(400, "Шлях методу, а не адреса")
    url = f"{server}/{clean}" if clean else server
    if urlparse(url).netloc != urlparse(server).netloc:
        raise HTTPException(400, "Запит поза сервером API")
    return url + (f"?{query}" if query else "")


def _check_use(request: Request, db: Session, environment_id: str, element_id: str, api: dict[str, Any]) -> None:
    """1.106.0: the key of a call must belong to this contour (a shared secret of the stand or of another contour cannot
    be sent to the server of this block - otherwise a contour administrator could send any secret to any server) and the
    caller must be allowed to use it."""
    auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
    if str(auth.get("type") or "none") == "none":
        return
    name, _ = _secret_name(environment_id, element_id, api)
    area, protected = secret_policy.secret_area(db, name)
    if area != f"contour:{environment_id}":
        raise HTTPException(403, f"Ключ {name} належить іншій області ({area}): API блока контуру {environment_id} "
                                 "може використовувати лише секрет цього контуру")
    secret_policy.require(getattr(request.state, "identity", None), area, "use", protected, name)


def _credential_headers(db: Session, environment_id: str, element_id: str, api: dict[str, Any]) -> dict[str, str]:
    auth = api.get("auth") if isinstance(api.get("auth"), dict) else {}
    kind = str(auth.get("type") or "none")
    if kind == "none":
        return {}
    name, _ = _secret_name(environment_id, element_id, api)
    value = secret_store.get(db, name)
    if not value:
        raise HTTPException(409, f"Ключ API не задано (секрет {name}): задайте його у вікні API блока")
    if kind == "bearer":
        return {"Authorization": f"Bearer {value}"}
    if kind == "basic":
        return {"Authorization": "Basic " + base64.b64encode(value.encode("utf-8")).decode("ascii")}
    return {str(auth.get("header")): value}


def _verify(db: Session, api: dict[str, Any]) -> Any:
    """1.102.0: a server with a certificate of its own center (APISIX DEV): the CA from the vault, else the system ones."""
    import ssl

    ca = str(api.get("ca") or "").strip()
    if not ca:
        return True
    context = ssl.create_default_context()
    context.load_verify_locations(cadata=_vault_file(db, ca, (".crt", ".pem", ".cer"), "Сертифікат центру").read_text(encoding="ascii", errors="replace"))
    return context


@router.api_route("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/proxy/{path:path}",
                  methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
async def api_proxy(environment_id: str, element_id: str, api_id: str, path: str, request: Request, db: Session = Depends(get_db)) -> Response:
    """A call of a method from Swagger UI: to the server of the saved model, with the credential of the secret store."""
    row, _, api = _api(db, environment_id, element_id, api_id)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Виклик методів API - право «admin» у контурі")
    _check_use(request, db, environment_id, element_id, api)
    url = _target(api, path, request.url.query)
    body = await request.body()
    if len(body) > MAX_BODY:
        raise HTTPException(413, "Тіло запиту більше 10 МБ")
    headers = {key: value for key, value in request.headers.items() if key.lower() in PASS_HEADERS}
    headers.update(_credential_headers(db, environment_id, element_id, api))
    headers["User-Agent"] = "Aftertime-API/1.100"
    status, content, answer_headers, problem = 0, b"", {}, ""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=False, verify=_verify(db, api)) as client:
            answer = await client.request(request.method, url, content=body or None, headers=headers)
        status, content = answer.status_code, answer.content[:MAX_BODY]
        answer_headers = {key: value for key, value in answer.headers.items() if key.lower() not in DROP_RESPONSE}
    except httpx.HTTPError as error:
        problem = f"{type(error).__name__}: {error}"[:300]
    audit.record(db, "api.call", environment=environment_id, object=element_id, actor=_actor(request), client=_client(request),
                 data={"api": api_id, "method": request.method, "path": "/" + path.lstrip("/"), "status": status, "error": problem})
    db.commit()
    if problem:
        raise HTTPException(502, f"Сервер API недоступний ({problem})")
    answer_headers["Cache-Control"] = "no-store"
    answer_headers["X-Aftertime-Target"] = urlparse(url).netloc
    return Response(content=content, status_code=status, headers=answer_headers)


# ---------------------------------------------------------------- 1.102.0: publication by a link (no login, no secrets)
#
# «Опублікувати» keeps a SNAPSHOT of the specification (read on the server from the vault or the link) under a random
# token: anyone with the link reads the documentation of the methods. The snapshot has the server of the API and the
# security schemes of the specification (a reader signs in with his OWN key in «Authorize») - never the key of the
# secret store, never the proxy of Aftertime, never the name of the secret. «Оновити публікацію» takes a fresh snapshot
# under the same link; «Нове посилання» revokes the old link; «Зняти з публікації» removes it.

PUBLICATIONS = "block-api-publications"
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,64}$")


def _publications(db: Session) -> tuple[Any, dict[str, Any]]:
    from app.models import CenterSnapshot

    row = db.get(CenterSnapshot, PUBLICATIONS)
    return row, dict((row.data or {}) if row else {})


def _save_publications(db: Session, row: Any, data: dict[str, Any]) -> None:
    from app.models import CenterSnapshot

    if row is None:
        db.add(CenterSnapshot(id=PUBLICATIONS, data=data))
    else:
        row.data = data


def _find_publication(data: dict[str, Any], environment_id: str, element_id: str, api_id: str) -> tuple[str, dict[str, Any]] | tuple[None, None]:
    for token, item in data.items():
        if item.get("environment") == environment_id and item.get("element") == element_id and item.get("api") == api_id:
            return token, item
    return None, None


def _public_url(token: str) -> str:
    import os

    base = os.environ.get("AFTERTIME_PUBLIC_URL", "").rstrip("/")
    return f"{base}/swagger/?p={token}"


def _publication_view(db: Session, environment_id: str, element_id: str, api_id: str) -> dict[str, Any] | None:
    _, data = _publications(db)
    token, item = _find_publication(data, environment_id, element_id, api_id)
    if not token:
        return None
    return {"token": token, "url": _public_url(token), "path": f"/swagger/?p={token}", "published_at": item.get("published_at"),
            "by": item.get("by"), "methods": item.get("methods", 0)}


def _vault_file(db: Session, path: str, suffixes: tuple[str, ...], what: str) -> Any:
    """A file of the vault of «Документація» (its setting «root»), only inside it and only of the given kinds."""
    from pathlib import Path, PurePosixPath

    from app.models import CenterSnapshot
    from app.plugins import STATE_PREFIX

    state = db.get(CenterSnapshot, STATE_PREFIX + "vault")
    configured = ((state.data or {}).get("settings") or {}).get("root") if state else None
    root = Path(str(configured or "/vault"))     # 1.102.2: an unset setting is the default folder, not «None»
    rel = PurePosixPath(str(path).replace("\\", "/"))
    if rel.is_absolute() or ".." in rel.parts or rel.suffix.lower() not in suffixes:
        raise HTTPException(400, f"{what} - файл {'/'.join(suffixes)} у «Документації»")
    full = (root / rel).resolve()
    if not full.is_relative_to(root.resolve()) or not full.is_file():
        raise HTTPException(404, f"Файлу {path} немає")
    return full


def _read_spec(db: Session, api: dict[str, Any]) -> dict[str, Any]:
    """The specification of an API as an object: a file of the vault (setting «root» of «Документація») or a public link."""
    import json
    from pathlib import Path, PurePosixPath

    import yaml

    from app.plugins import STATE_PREFIX
    from app.models import CenterSnapshot

    spec = str(api.get("spec") or "").strip()
    if re.match(r"^https?://", spec, re.I):
        from app.plugins.builtin.vault import mirror

        try:
            _, body, _ = mirror.fetch(spec)
        except mirror.CopyError as error:
            raise HTTPException(502, f"Специфікацію не отримано: {error}") from error
        text = body.decode("utf-8", errors="replace")
    else:
        text = _vault_file(db, spec, (".yaml", ".yml", ".json"), "Специфікація").read_text(encoding="utf-8", errors="replace")
    try:
        document = json.loads(text) if text.lstrip().startswith("{") else yaml.safe_load(text)
    except (ValueError, yaml.YAMLError) as error:
        raise HTTPException(422, f"Специфікація не читається: {type(error).__name__}") from error
    if not isinstance(document, dict) or not (document.get("openapi") or document.get("swagger")):
        raise HTTPException(422, "Це не специфікація OpenAPI/Swagger")
    return document


def _public_document(document: dict[str, Any], api: dict[str, Any], block: dict[str, Any], published_at: str) -> dict[str, Any]:
    """What a reader without a login gets: the methods, the server of the API, a note - nothing of the secret store."""
    servers = [item for item in document.get("servers") or [] if isinstance(item, dict) and str(item.get("url") or "").startswith("http")]
    server = str(api.get("server") or "").strip()
    if server and not any(str(item.get("url")).rstrip("/") == server.rstrip("/") for item in servers):
        servers.insert(0, {"url": server, "description": "Сервер API"})
    info = dict(document.get("info") or {})
    note = (f"**Опубліковано з Aftertime {published_at[:10]}** (блок «{block.get('name') or block.get('id')}»). Ключі доступу "
            "не публікуються: щоб виконати метод, увійдіть своїм ключем («Authorize»); сервер має дозволити запити з браузера.")
    info["description"] = f"{note}\n\n{info.get('description') or ''}"
    return {**document, "info": info, "servers": servers or [{"url": "/", "description": "сервер не задано"}]}


def _methods(document: dict[str, Any]) -> int:
    verbs = {"get", "post", "put", "patch", "delete", "head", "options"}
    return sum(1 for item in (document.get("paths") or {}).values() if isinstance(item, dict) for verb in item if verb in verbs)


@router.post("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/publish")
def api_publish(environment_id: str, element_id: str, api_id: str, request: Request, body: dict[str, Any] | None = None,
                db: Session = Depends(get_db)) -> dict[str, Any]:
    """Publish (or republish - a fresh snapshot under the same link); ``{"new_link": true}`` - a new link, the old one stops."""
    import secrets as _secrets
    from datetime import UTC, datetime

    row, item, api = _api(db, environment_id, element_id, api_id)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Публікує API адміністратор (право «admin»)")
    document = _read_spec(db, api)
    published_at = datetime.now(UTC).replace(microsecond=0).isoformat()
    snapshot = _public_document(document, api, item, published_at)
    store, data = _publications(db)
    token, old = _find_publication(data, environment_id, element_id, api_id)
    if token and (body or {}).get("new_link"):
        data.pop(token)
        token = None
    token = token or _secrets.token_urlsafe(24)
    data[token] = {"environment": environment_id, "element": element_id, "api": api_id, "title": api.get("title") or api_id,
                   "block": item.get("name") or element_id, "contour": row.title, "published_at": published_at,
                   "first_published_at": (old or {}).get("first_published_at") or published_at, "by": _actor(request),
                   "methods": _methods(snapshot), "spec": snapshot}
    _save_publications(db, store, data)
    audit.record(db, "api.publish", environment=environment_id, object=element_id, actor=_actor(request), client=_client(request),
                 data={"api": api_id, "republish": bool(old) and not (body or {}).get("new_link"), "new_link": bool((body or {}).get("new_link"))})
    db.commit()
    return _view(db, request, row, environment_id, element_id, api)


@router.delete("/environments/{environment_id}/elements/{element_id}/apis/{api_id}/publish")
def api_unpublish(environment_id: str, element_id: str, api_id: str, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    row, _, api = _api(db, environment_id, element_id, api_id)
    if not _allowed(request, row, "admin"):
        raise HTTPException(403, "Знімає публікацію адміністратор (право «admin»)")
    store, data = _publications(db)
    token, _ = _find_publication(data, environment_id, element_id, api_id)
    if token:
        data.pop(token)
        _save_publications(db, store, data)
        audit.record(db, "api.unpublish", environment=environment_id, object=element_id, actor=_actor(request), client=_client(request),
                     data={"api": api_id})
        db.commit()
    return _view(db, request, row, environment_id, element_id, api)


@router.get("/api-publications")
def publications_list(request: Request, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """Every published API (for the list in the interface): where, when, by whom - the link only to those who may see it.
    1.106.0: the link (it opens the page without a sign-in) only for an administrator of the contour of the publication."""
    _, data = _publications(db)
    rows: list[dict[str, Any]] = []
    for token, item in data.items():
        contour = db.get(LabEnvironment, str(item.get("environment") or ""))
        view = {key: value for key, value in item.items() if key != "spec"}
        if contour is not None and _allowed(request, contour, "admin"):
            view |= {"url": _public_url(token), "path": f"/swagger/?p={token}"}
        rows.append(view)
    return sorted(rows, key=lambda item: str(item.get("published_at")), reverse=True)


@public_router.get("/apis/{token}")
def public_api(token: str, db: Session = Depends(get_db)) -> Response:
    """The published specification by its link - no login; an unknown or revoked link is 404."""
    import json

    if not TOKEN.match(token):
        raise HTTPException(404, "Публікації немає")
    _, data = _publications(db)
    item = data.get(token)
    if not item:
        raise HTTPException(404, "Публікації немає або її знято")
    answer = {"title": item.get("title"), "block": item.get("block"), "contour": item.get("contour"),
              "published_at": item.get("published_at"), "spec": item.get("spec")}
    return Response(content=json.dumps(answer, ensure_ascii=False), media_type="application/json",
                    headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer"})
