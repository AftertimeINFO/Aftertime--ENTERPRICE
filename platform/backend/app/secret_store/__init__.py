"""Secret store of Aftertime (1.67.0): one service for every secret, the provider is replaceable.

Everything in Aftertime that needs a secret value (passwords of the remote access, keys of the API templates, the
webhook of Bitrix24, keys of the AI connections, tokens of the pipelines) goes through this module and never reads
``LabSecret.value`` itself.

- **Catalogue** - the table ``lab_secrets`` (name, description, time of the change): always in the database.
- **Values** - in the provider chosen by ``AFTERTIME_SECRET_STORE`` of the ``.env`` of the platform:
  ``database`` (default, the value in ``lab_secrets.value``) or ``openbao`` (the value in OpenBao, the row keeps ``''``).
- A row with a non-empty ``value`` under an external provider is a secret not yet moved: it is still read from the
  database, so switching the provider never loses a secret; ``python -m app.secret_store migrate`` moves them.

A new provider: a class of :class:`~app.secret_store.base.SecretBackend` and a line in :data:`PROVIDERS`.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Callable, Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LabSecret
from app.secret_store.base import SecretBackend, SecretStoreError
from app.secret_store.database import DatabaseBackend

__all__ = ["SecretBackend", "SecretStoreError", "PROVIDERS", "backend", "names", "exists", "get", "get_many", "put",
           "delete", "status", "set_backend"]

log = logging.getLogger(__name__)


def _openbao() -> SecretBackend:
    from app.secret_store.openbao import OpenBaoBackend

    return OpenBaoBackend()


#: identifier -> factory; ``AFTERTIME_SECRET_STORE`` picks one
PROVIDERS: dict[str, Callable[[], SecretBackend]] = {
    "database": DatabaseBackend,
    "openbao": _openbao,
}

_backend: SecretBackend | None = None


def backend() -> SecretBackend:
    global _backend
    if _backend is None:
        wanted = (os.environ.get("AFTERTIME_SECRET_STORE") or "database").strip().lower()
        if wanted not in PROVIDERS:
            raise SecretStoreError(f"AFTERTIME_SECRET_STORE={wanted}: невідомий провайдер (є: {', '.join(PROVIDERS)})")
        _backend = PROVIDERS[wanted]()
    return _backend


def set_backend(value: SecretBackend | None) -> None:
    """Replaces the provider (tests, the migration); ``None`` - read ``AFTERTIME_SECRET_STORE`` again."""
    global _backend
    _backend = value


# ---------------------------------------------------------------------- catalogue


def _rows(db: Session, wanted: Iterable[str] | None = None, prefix: str | None = None) -> list[LabSecret]:
    query = select(LabSecret)
    if wanted is not None:
        wanted = sorted(set(wanted) - {None, ""})
        if not wanted:
            return []
        query = query.where(LabSecret.name.in_(wanted))
    if prefix:
        query = query.where(LabSecret.name.like(f"{prefix}%"))
    return list(db.scalars(query))


def names(db: Session, prefix: str | None = None) -> set[str]:
    query = select(LabSecret.name)
    if prefix:
        query = query.where(LabSecret.name.like(f"{prefix}%"))
    return set(db.scalars(query))


def exists(db: Session, name: str) -> bool:
    return db.get(LabSecret, name) is not None


# ---------------------------------------------------------------------- values


def _value(row: LabSecret, store: SecretBackend) -> str | None:
    if row.value:
        return row.value                      # database provider, or not moved yet
    if not store.external:
        log.warning("secret %s: the value is in an external store, AFTERTIME_SECRET_STORE=%s", row.name, store.id)
        return None
    return store.read(row.name)


def get(db: Session, name: str) -> str | None:
    row = db.get(LabSecret, name)
    return _value(row, backend()) if row else None


def get_many(db: Session, wanted: Iterable[str] | None = None, prefix: str | None = None) -> dict[str, str]:
    """Values by name: the given names, those with the prefix, or all (``wanted`` and ``prefix`` both ``None``)."""
    store = backend()
    rows = _rows(db, wanted, prefix)
    result = {row.name: row.value for row in rows if row.value}
    outside = [row.name for row in rows if not row.value]
    if outside and store.external:
        result.update(store.read_many(outside))
    elif outside:
        log.warning("secrets %s: the values are in an external store, AFTERTIME_SECRET_STORE=%s", outside, store.id)
    return result


def put(db: Session, name: str, value: str, description: str | None = None, *, keep_description: bool = True) -> None:
    """Writes a value (the caller commits). The provider first: a failed write leaves the row as it was."""
    store = backend()
    row = db.get(LabSecret, name)
    if store.external:
        store.write(name, value)
        stored = ""
    else:
        stored = value
    if row:
        row.value = stored
        if description is not None or not keep_description:
            row.description = description
    else:
        db.add(LabSecret(name=name, value=stored, description=description))


def delete(db: Session, name: str) -> bool:
    """Removes a secret (the caller commits); ``False`` when there was none."""
    row = db.get(LabSecret, name)
    if not row:
        return False
    store = backend()
    if store.external and not row.value:
        store.delete(name)
    db.delete(row)
    db.flush()          # «exists» in the same transaction already sees it gone
    return True


def status(db: Session | None = None) -> dict[str, Any]:
    store = backend()
    result: dict[str, Any] = {"provider": store.id, "title": store.title, "external": store.external,
                              "providers": sorted(PROVIDERS), **store.status()}
    if db is not None:
        rows = list(db.scalars(select(LabSecret.value)))
        in_db = sum(1 for value in rows if value)
        result["count"] = len(rows)
        result["not_moved"] = in_db if store.external else 0
        result["outside"] = (len(rows) - in_db) if not store.external else 0
    return result
