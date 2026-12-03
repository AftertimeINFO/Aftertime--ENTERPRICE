"""Bringing the realm of Keycloak to what Aftertime needs (1.56.0), again on every start of the API, idempotently.

The realm is created by the import file (``platform/keycloak/aftertime-realm.json``: roles, clients, service accounts).
What an import cannot do without replacing all flows is done here through the admin API by the service account
``aftertime-setup`` (secret ``KEYCLOAK_SETUP_SECRET``, roles manage-realm and manage-identity-providers):

- the second factor is required: new users must set up an authenticator app (required action CONFIGURE_TOTP by default),
  and after Google or Microsoft Keycloak asks for the code too (flow «aftertime post broker otp»);
- a person without an Aftertime role gets «Перегляд» (the default roles of the realm);
- the sign-in pages look like Aftertime (1.64.0: login theme ``aftertime`` from ``platform/keycloak-themes``);
- Google and Microsoft: the identity providers are created (switched off until their keys are in ``.env``:
  ``GOOGLE_CLIENT_ID/SECRET``, ``MICROSOFT_CLIENT_ID/SECRET``, ``MICROSOFT_TENANT``). Keys entered in the console of
  Keycloak are kept when ``.env`` has none.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any
from urllib.parse import quote

import httpx

from app.auth import oidc

log = logging.getLogger("aftertime.auth")
POST_BROKER_FLOW = "aftertime post broker otp"
STATE: dict[str, Any] = {"ready": False, "error": "", "at": None, "providers": {}}


class _Admin:
    def __init__(self, config: oidc.AuthSettings, secret: str) -> None:
        self.base = f"{config.keycloak_url}/admin/realms/{config.realm}"
        response = httpx.post(f"{config.internal_realm}/protocol/openid-connect/token", timeout=10, data={
            "grant_type": "client_credentials", "client_id": "aftertime-setup", "client_secret": secret})
        if response.status_code != 200:
            raise RuntimeError(f"службовий обліковий запис aftertime-setup не увійшов: {response.status_code}")
        self.headers = {"Authorization": f"Bearer {response.json()['access_token']}"}

    def call(self, method: str, path: str, body: Any = None, ok: tuple[int, ...] = (200, 201, 204)) -> Any:
        response = httpx.request(method, self.base + path, json=body, headers=self.headers, timeout=10)
        if response.status_code not in ok:
            raise RuntimeError(f"{method} {path}: {response.status_code} {response.text[:200]}")
        if response.status_code == 404:
            return None
        return response.json() if response.content and response.headers.get("content-type", "").startswith("application/json") else None


def _second_factor(admin: _Admin) -> None:
    action = admin.call("GET", "/authentication/required-actions/CONFIGURE_TOTP")
    if not (action.get("enabled") and action.get("defaultAction")):
        admin.call("PUT", "/authentication/required-actions/CONFIGURE_TOTP", {**action, "enabled": True, "defaultAction": True})
    flows = {flow["alias"] for flow in admin.call("GET", "/authentication/flows")}
    alias = quote(POST_BROKER_FLOW, safe="")
    if POST_BROKER_FLOW not in flows:
        admin.call("POST", "/authentication/flows", {
            "alias": POST_BROKER_FLOW, "providerId": "basic-flow", "topLevel": True, "builtIn": False,
            "description": "Aftertime: код автентифікатора після входу через Google чи Microsoft"})
    executions = admin.call("GET", f"/authentication/flows/{alias}/executions")
    otp = [item for item in executions if item.get("providerId") == "auth-otp-form"]
    if not otp:
        admin.call("POST", f"/authentication/flows/{alias}/executions/execution", {"provider": "auth-otp-form"})
        otp = [item for item in admin.call("GET", f"/authentication/flows/{alias}/executions") if item.get("providerId") == "auth-otp-form"]
    if otp and otp[0].get("requirement") != "REQUIRED":
        admin.call("PUT", f"/authentication/flows/{alias}/executions", {**otp[0], "requirement": "REQUIRED"})


def _default_viewer(admin: _Admin, realm: str) -> None:
    default = admin.call("GET", f"/roles/default-roles-{realm}")
    composites = admin.call("GET", f"/roles-by-id/{default['id']}/composites")
    if not any(role.get("name") == "aftertime-viewer" for role in composites):
        viewer = admin.call("GET", "/roles/aftertime-viewer")
        admin.call("POST", f"/roles-by-id/{default['id']}/composites", [viewer])


def _login_theme(admin: _Admin, config: oidc.AuthSettings) -> str:
    """1.64.0: the sign-in pages in the style of Aftertime (theme ``aftertime``, ``platform/keycloak-themes``), only when
    Keycloak has the theme (mounted folder) - otherwise its own theme stays, a missing theme would break the sign-in."""
    wanted = os.environ.get("KEYCLOAK_LOGIN_THEME", "aftertime").strip()
    info = httpx.get(f"{config.keycloak_url}/admin/serverinfo", headers=admin.headers, timeout=10)
    themes = {theme.get("name") for theme in (info.json().get("themes") or {}).get("login", [])} if info.status_code == 200 else set()
    if wanted and wanted not in themes:
        log.warning("Keycloak не має теми входу %s (є: %s) - лишаю його власну", wanted, ", ".join(sorted(themes)) or "?")
        return ""
    realm = admin.call("GET", "")
    if (realm.get("loginTheme") or "") != wanted:
        admin.call("PUT", "", {"realm": realm["realm"], "loginTheme": wanted})
    return wanted


def _provider(admin: _Admin, alias: str, client_id: str, secret: str, extra: dict[str, str]) -> bool:
    existing = admin.call("GET", f"/identity-provider/instances/{alias}", ok=(200, 404))
    given = bool(client_id and secret)
    if existing:
        config = dict(existing.get("config") or {})
        if given:
            config.update({"clientId": client_id, "clientSecret": secret, **extra})
        changed = {**existing, "config": config, "postBrokerLoginFlowAlias": POST_BROKER_FLOW,
                   "enabled": True if given else existing.get("enabled", False)}
        if changed != existing:
            admin.call("PUT", f"/identity-provider/instances/{alias}", changed)
        return bool(changed["enabled"])
    admin.call("POST", "/identity-provider/instances", {
        "alias": alias, "providerId": alias, "enabled": given, "trustEmail": False, "storeToken": False,
        "firstBrokerLoginFlowAlias": "first broker login", "postBrokerLoginFlowAlias": POST_BROKER_FLOW,
        "config": {"clientId": client_id or "-", "clientSecret": secret or "-", "syncMode": "IMPORT", **extra}})
    return given


def ensure(config: oidc.AuthSettings | None = None) -> dict[str, Any]:
    config = config or oidc.settings()
    secret = os.environ.get("KEYCLOAK_SETUP_SECRET", "")
    if not secret:
        raise RuntimeError("немає KEYCLOAK_SETUP_SECRET у .env")
    admin = _Admin(config, secret)
    _second_factor(admin)
    _default_viewer(admin, config.realm)
    try:
        STATE["login_theme"] = _login_theme(admin, config)
    except (httpx.HTTPError, RuntimeError) as error:  # the look of the sign-in must not stop the sign-in itself
        log.warning("тема входу Keycloak не встановлена: %s", error)
    providers = {
        "google": _provider(admin, "google", os.environ.get("GOOGLE_CLIENT_ID", ""), os.environ.get("GOOGLE_CLIENT_SECRET", ""), {}),
        "microsoft": _provider(admin, "microsoft", os.environ.get("MICROSOFT_CLIENT_ID", ""),
                               os.environ.get("MICROSOFT_CLIENT_SECRET", ""),
                               {"tenantId": os.environ["MICROSOFT_TENANT"]} if os.environ.get("MICROSOFT_TENANT") else {}),
    }
    STATE.update(ready=True, error="", at=time.time(), providers=providers)
    return STATE


def start() -> None:
    """In the background: Keycloak may start after the API (it builds itself on the first start)."""
    if oidc.settings().mode == "off":
        return

    def loop() -> None:
        delay = 5
        while True:
            try:
                ensure()
                log.info("Keycloak: realm готовий, провайдери %s", STATE["providers"])
                return
            except Exception as error:  # noqa: BLE001 - shown in /auth/status, retried
                STATE.update(ready=False, error=str(error)[:300], at=time.time())
                time.sleep(delay)
                delay = min(delay * 2, 120)

    threading.Thread(target=loop, name="keycloak-setup", daemon=True).start()
