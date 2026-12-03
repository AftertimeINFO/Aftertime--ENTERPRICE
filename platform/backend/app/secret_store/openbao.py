"""Provider OpenBao (1.67.0): values in the KV v2 engine of OpenBao (the open fork of HashiCorp Vault, MPL-2.0).

Plain HTTP API, no SDK: the same calls work with HashiCorp Vault. Every secret is one KV entry
``<mount>/<prefix>/<name>`` with the field ``value``; a write is a new version, a delete is the soft delete of the
latest version (``undelete`` brings it back).

Settings (``.env`` of the platform):

- ``OPENBAO_ADDR`` - address inside Docker, ``http://openbao:8200`` by default;
- ``OPENBAO_MOUNT`` / ``OPENBAO_PREFIX`` - the KV v2 mount and the path inside it (``aftertime`` / ``secrets``);
- ``OPENBAO_ROLE_ID`` + ``OPENBAO_SECRET_ID`` - AppRole of the API (``tools/openbao-init.ps1`` creates it), or
  ``OPENBAO_TOKEN`` - a token (tests, a vault run by someone else).
"""

from __future__ import annotations

import os
import threading
import time
from typing import Any
from urllib.parse import quote

import httpx

from app.secret_store.base import SecretBackend, SecretStoreError


class OpenBaoBackend(SecretBackend):
    id = "openbao"
    title = "OpenBao"
    external = True

    def __init__(self, env: dict[str, str] | None = None, transport: httpx.BaseTransport | None = None) -> None:
        env = dict(os.environ if env is None else env)
        self.addr = (env.get("OPENBAO_ADDR") or "http://openbao:8200").rstrip("/")
        self.mount = (env.get("OPENBAO_MOUNT") or "aftertime").strip("/")
        self.prefix = (env.get("OPENBAO_PREFIX") or "secrets").strip("/")
        self.role_id = env.get("OPENBAO_ROLE_ID", "").strip()
        self.secret_id = env.get("OPENBAO_SECRET_ID", "").strip()
        self.static_token = env.get("OPENBAO_TOKEN", "").strip()
        self._client = httpx.Client(base_url=self.addr, timeout=float(env.get("OPENBAO_TIMEOUT") or 5), transport=transport)
        self._token = ""
        self._expires = 0.0
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ auth

    def _login(self) -> str:
        if self.static_token:
            return self.static_token
        if not (self.role_id and self.secret_id):
            raise SecretStoreError("OpenBao: не задано OPENBAO_ROLE_ID і OPENBAO_SECRET_ID (або OPENBAO_TOKEN) у .env платформи")
        answer = self._request("POST", "/v1/auth/approle/login", json={"role_id": self.role_id, "secret_id": self.secret_id}, auth=False)
        auth = (answer or {}).get("auth") or {}
        token = auth.get("client_token") or ""
        if not token:
            raise SecretStoreError("OpenBao: вхід AppRole не повернув токен")
        lease = int(auth.get("lease_duration") or 0)
        self._expires = time.monotonic() + (lease - 60 if lease > 120 else max(lease, 30))
        return token

    def _auth_token(self, renew: bool = False) -> str:
        with self._lock:
            if renew or not self._token or (not self.static_token and time.monotonic() >= self._expires):
                self._token = self._login()
            return self._token

    def _request(self, method: str, path: str, *, json: dict[str, Any] | None = None, auth: bool = True,
                 missing_ok: bool = False) -> dict[str, Any] | None:
        for attempt in (1, 2):
            headers = {"X-Vault-Token": self._auth_token(renew=attempt == 2)} if auth else {}
            try:
                response = self._client.request(method, path, json=json, headers=headers)
            except httpx.HTTPError as error:
                raise SecretStoreError(f"OpenBao недоступний ({self.addr}): {type(error).__name__}") from error
            if response.status_code == 403 and auth and attempt == 1 and not self.static_token:
                continue        # the token expired or was revoked: sign in again once
            if response.status_code == 404 and missing_ok:
                return None
            if response.status_code == 503:
                raise SecretStoreError("OpenBao запечатаний або не ініціалізований (tools/openbao-init.ps1)")
            if response.status_code >= 400:
                errors = "; ".join(_errors(response)) or response.reason_phrase
                raise SecretStoreError(f"OpenBao {method} {path.split('?')[0]}: {response.status_code} {errors}")
            return response.json() if response.content else {}
        raise SecretStoreError("OpenBao: доступ заборонено (403) після повторного входу - перевірте політику aftertime-api")

    def _path(self, kind: str, name: str) -> str:
        return f"/v1/{self.mount}/{kind}/{self.prefix}/{quote(name, safe='')}"

    # ------------------------------------------------------------------ contract

    def read(self, name: str) -> str | None:
        answer = self._request("GET", self._path("data", name), missing_ok=True)
        if not answer:
            return None
        data = (answer.get("data") or {}).get("data") or {}
        value = data.get("value")
        return value if isinstance(value, str) else None

    def write(self, name: str, value: str) -> None:
        self._request("POST", self._path("data", name), json={"data": {"value": value}})

    def delete(self, name: str) -> None:
        self._request("DELETE", self._path("data", name), missing_ok=True)

    def status(self) -> dict[str, Any]:
        result: dict[str, Any] = {"ready": False, "address": self.addr, "mount": f"{self.mount}/{self.prefix}",
                                  "auth": "token" if self.static_token else "approle"}
        try:
            health = self._client.get("/v1/sys/health", params={"standbyok": "true", "sealedcode": "200", "uninitcode": "200"})
            info = health.json() if health.content else {}
        except (httpx.HTTPError, ValueError) as error:
            return {**result, "detail": f"недоступний: {type(error).__name__}"}
        result.update(version=info.get("version"), initialized=info.get("initialized"), sealed=info.get("sealed"))
        if not info.get("initialized"):
            return {**result, "detail": "не ініціалізований: запустіть tools/openbao-init.ps1"}
        if info.get("sealed"):
            return {**result, "detail": "запечатаний: немає ключа розпечатування (OPENBAO_UNSEAL_KEY_FILE)"}
        try:
            self._request("GET", f"/v1/{self.mount}/config")
        except SecretStoreError as error:
            return {**result, "detail": str(error)}
        return {**result, "ready": True, "detail": "працює"}


def _errors(response: httpx.Response) -> list[str]:
    try:
        return [str(item) for item in (response.json() or {}).get("errors") or []]
    except ValueError:
        return []
