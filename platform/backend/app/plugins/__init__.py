"""Plugins of Aftertime (1.9.0, developer interface; see docs/developer-portal.md).

A plugin is a folder with ``plugin.json`` (Obsidian-like manifest) and, optionally, a Python module that gives an
``APIRouter`` mounted under ``/api/v1/plugins/<id>``. Its interface views are registered in the frontend under the
same id. State (enabled, settings) lives in ``center_snapshots`` (key ``plugin-<id>``), secrets in ``lab_secrets``
(``plugin.<id>.<key>``): no migration. Secret values are never returned by the API.
"""

from __future__ import annotations

import importlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CenterSnapshot, LabSecret

BUILTIN_DIR = Path(__file__).parent / "builtin"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")
SETTING_TYPES = {"string", "number", "boolean", "secret", "text"}
REQUIRED = ("id", "name", "version", "minAppVersion", "description", "author")
STATE_PREFIX = "plugin-"
SECRET_PREFIX = "plugin."


def _semver(value: str) -> tuple[int, int, int]:
    major, minor, patch = (int(part) for part in value.split("."))
    return major, minor, patch


def validate_manifest(data: Any, app_version: str) -> list[str]:
    """Problems of a manifest; an empty list means the plugin can be loaded."""
    if not isinstance(data, dict):
        return ["plugin.json має бути об'єктом"]
    errors = [f"немає поля «{key}»" for key in REQUIRED if not str(data.get(key) or "").strip()]
    if errors:
        return errors
    if not ID_RE.match(str(data["id"])):
        errors.append("id: малі латинські літери, цифри й «-», до 32 символів")
    for key in ("version", "minAppVersion"):
        if not SEMVER_RE.match(str(data[key])):
            errors.append(f"{key}: потрібна версія x.y.z")
    if not errors and _semver(str(data["minAppVersion"])) > _semver(app_version):
        errors.append(f"потрібен Aftertime {data['minAppVersion']} або новіший (зараз {app_version})")
    keys: set[str] = set()
    for item in data.get("settings") or []:
        if not isinstance(item, dict) or not re.match(r"^[a-z][a-z0-9_]{0,39}$", str(item.get("key") or "")):
            errors.append("settings: кожне поле має key (a-z, 0-9, _)")
            continue
        if item.get("type", "string") not in SETTING_TYPES:
            errors.append(f"settings.{item['key']}: тип - один з {', '.join(sorted(SETTING_TYPES))}")
        if item["key"] in keys:
            errors.append(f"settings.{item['key']}: повторюється")
        keys.add(item["key"])
    view_ids = [str((item or {}).get("id") or "") for item in data.get("views") or []]
    if any(not re.match(r"^[a-z][a-z0-9-]{0,39}$", view) for view in view_ids) or len(set(view_ids)) != len(view_ids):
        errors.append("views: кожне подання має унікальний id")
    if data.get("backend") is not None and not re.match(r"^[a-z_][a-z0-9_]*$", str(data["backend"])):
        errors.append("backend: ім'я модуля Python у теці плагіна")
    return errors


@dataclass
class Plugin:
    folder: Path
    manifest: dict[str, Any]
    errors: list[str] = field(default_factory=list)
    router: APIRouter | None = None

    @property
    def id(self) -> str:
        return str(self.manifest.get("id") or self.folder.name)

    def defaults(self) -> dict[str, Any]:
        return {item["key"]: item.get("default") for item in self.manifest.get("settings") or []
                if item.get("type", "string") != "secret"}

    def secret_keys(self) -> list[str]:
        return [item["key"] for item in self.manifest.get("settings") or [] if item.get("type") == "secret"]


class PluginContext:
    """What a plugin backend gets: its settings, its secrets and a dependency that rejects calls while disabled."""

    def __init__(self, plugin: Plugin):
        self.plugin = plugin
        self.id = plugin.id

    def state(self, db: Session) -> dict[str, Any]:
        return _state(db, self.plugin)

    def settings(self, db: Session) -> dict[str, Any]:
        return {**self.plugin.defaults(), **(self.state(db).get("settings") or {})}

    def secret(self, db: Session, key: str) -> str:
        row = db.get(LabSecret, f"{SECRET_PREFIX}{self.id}.{key}")
        return row.value if row else ""

    @property
    def require_enabled(self) -> Callable[..., None]:
        plugin = self.plugin

        def dependency(db: Session = Depends(get_db)) -> None:
            if not _state(db, plugin).get("enabled"):
                raise HTTPException(409, f"Плагін «{plugin.manifest.get('name', plugin.id)}» вимкнений")

        return dependency


def _state(db: Session, plugin: Plugin) -> dict[str, Any]:
    row = db.get(CenterSnapshot, STATE_PREFIX + plugin.id)
    if row is None:
        return {"enabled": bool(plugin.manifest.get("enabledByDefault")), "settings": {}}
    return dict(row.data or {})


def _save_state(db: Session, plugin: Plugin, data: dict[str, Any]) -> None:
    row = db.get(CenterSnapshot, STATE_PREFIX + plugin.id)
    if row is None:
        row = CenterSnapshot(id=STATE_PREFIX + plugin.id, data=data)
        db.add(row)
    else:
        row.data = data
    db.commit()


