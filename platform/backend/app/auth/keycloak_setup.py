"""Bringing the realm of Keycloak to what Aftertime needs (1.56.0), again on every start of the API, idempotently.

The realm is created by the import file (``platform/keycloak/aftertime-realm.json``: roles, clients, service accounts).
What an import cannot do without replacing all flows is done here through the admin API by the service account
``aftertime-setup`` (secret ``KEYCLOAK_SETUP_SECRET``, roles manage-realm and manage-identity-providers):

- the second factor is required: new users must set up an authenticator app (required action CONFIGURE_TOTP by default),
  and after Google or Microsoft Keycloak asks for the code too (flow «aftertime post broker otp»);
- 1.101.0: a person without an Aftertime role gets nothing (before - «Перегляд» by the default roles of the realm; the
  people who had only it keep it as their own role); access - by an invitation or a role given in «Доступ»;
- the roles made in «Доступ» get realm roles ``aftertime-<id>`` (``sync_roles``);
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

from app.auth import oidc, permissions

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


BRUTE_FORCE = {"bruteForceProtected": True, "permanentLockout": False, "failureFactor": 10, "waitIncrementSeconds": 60,
               "maxFailureWaitSeconds": 900, "maxDeltaTimeSeconds": 43200, "minimumQuickLoginWaitSeconds": 60,
               "quickLoginCheckMilliSeconds": 1000}


def _brute_force(admin: _Admin) -> None:
    """1.106.0: guessing passwords and codes of the authenticator - after 10 failures the account waits (1 min, growing
    to 15 min), per account and whatever address the guesses come from (behind Docker every address looks the same)."""
    realm = admin.call("GET", "")
    if any(realm.get(key) != value for key, value in BRUTE_FORCE.items()):
        admin.call("PUT", "", {"realm": realm["realm"], **BRUTE_FORCE})


def _default_viewer(admin: _Admin, realm: str) -> None:
    """1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): no Aftertime role by default any more - an invited person with a
    narrow role would otherwise see everything. Once, before the default is taken away, every person whose only
    Aftertime role came from the default gets «Перегляд» as an own role (nobody loses what they had)."""
    default = admin.call("GET", f"/roles/default-roles-{realm}")
    composites = admin.call("GET", f"/roles-by-id/{default['id']}/composites")
    given = [role for role in composites if str(role.get("name", "")).startswith(permissions.ROLE_PREFIX)]
    if not given:
        return
    viewer = admin.call("GET", "/roles/aftertime-viewer")
    for user in users(admin, raw=True):
        if not user["direct"] and not user["groups"]:
            admin.call("POST", f"/users/{user['id']}/role-mappings/realm", [viewer])
            log.info("Keycloak: %s зберігає «Перегляд» як власну роль", user["username"])
    admin.call("DELETE", f"/roles-by-id/{default['id']}/composites", given)


def admin_client() -> _Admin:
    secret = os.environ.get("KEYCLOAK_SETUP_SECRET", "")
    if not secret:
        raise RuntimeError("немає KEYCLOAK_SETUP_SECRET у .env")
    return _Admin(oidc.settings(), secret)


def ensure_role(admin: _Admin, role: permissions.Role) -> None:
    """1.101.0: the realm role of an Aftertime role (``aftertime-<id>``), its description - the title."""
    name = permissions.ROLE_PREFIX + role.id
    existing = admin.call("GET", f"/roles/{quote(name, safe='')}", ok=(200, 404))
    description = f"Aftertime: {role.title}"
    if existing is None:
        admin.call("POST", "/roles", {"name": name, "description": description})
    elif existing.get("description") != description and not role.system:
        admin.call("PUT", f"/roles/{quote(name, safe='')}", {**existing, "description": description})


def delete_role(admin: _Admin, role_id: str) -> None:
    admin.call("DELETE", f"/roles/{quote(permissions.ROLE_PREFIX + role_id, safe='')}", ok=(204, 404))


def sync_roles(admin: _Admin) -> None:
    for role in permissions.all_roles().values():
        ensure_role(admin, role)


def _aftertime(roles: list[dict[str, Any]]) -> list[str]:
    prefix = permissions.ROLE_PREFIX
    return sorted({str(role.get("name"))[len(prefix):] for role in roles or [] if str(role.get("name", "")).startswith(prefix)})


def users(admin: _Admin, raw: bool = False) -> list[dict[str, Any]]:
    """People of the realm (not service accounts): own Aftertime roles, roles from groups, the effective ones."""
    found = []
    for user in admin.call("GET", "/users?max=1000&briefRepresentation=false") or []:
        if user.get("serviceAccountClientId") or str(user.get("username", "")).startswith("service-account-"):
            continue
        direct = _aftertime(admin.call("GET", f"/users/{user['id']}/role-mappings/realm"))
        groups = []
        for group in admin.call("GET", f"/users/{user['id']}/groups") or []:
            groups += _aftertime(admin.call("GET", f"/groups/{group['id']}/role-mappings/realm/composite"))
        item = {"id": user["id"], "username": user.get("username", ""), "direct": direct, "groups": sorted(set(groups))}
        if not raw:
            effective = _aftertime(admin.call("GET", f"/users/{user['id']}/role-mappings/realm/composite"))
            item.update(name=" ".join(part for part in (user.get("firstName"), user.get("lastName")) if part),
                        email=user.get("email") or "", enabled=bool(user.get("enabled")), created=user.get("createdTimestamp"),
                        effective=effective, totp=bool(user.get("totp")), actions=user.get("requiredActions") or [])
        found.append(item)
    return found


def set_user_roles(admin: _Admin, user_id: str, wanted: list[str]) -> list[str]:
    """Own Aftertime roles of a person become exactly ``wanted`` (roles from groups are not touched)."""
    current = admin.call("GET", f"/users/{user_id}/role-mappings/realm") or []
    prefix = permissions.ROLE_PREFIX
    mine = [role for role in current if str(role.get("name", "")).startswith(prefix)]
    remove = [role for role in mine if role["name"][len(prefix):] not in wanted]
    have = {role["name"][len(prefix):] for role in mine}
    add = [admin.call("GET", f"/roles/{quote(prefix + name, safe='')}") for name in wanted if name not in have]
    if remove:
        admin.call("DELETE", f"/users/{user_id}/role-mappings/realm", remove)
    if add:
        admin.call("POST", f"/users/{user_id}/role-mappings/realm", add)
    return sorted(wanted)


def user_state(admin: _Admin, user_id: str) -> dict[str, Any] | None:
    """1.103.0: a person as Keycloak sees him now - switched on or off, the effective Aftertime roles; ``None`` - deleted."""
    user = admin.call("GET", f"/users/{user_id}", ok=(200, 404))
    if user is None:
        return None
    roles = _aftertime(admin.call("GET", f"/users/{user_id}/role-mappings/realm/composite"))
    return {"enabled": bool(user.get("enabled")), "roles": [role for role in permissions.all_roles() if role in roles]}


def set_enabled(admin: _Admin, user_id: str, enabled: bool) -> None:
    admin.call("PUT", f"/users/{user_id}", {"enabled": enabled})


class UserExists(Exception):
    pass


def create_user(admin: _Admin, *, username: str, name: str, email: str, password: str, roles: list[str]) -> str:
    """1.101.0: an account of an invitation: the password given by the person (Keycloak keeps it, Aftertime does not),
    the authenticator app at the first sign-in (CONFIGURE_TOTP), the roles of the invitation. Returns the id."""
    first, _, last = name.strip().partition(" ")
    body = {"username": username, "enabled": True, "firstName": first, "lastName": last.strip(), "emailVerified": False,
            "requiredActions": ["CONFIGURE_TOTP"], "credentials": [{"type": "password", "value": password, "temporary": False}]}
    if email:
        body["email"] = email
    response = httpx.post(admin.base + "/users", json=body, headers=admin.headers, timeout=10)
    if response.status_code == 409:
        raise UserExists(response.json().get("errorMessage", "") if response.content else "")
    if response.status_code != 201:
        detail = response.json().get("error_description") or response.json().get("errorMessage") if response.content else ""
        raise RuntimeError(f"Keycloak не створив обліковий запис: {response.status_code} {detail or response.text[:200]}")
    user_id = response.headers["location"].rstrip("/").rsplit("/", 1)[-1]
    try:
        set_user_roles(admin, user_id, roles)
    except Exception:
        admin.call("DELETE", f"/users/{user_id}", ok=(204, 404))
        raise
    return user_id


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
    sync_roles(admin)          # 1.101.0: the roles made in «Доступ»
    _brute_force(admin)        # 1.106.0
    try:
        _default_viewer(admin, config.realm)
    except RuntimeError as error:  # no rights on the users yet (manage-users): the rest of the sign-in still works
        log.warning("Keycloak: типову роль не прибрано: %s", error)
        STATE["users_problem"] = str(error)[:300]
    else:
        STATE["users_problem"] = ""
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
