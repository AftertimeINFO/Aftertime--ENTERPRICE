"""Roles and permissions of Aftertime (1.56.0).

A person or a service account gets realm roles of Keycloak named ``aftertime-<role>``; Aftertime turns them into
permissions. Every request of the API needs one permission (``required``): reads - ``view``, launches of tests -
``tests.run``, changes - ``edit``, settings of the stand - ``admin``. A module checks its own permissions itself
(``remote.view``, ``remote.control``), and a contour may narrow them in its model:

    "permissions": {"remote.control": ["admin"]}     # in PROD only administrators control a workstation
"""

from __future__ import annotations

import re
from typing import Any

ROLE_PREFIX = "aftertime-"
ROLES: dict[str, str] = {
    "viewer": "Перегляд: читає все, нічого не запускає й не змінює",
    "tester": "Тестувальник: перегляд і запуск тестів, прогонів, pipeline",
    "developer": "Розробник: тестувальник, зміни тестів, сценаріїв, задач, агенти, віддалений доступ",
    "admin": "Адміністратор: усе, зокрема контури, секрети, налаштування, модулі",
}
PERMISSIONS: dict[str, str] = {
    "view": "Перегляд",
    "tests.run": "Запуск тестів, прогонів і pipeline",
    "edit": "Зміни тестів, сценаріїв, моделей, задач, агенти",
    "remote.view": "Віддалений доступ: перегляд екрана",
    "remote.control": "Віддалений доступ: керування (клавіатура й миша)",
    "admin": "Контури, секрети, налаштування стенда, плагіни, модулі",
    # 1.85.0: to see the value of a secret of an integration (each look goes to the audit journal)
    "secrets.reveal": "Перегляд значень секретів (паролі, токени) - кожен перегляд у журналі",
}
ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "viewer": frozenset({"view"}),
    "tester": frozenset({"view", "tests.run"}),
    "developer": frozenset({"view", "tests.run", "edit", "remote.view", "remote.control"}),
    "admin": frozenset(PERMISSIONS),
}

API = "/api/v1"
# no identity needed: the login itself
PUBLIC = (f"{API}/auth/",)
# 1.62.0: endpoints of an Aftertime agent token (VM agent, agent runner): the token is checked before the endpoint
AGENT_TOKEN = ("/agent/", "/plugins/agents/runner/")
# 1.65.0: the token of one agent session (env AFTERTIME_SESSION_TOKEN of its Claude Code) - only the hooks of that session:
# run a hook (its request is decided by the permission engine of the runner first), its stages and the runs to wait for
SESSION_TOKEN_PREFIX = "ats_"
# 1.68.0: the session token also works with the mockups (plugin «Макети»): reads, and writes of the mockups of its own task
# (the plugin checks the task): a new mockup, edit, import from EDT, compile, test results, verify, status (approve/reject -
# a person only). No archive or restore.
MOCKUPS = "/plugins/mockups/"
MOCKUP_WRITES = {
    "POST": (re.compile(r"^/plugins/mockups/forms/?$"),
             re.compile(r"^/plugins/mockups/forms/[^/]+/(import|compile|tests|verify|status)/?$")),
    "PUT": (re.compile(r"^/plugins/mockups/forms/[^/]+/?$"),),
}
# changes of the stand itself (any method but a read)
ADMIN = (
    # 1.62.0: "/lab/pipelines/definition" is no longer here - the bridge (developer) publishes the stand's .gitlab-ci.yml
    "/lab/secrets", "/lab/c4/system-types", "/lab/environments/import-config", "/lab/agents", "/lab/gitlab",
    "/lab/stand/files", "/lab/packs", "/plugins/agents/connections", "/plugins/agents/policy",
    "/plugins/agents/runners/token", "/plugins/hooks/hooks",
)
ADMIN_RE = (
    re.compile(r"^/lab/environments/?$"),                                    # a new contour
    re.compile(r"^/lab/environments/[^/]+/?$"),                              # its model (modules, access, permissions)
    re.compile(r"^/lab/environments/[^/]+/import-lanstate$"),
    re.compile(r"^/plugins/[^/]+(/settings)?/?$"),                           # a plugin on/off, its settings
)
TESTS = (
    "/lab/e2e-runs", "/lab/center", "/lab/api-runs", "/lab/runs", "/lab/pipelines/runs", "/lab/pipelines/jobs",
    "/lab/pipelines/plan", "/lab/reports", "/agent/",
)
TESTS_RE = (re.compile(r"^/lab/workflows/[^/]+/e2e-runs$"), re.compile(r"^/lab/components/[^/]+/test$"))
# a module of the contour: the module checks view/control against the contour itself
MODULE_RE = re.compile(r"^/lab/environments/[^/]+/modules/remote/")