def discover(app_version: str, roots: list[Path] | None = None) -> list[Plugin]:
    """Plugins found in the folders; one with a bad manifest or backend stays in the list with its errors."""
    found: list[Plugin] = []
    for root in roots or [BUILTIN_DIR]:
        if not root.is_dir():
            continue
        for folder in sorted(path for path in root.iterdir() if (path / "plugin.json").is_file()):
            try:
                manifest = json.loads((folder / "plugin.json").read_text(encoding="utf-8"))
            except (OSError, ValueError) as error:
                found.append(Plugin(folder, {"id": folder.name, "name": folder.name}, [f"plugin.json: {error}"]))
                continue
            plugin = Plugin(folder, manifest if isinstance(manifest, dict) else {}, validate_manifest(manifest, app_version))
            if any(item.id == plugin.id and not item.errors for item in found):
                plugin.errors.append(f"id «{plugin.id}» уже зайнятий іншим плагіном")
            found.append(plugin)
    return found


def _load_backend(plugin: Plugin) -> None:
    module_name = plugin.manifest.get("backend")
    if plugin.errors or not module_name:
        return
    package = ".".join(plugin.folder.relative_to(Path(__file__).parent.parent.parent).parts)
    try:
        module = importlib.import_module(f"{package}.{module_name}")
        router = module.router(PluginContext(plugin))
    except Exception as error:  # a broken plugin must not stop the API
        plugin.errors.append(f"backend: {type(error).__name__}: {error}")
        return
    if not isinstance(router, APIRouter):
        plugin.errors.append("backend: router(ctx) має повернути APIRouter")
        return
    plugin.router = router


class Registry:
    def __init__(self) -> None:
        self.plugins: list[Plugin] = []

    def get(self, plugin_id: str) -> Plugin:
        for plugin in self.plugins:
            if plugin.id == plugin_id and not plugin.errors:
                return plugin
        raise HTTPException(404, "Плагін не знайдено")

    def view(self, db: Session, plugin: Plugin) -> dict[str, Any]:
        manifest = plugin.manifest
        state = _state(db, plugin) if not plugin.errors else {}
        settings = {**plugin.defaults(), **(state.get("settings") or {})}
        secrets = {key: bool(db.get(LabSecret, f"{SECRET_PREFIX}{plugin.id}.{key}")) for key in plugin.secret_keys()}
        return {
            "id": plugin.id,
            "name": manifest.get("name", plugin.id),
            "version": manifest.get("version"),
            "minAppVersion": manifest.get("minAppVersion"),
            "description": manifest.get("description", ""),
            "author": manifest.get("author", ""),
            "views": manifest.get("views") or [],
            "settings_schema": manifest.get("settings") or [],
            "settings": settings,
            "secrets": secrets,
            "enabled": bool(state.get("enabled")) and not plugin.errors,
            "has_backend": plugin.router is not None,
            "errors": plugin.errors,
        }


registry = Registry()
router = APIRouter(prefix="/api/v1/plugins", tags=["plugins"])


@router.get("")
def list_plugins(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return [registry.view(db, plugin) for plugin in registry.plugins]


@router.put("/{plugin_id}")
def set_enabled(plugin_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    plugin = registry.get(plugin_id)
    state = _state(db, plugin)
    state["enabled"] = bool(body.get("enabled"))
    _save_state(db, plugin, state)
    return registry.view(db, plugin)


def _coerce(item: dict[str, Any], value: Any) -> Any:
    kind = item.get("type", "string")
    if value is None or value == "":
        return item.get("default") if kind != "string" and kind != "text" else ""
    if kind == "number":
        try:
            return float(value) if "." in str(value) else int(value)
        except ValueError:
            raise HTTPException(422, f"«{item.get('title', item['key'])}»: потрібне число") from None
    if kind == "boolean":
        return value in (True, "true", "1", 1, "on")
    return str(value)[:4000]


@router.put("/{plugin_id}/settings")
def save_settings(plugin_id: str, body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    """Saves settings; a secret left empty keeps its value, ``null`` removes it."""
    plugin = registry.get(plugin_id)
    values = body.get("values") or {}
    if not isinstance(values, dict):
        raise HTTPException(422, "values: об'єкт")
    schema = {item["key"]: item for item in plugin.manifest.get("settings") or []}
    unknown = sorted(set(values) - set(schema))
    if unknown:
        raise HTTPException(422, f"Невідомі налаштування: {', '.join(unknown)}")
    state = _state(db, plugin)
    settings = dict(state.get("settings") or {})
    for key, value in values.items():
        item = schema[key]
        if item.get("type") == "secret":
            name = f"{SECRET_PREFIX}{plugin.id}.{key}"
            row = db.get(LabSecret, name)
            if value is None:
                if row:
                    db.delete(row)
            elif str(value).strip():
                if row:
                    row.value = str(value).strip()
                else:
                    db.add(LabSecret(name=name, value=str(value).strip(),
                                     description=f"Плагін {plugin.manifest.get('name', plugin.id)}: {item.get('title', key)}"))
            continue
        settings[key] = _coerce(item, value)
    state["settings"] = settings
    _save_state(db, plugin, state)
    return registry.view(db, plugin)


def install(app: FastAPI, app_version: str, roots: list[Path] | None = None) -> None:
    """Finds the plugins, loads their backends and mounts the core API and every plugin router."""
    registry.plugins = discover(app_version, roots)
    for plugin in registry.plugins:
        _load_backend(plugin)
    app.include_router(router)
    for plugin in registry.plugins:
        if plugin.router is not None:
            ctx = PluginContext(plugin)
            app.include_router(plugin.router, prefix=f"/api/v1/plugins/{plugin.id}",
                               dependencies=[Depends(ctx.require_enabled)], tags=[f"plugin:{plugin.id}"])
