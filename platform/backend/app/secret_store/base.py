"""The contract of a provider of the secret store (1.67.0).

A provider keeps the values of the secrets of Aftertime (passwords of the remote access, API keys, webhooks). The
catalogue - the name, the description and the time of a change - always stays in the table ``lab_secrets`` of the
database: the lists of the interface, «which secret is set» and «where it is used» do not depend on the provider.

A new provider (another vault, a cloud secrets manager) is one class that implements :class:`SecretBackend` and one line
in ``app.secret_store.PROVIDERS``; nothing else in Aftertime changes.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class SecretStoreError(RuntimeError):
    """The store cannot be reached or refused the operation; the API answers 503 with this text."""


class SecretBackend(ABC):
    #: identifier used in ``AFTERTIME_SECRET_STORE``
    id: str = ""
    #: name shown in the interface
    title: str = ""
    #: ``False`` - the value lives in ``lab_secrets.value`` itself; ``True`` - in the provider, the row keeps ``''``
    external: bool = True

    @abstractmethod
    def read(self, name: str) -> str | None:
        """The value of a secret, ``None`` when the provider has none."""

    def read_many(self, names: list[str]) -> dict[str, str]:
        result = {}
        for name in names:
            value = self.read(name)
            if value is not None:
                result[name] = value
        return result

    @abstractmethod
    def write(self, name: str, value: str) -> None:
        """Stores a value (a new version where the provider keeps versions)."""

    @abstractmethod
    def delete(self, name: str) -> None:
        """Removes a value; a missing one is not an error. Recoverable where the provider allows it."""

    @abstractmethod
    def status(self) -> dict[str, Any]:
        """``{"ready": bool, "detail": str, ...}`` - for the interface and the checks; never raises."""