def agent_token_path(path: str) -> bool:
    """1.62.0: an address that an Aftertime agent token (not a JWT of Keycloak) may call."""
    return path.startswith(API + "/") and any(path[len(API):].startswith(prefix) for prefix in AGENT_TOKEN)


def session_token_path(method: str, path: str, session_id: str) -> bool:
    """1.65.0: an address the token of the agent session ``session_id`` may call."""
    if not path.startswith(API + "/"):
        return False
    tail, read = path[len(API):], method.upper() in ("GET", "HEAD")
    own = f"/plugins/hooks/sessions/{session_id}/"
    if tail.startswith(own + "run/") and method.upper() == "POST":
        return True
    if tail.startswith(MOCKUPS):  # 1.68.0
        return read or any(rule.match(tail) for rule in MOCKUP_WRITES.get(method.upper(), ()))
    granted = plugin_agent_access(method, tail)  # 1.95.0
    if granted is not None:
        return granted
    return read and (tail == own + "stages" or tail.startswith("/plugins/hooks/runs/"))


# 1.95.0: a plugin declares in plugin.json what the token of an agent session may call in its API (paths after
# /plugins/<id>): {"agentAccess": {"read": true, "write": [["POST", "^/objects/?$"], ...]}}. The plugin itself still
# decides who the author is and what an agent may change (e.g. «Архітектура»: an agent only proposes).
PLUGIN_PATH_RE = re.compile(r"^/plugins/([a-z0-9][a-z0-9-]{0,31})(/.*)?$")


def plugin_agent_access(method: str, tail: str) -> bool | None:
    """True/False for a path of a plugin that declares ``agentAccess``; None - the plugin declares nothing."""
    match = PLUGIN_PATH_RE.match(tail)
    if not match or match.group(1) in ("hooks", "mockups"):
        return None
    from app.plugins import registry  # noqa: PLC0415 - plugins import auth while they load

    plugin = next((item for item in registry.plugins if item.id == match.group(1) and not item.errors), None)
    access = plugin.manifest.get("agentAccess") if plugin is not None else None
    if not isinstance(access, dict):
        return None
    rest, verb = match.group(2) or "/", method.upper()
    if verb in ("GET", "HEAD"):
        return bool(access.get("read"))
    return any(isinstance(rule, (list, tuple)) and len(rule) == 2 and str(rule[0]).upper() == verb
               and re.match(str(rule[1]), rest) is not None for rule in access.get("write") or [])


def roles_from_claims(claims: dict[str, Any]) -> list[str]:
    """Aftertime roles from the realm roles of a token (``realm_access.roles``)."""
    names = ((claims.get("realm_access") or {}).get("roles")) or []
    found = {name[len(ROLE_PREFIX):] for name in names if isinstance(name, str) and name.startswith(ROLE_PREFIX)}
    return [role for role in ROLES if role in found]


def permissions_of(roles: list[str] | tuple[str, ...] | set[str]) -> set[str]:
    granted: set[str] = set()
    for role in roles:
        granted |= ROLE_PERMISSIONS.get(role, frozenset())
    return granted


def required(method: str, path: str) -> str | None:
    """The permission a request needs; ``None`` - none (the login, non-API addresses)."""
    if not path.startswith(API + "/") or any(path.startswith(prefix) for prefix in PUBLIC):
        return None
    tail = path[len(API):]
    if MODULE_RE.match(tail):
        return "remote.view"
    if method.upper() in ("GET", "HEAD", "OPTIONS"):
        return "view"
    if any(tail.startswith(prefix) for prefix in ADMIN) or any(rule.match(tail) for rule in ADMIN_RE):
        return "admin"
    if any(tail.startswith(prefix) for prefix in TESTS) or any(rule.match(tail) for rule in TESTS_RE):
        return "tests.run"
    return "edit"


def allowed_in_contour(model: dict[str, Any] | None, permission: str, roles: list[str]) -> bool:
    """A permission in one contour: its ``permissions`` (the roles allowed) replace the roles' default for it."""
    override = ((model or {}).get("permissions") or {}).get(permission)
    if override:
        return bool(set(roles) & set(override))
    return permission in permissions_of(roles)


def validate_model(model: dict[str, Any]) -> list[str]:
    """Checks ``permissions`` of a contour model: known permission -> non-empty list of known roles."""
    value = model.get("permissions")
    if value is None:
        return []
    if not isinstance(value, dict):
        return ["permissions: має бути об'єктом {право: [ролі]}"]
    problems = []
    for permission, roles in value.items():
        if permission not in PERMISSIONS:
            problems.append(f"permissions.{permission}: невідоме право (є: {', '.join(PERMISSIONS)})")
        elif not isinstance(roles, list) or not roles or any(role not in ROLES for role in roles):
            problems.append(f"permissions.{permission}: список ролей з {', '.join(ROLES)}")
    return problems
