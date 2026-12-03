"""Modules of Aftertime (1.55.0): parts of the core that a contour switches on.

A module is not a plugin. A plugin (``app/plugins``) is an optional extension of the «Розробка» section with one global
on/off switch and its settings in a snapshot. A module is part of the core: it is always loaded, may own tables and
migrations, declares the permissions it checks (for the roles of 1.56.0) and is switched on and set up **per contour**,
in the model of the contour (``model.modules.<id>``) - the same versioned model the diagrams and the API tests use.

Boundaries: a module talks to the core through services (contours - ``environment_of``, secrets - ``app.secret_store`` (1.67.0), the
journal - ``app.services.audit``) and never imports another module. Its routes live under the contour:
``/api/v1/lab/environments/{environment_id}/modules/<id>/...``; while the module is off for that contour they answer 409.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import LabEnvironment

SETTING_TYPES = {"boolean", "string", "number", "select"}


@dataclass
class Module:
    id: str
    name: str
    version: str
    description: str
    permissions: dict[str, str] = field(default_factory=dict)     # permission -> what it allows
    settings: list[dict[str, Any]] = field(default_factory=list)   # per contour: {key, title, type, default, options?, help?}
    router: Callable[[Module], APIRouter] | None = None

    def defaults(self) -> dict[str, Any]:
        return {"enabled": False, **{item["key"]: item.get("default") for item in self.settings}}

    def config(self, model: dict[str, Any] | None) -> dict[str, Any]:
        """The settings of the module in a contour: defaults, then what the model says."""
        own = ((model or {}).get("modules") or {}).get(self.id)
        return {**self.defaults(), **(own if isinstance(own, dict) else {})}

    def info(self) -> dict[str, Any]:
        return {"id": self.id, "name": self.name, "version": self.version, "description": self.description,
                "permissions": self.permissions, "settings": self.settings}


def environment_of(db: Session, environment_id: str) -> LabEnvironment:
    row = db.get(LabEnvironment, environment_id)
    if not row:
        raise HTTPException(404, f"Контур {environment_id} не знайдено")
    return row


def _registry() -> list[Module]:
    from app.modules.remote import MODULE as remote

    return [remote]


MODULES: dict[str, Module] = {}


def modules() -> dict[str, Module]:
    if not MODULES:
        MODULES.update({module.id: module for module in _registry()})
    return MODULES


def enabled_in(module: Module) -> Callable[..., tuple[LabEnvironment, dict[str, Any]]]:
    """FastAPI dependency: the contour of the request and the settings of the module there; 409 while it is off."""

    def dependency(environment_id: str, db: Session = Depends(get_db)) -> tuple[LabEnvironment, dict[str, Any]]:
        row = environment_of(db, environment_id)
        config = module.config(row.model)
        if not config.get("enabled"):
            raise HTTPException(409, f"Модуль «{module.name}» не ввімкнено для контуру {row.title} "
                                     "(Контури → Редагувати → Модулі)")
        return row, config

    return dependency


def validate(model: dict[str, Any]) -> list[str]:
    """Problems of ``model.modules``: unknown modules, wrong types of settings."""
    data = (model or {}).get("modules")
    if data is None:
        return []
    if not isinstance(data, dict):
        return ["modules: об'єкт {id модуля: налаштування}"]
    errors: list[str] = []
    known = modules()
    for module_id, values in data.items():
        module = known.get(module_id)
        if not module:
            errors.append(f"modules.{module_id}: немає такого модуля (є: {', '.join(known)})")
            continue
        if not isinstance(values, dict):
            errors.append(f"modules.{module_id}: об'єкт налаштувань")
            continue
        fields = {item["key"]: item for item in module.settings}
        for key, value in values.items():
            if key == "enabled":
                if not isinstance(value, bool):
                    errors.append(f"modules.{module_id}.enabled: true або false")
                continue
            field_ = fields.get(key)
            if not field_:
                errors.append(f"modules.{module_id}.{key}: немає такого налаштування")
            elif field_["type"] == "boolean" and not isinstance(value, bool):
                errors.append(f"modules.{module_id}.{key}: true або false")
            elif field_["type"] == "number" and (isinstance(value, bool) or not isinstance(value, int | float)):
                errors.append(f"modules.{module_id}.{key}: число")
            elif field_["type"] in ("string", "select") and not isinstance(value, str):
                errors.append(f"modules.{module_id}.{key}: рядок")
            elif field_["type"] == "select" and value not in field_.get("options", []):
                errors.append(f"modules.{module_id}.{key}: одне з {', '.join(field_.get('options', []))}")
    return errors


def install(app: FastAPI) -> None:
    """Routes of every module under its contour, and the list of the modules."""
    for module in modules().values():
        assert set(item["type"] for item in module.settings) <= SETTING_TYPES, module.id
        if module.router:
            app.include_router(module.router(module), prefix=f"/api/v1/lab/environments/{{environment_id}}/modules/{module.id}",
                               tags=[f"module:{module.id}"])
    api = APIRouter(prefix="/api/v1/lab", tags=["modules"])

    @api.get("/modules")
    def list_modules() -> list[dict[str, Any]]:
        return [module.info() for module in modules().values()]

    @api.get("/environments/{environment_id}/modules")
    def contour_modules(environment_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        row = environment_of(db, environment_id)
        return [{**module.info(), "config": module.config(row.model)} for module in modules().values()]

    app.include_router(api)
