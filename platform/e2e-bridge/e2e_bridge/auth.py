"""Service account of the bridge in Keycloak (Aftertime 1.62.0): every request to the Aftertime API carries a token.

``bridge.env`` (or the environment): ``AFTERTIME_CLIENT_ID`` (``aftertime-bridge``), ``AFTERTIME_CLIENT_SECRET``
(``AFTERTIME_BRIDGE_SECRET`` of the platform ``.env``), ``AFTERTIME_TOKEN_URL`` (the token endpoint through nginx,
default ``http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/token``). Without a secret nothing is
added (``AUTH_MODE=optional`` works as before). The token (client_credentials) is kept until 30 s before it expires.
Commands the bridge runs (pipeline jobs) get the same three variables and ask for their own token.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.parse
import urllib.request
from typing import Any

DEFAULT_TOKEN_URL = "http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/token"
KEYS = ("AFTERTIME_CLIENT_ID", "AFTERTIME_CLIENT_SECRET", "AFTERTIME_TOKEN_URL")


class ServiceToken:
    def __init__(self, client_id: str, secret: str, token_url: str = DEFAULT_TOKEN_URL, timeout: float = 10) -> None:
        self.client_id, self.secret, self.token_url, self.timeout = client_id, secret, token_url or DEFAULT_TOKEN_URL, timeout
        self._token, self._until = "", 0.0
        self._lock = threading.Lock()

    @classmethod
    def from_values(cls, values: dict[str, str]) -> "ServiceToken | None":
        secret = (values.get("AFTERTIME_CLIENT_SECRET") or "").strip()
        if not secret:
            return None
        return cls((values.get("AFTERTIME_CLIENT_ID") or "aftertime-bridge").strip(), secret,
                   (values.get("AFTERTIME_TOKEN_URL") or DEFAULT_TOKEN_URL).strip())

    def env(self) -> dict[str, str]:
        return {"AFTERTIME_CLIENT_ID": self.client_id, "AFTERTIME_CLIENT_SECRET": self.secret, "AFTERTIME_TOKEN_URL": self.token_url}

    def value(self) -> str:
        with self._lock:
            if not self._token or time.time() > self._until:
                data = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": self.client_id,
                                               "client_secret": self.secret}).encode()
                request = urllib.request.Request(self.token_url, data=data, method="POST",
                                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
                # the token endpoint itself goes without the handler below (no loop): a plain opener
                with urllib.request.build_opener().open(request, timeout=self.timeout) as response:
                    answer: dict[str, Any] = json.load(response)
                self._token = answer["access_token"]
                self._until = time.time() + max(10, int(answer.get("expires_in") or 300) - 30)
            return self._token


class _Handler(urllib.request.BaseHandler):
    """Adds ``Authorization: Bearer`` to requests for the Aftertime API (and only to them)."""

    handler_order = 100

    def __init__(self, api_url: str, token: ServiceToken) -> None:
        self.api_url, self.token = api_url.rstrip("/") + "/", token

    def _add(self, request: urllib.request.Request) -> urllib.request.Request:
        if request.full_url.startswith(self.api_url) and not request.has_header("Authorization"):
            request.add_unredirected_header("Authorization", f"Bearer {self.token.value()}")
        return request

    http_request = _add
    https_request = _add


def install(api_url: str, token: ServiceToken | None) -> None:
    """Every ``urllib.request.urlopen`` of the bridge to ``api_url`` carries the token of its service account."""
    if token is not None:
        urllib.request.install_opener(urllib.request.build_opener(_Handler(api_url, token)))
