"""Provider «База Aftertime»: the value in ``lab_secrets.value`` (the behaviour before 1.67.0, the default)."""

from __future__ import annotations

from typing import Any

from app.secret_store.base import SecretBackend


class DatabaseBackend(SecretBackend):
    id = "database"
    title = "База Aftertime (PostgreSQL)"
    external = False

    # The service reads and writes the row itself; these are never called for a non-external provider.
    def read(self, name: str) -> str | None:  # pragma: no cover
        return None

    def write(self, name: str, value: str) -> None:  # pragma: no cover
        raise NotImplementedError

    def delete(self, name: str) -> None:  # pragma: no cover
        return None

    def status(self) -> dict[str, Any]:
        return {"ready": True, "detail": "значення в таблиці lab_secrets бази Aftertime (без шифрування)"}
