"""Roles and permissions of Aftertime (1.56.0; 1.101.0 - roles by sections, made in the interface).

A person or a service account gets realm roles of Keycloak named ``aftertime-<role>``; Aftertime turns them into
permissions. 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): a role is a level of access for every section of the
menu (``none`` < ``view`` < ``run`` < ``edit`` < ``admin``) plus flags (remote access, values of secrets). The four
built-in roles are system roles (every section at one level); other roles are made by an administrator in «Доступ»
(table ``auth_roles``, a realm role of Keycloak is made with each). Every request of the API needs a level in one of
the sections its address belongs to (``need``); an address of no known section belongs to «system», so a new endpoint
is closed to the roles limited to some sections. A contour may narrow its permissions in its model:

    "permissions": {"remote.control": ["admin"]}     # in PROD only administrators control a workstation
"""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field
from typing import Any

ROLE_PREFIX = "aftertime-"
LEVELS = ("none", "view", "run", "edit", "admin")
RANK = {level: index for index, level in enumerate(LEVELS)}
LEVEL_TITLES = {"none": "Немає", "view": "Перегляд", "run": "Запуск", "edit": "Зміни", "admin": "Адміністрування"}
# 1.101.0: the sections of the menu (and of the API); the order is the order of the menu
SECTIONS: dict[str, str] = {
    "architecture": "Архітектура",
    "tests": "Тести й процеси BPMN",
    "results": "Результати",
    "api": "API-тести",
    "contours": "Контури (моделі, секрети, API блоків, документація блоків)",
    "pipelines": "Пайплайни",
    "prep": "Підготовка стенда",
    "dev": "Розробка (задачі, агенти ШІ, плагіни розробки)",
    "edt": "EDT (веб)",
    "itsm": "ITSM (GLPI)",   # 1.105.0: module «ITSM» (external plugin itsm)
    "system": "Налаштування стенда й доступ (ролі, запрошення, пакети, плагіни, агенти)",
}
FLAGS: dict[str, str] = {
    "remote.view": "Віддалений доступ: перегляд екрана",
    "remote.control": "Віддалений доступ: керування (клавіатура й миша)",
    # 1.85.0: to see the value of a secret of an integration (each look goes to the audit journal)
    "secrets.reveal": "Перегляд значень секретів (паролі, токени) - кожен перегляд у журналі",
}
PERMISSIONS: dict[str, str] = {
    "view": "Перегляд",
    "tests.run": "Запуск тестів, прогонів і pipeline",
    "edit": "Зміни тестів, сценаріїв, моделей, задач, агенти",
    "remote.view": FLAGS["remote.view"],
    "remote.control": FLAGS["remote.control"],
    "admin": "Контури, секрети, налаштування стенда, плагіни, модулі",
    "secrets.reveal": FLAGS["secrets.reveal"],
}
LEGACY_LEVEL = {"view": "view", "tests.run": "run", "edit": "edit", "admin": "admin"}


@dataclass(frozen=True)
class Role:
    id: str
    title: str
    description: str = ""
    sections: dict[str, str] = field(default_factory=dict)
    flags: frozenset[str] = frozenset()
    system: bool = False
    secrets: dict[str, list[str]] = field(default_factory=dict)   # 1.106.0: {"*" | contour: [actions]} (auth.secret_policy)

    def level(self, section: str) -> int:
        return RANK.get(self.sections.get(section, "none"), 0)

    def view(self) -> dict[str, Any]:
        return {"id": self.id, "keycloak": ROLE_PREFIX + self.id, "title": self.title, "description": self.description,
                "system": self.system, "sections": {key: self.sections.get(key, "none") for key in SECTIONS},
                "flags": sorted(self.flags), "permissions": sorted(_legacy(self)), "secrets": self.secrets}


def _everywhere(level: str) -> dict[str, str]:
    return {section: level for section in SECTIONS}


SYSTEM_ROLES: dict[str, Role] = {
    "viewer": Role("viewer", "Перегляд", "Читає все, нічого не запускає й не змінює", _everywhere("view"), system=True),
    "tester": Role("tester", "Тестувальник", "Перегляд і запуск тестів, прогонів, pipeline", _everywhere("run"), system=True),
    "developer": Role("developer", "Розробник", "Тестувальник, зміни тестів, сценаріїв, задач, агенти, віддалений доступ",
                      _everywhere("edit"), frozenset({"remote.view", "remote.control"}), system=True),
    "admin": Role("admin", "Адміністратор", "Усе, зокрема контури, секрети, налаштування, модулі, ролі й запрошення",
                  _everywhere("admin"), frozenset(FLAGS), system=True),
}
ROLES: dict[str, str] = {key: f"{role.title}: {role.description}" for key, role in SYSTEM_ROLES.items()}
ROLE_ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,30}$")

# 1.101.0: the roles made in the interface (table auth_roles), read again at most every few seconds and at once after a change
_CUSTOM: dict[str, Role] = {}
_LOADED = {"at": 0.0}
_LOCK = threading.Lock()
CACHE_SECONDS = 10.0


def _load_custom() -> dict[str, Role]:
    from app.auth.roles_store import load  # noqa: PLC0415 - the store imports the database

    return load()


def all_roles() -> dict[str, Role]:
    """System roles and the roles made in the interface (a database away - the last ones known)."""
    with _LOCK:
        if time.monotonic() - _LOADED["at"] > CACHE_SECONDS:
            try:
                _CUSTOM.clear()
                _CUSTOM.update(_load_custom())
            except Exception:  # noqa: BLE001 - no database (unit tests, start): system roles still work
                pass
            _LOADED["at"] = time.monotonic()
        return {**SYSTEM_ROLES, **{key: role for key, role in _CUSTOM.items() if key not in SYSTEM_ROLES}}


def invalidate() -> None:
    with _LOCK:
        _LOADED["at"] = 0.0


def set_custom(roles: dict[str, Role]) -> None:
    """Tests: the custom roles without the database."""
    with _LOCK:
        _CUSTOM.clear()
        _CUSTOM.update(roles)
        _LOADED["at"] = time.monotonic() + 3600


def _roles(names: list[str] | tuple[str, ...] | set[str]) -> list[Role]:
    known = all_roles()
    return [known[name] for name in names if name in known]


def section_levels(names: list[str] | tuple[str, ...] | set[str]) -> dict[str, str]:
    """The highest level of the roles in every section."""
    roles = _roles(names)
    return {section: LEVELS[max([role.level(section) for role in roles], default=0)] for section in SECTIONS}


def flags_of(names: list[str] | tuple[str, ...] | set[str]) -> set[str]:
    granted: set[str] = set()
    for role in _roles(names):
        granted |= role.flags
    return granted


def _legacy(role: Role) -> set[str]:
    top = max((role.level(section) for section in SECTIONS), default=0)
    granted = {name for name, level in LEGACY_LEVEL.items() if level != "admin" and top >= RANK[level]}
    if role.level("system") >= RANK["admin"]:
        granted.add("admin")
    return granted | set(role.flags)

API = "/api/v1"
# no identity needed: the login itself
PUBLIC = (f"{API}/auth/", f"{API}/public/")   # 1.102.0: published APIs (Swagger) by their link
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
    """Aftertime roles from the realm roles of a token (``realm_access.roles``); 1.101.0 - also the roles made in «Доступ»."""
    names = ((claims.get("realm_access") or {}).get("roles")) or []
    found = {name[len(ROLE_PREFIX):] for name in names if isinstance(name, str) and name.startswith(ROLE_PREFIX)}
    return [role for role in all_roles() if role in found]


def permissions_of(roles: list[str] | tuple[str, ...] | set[str]) -> set[str]:
    """The permissions of 1.56.0 (for the journal, old checks and the user's menu): view/tests.run/edit - the highest level
    in any section, admin - administration of the stand (section «system»), plus the flags."""
    granted: set[str] = set()
    for role in _roles(roles):
        granted |= _legacy(role)
    return granted


def is_stand_admin(roles: list[str] | tuple[str, ...] | set[str]) -> bool:
    """1.101.0: roles, invitations, users, plugins and packs - the level «admin» in «system»."""
    return section_levels(roles)["system"] == "admin"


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
    """A permission in one contour: the roles' right, narrowed by the contour's ``permissions`` (the roles allowed).
    1.101.0: by default a flag needs the flag (and at least «view» of the contours), the rest - the level in «contours»."""
    level = RANK[section_levels(roles)["contours"]]
    if permission in FLAGS:
        granted = permission in flags_of(roles) and level >= RANK["view"]
    else:
        granted = level >= RANK[LEGACY_LEVEL.get(permission, "admin")]
    # 1.106.0: the contour's list only narrows - a role must have the right itself and be on the list (before, the list
    # replaced the right, so a contour model could grant a flag the role did not have)
    override = ((model or {}).get("permissions") or {}).get(permission)
    if override:
        return granted and bool(set(roles) & set(override))
    return granted


def validate_model(model: dict[str, Any]) -> list[str]:
    """Checks ``permissions`` of a contour model: known permission -> non-empty list of known roles."""
    value = model.get("permissions")
    if value is None:
        return []
    if not isinstance(value, dict):
        return ["permissions: має бути об'єктом {право: [ролі]}"]
    problems = []
    known = all_roles()
    for permission, roles in value.items():
        if permission not in PERMISSIONS:
            problems.append(f"permissions.{permission}: невідоме право (є: {', '.join(PERMISSIONS)})")
        elif not isinstance(roles, list) or not roles or any(role not in known for role in roles):
            problems.append(f"permissions.{permission}: список ролей з {', '.join(known)}")
    return problems


# 1.101.0: the sections of an address. (prefix, sections that read it, sections that change it); the first match wins.
# An address of no section belongs to «system»: a new endpoint is closed to the roles limited to some sections.
_TESTING = ("tests", "results", "prep", "api", "pipelines", "contours")
SECTION_MAP: tuple[tuple[str, tuple[str, ...], tuple[str, ...]], ...] = (
    ("/plugins/architecture", ("architecture",), ("architecture",)),
    ("/plugins/edt", ("edt",), ("edt",)),
    ("/plugins/itsm", ("itsm",), ("itsm",)),
    ("/plugins/vault", ("dev", "contours"), ("dev", "contours")),     # documentation of blocks is a part of the contours
    ("/plugins/agents", ("dev",), ("dev",)),
    ("/plugins/devportal", ("dev",), ("dev",)),
    ("/plugins/hooks", ("dev",), ("dev",)),
    ("/plugins/mockups", ("dev",), ("dev",)),
    ("/lab/environment-versions", ("contours",), ("contours",)),
    ("/lab/environments", ("contours",), ("contours",)),
    ("/lab/api-publications", ("contours",), ("contours",)),       # 1.102.0: published APIs (Swagger) of blocks
    ("/lab/issued-access", ("contours",), ("contours",)),          # 1.104.0: access we issued to others
    ("/lab/modules", ("contours",), ("contours",)),
    ("/lab/secret-store", ("contours",), ("contours",)),
    ("/lab/secrets", ("contours",), ("contours",)),
    ("/lab/c4", ("contours",), ("contours",)),
    ("/lab/api-publications", ("contours",), ("contours",)),
    ("/lab/api-runs", ("api",), ("api",)),
    ("/lab/api-templates", ("api",), ("api",)),
    ("/lab/pipelines", ("pipelines",), ("pipelines",)),
    ("/lab/gitlab", ("pipelines", "tests", "results", "prep", "api", "contours"), ("system",)),
    ("/lab/stand", ("prep", "tests"), ("prep",)),
    ("/lab/vm-files", ("prep", "tests", "results"), ("prep", "tests")),
    ("/lab/results", ("results", "tests"), ("results", "tests")),
    ("/lab/reports", ("results", "tests"), ("results", "tests")),
    ("/lab/e2e-runs", ("tests", "results", "prep"), ("tests",)),
    ("/lab/e2e-frames", ("tests", "results"), ("tests",)),
    ("/lab/e2e-gate", ("tests", "pipelines"), ("tests", "pipelines")),
    ("/lab/center", ("tests", "results", "prep", "pipelines"), ("tests",)),
    ("/lab/runs", ("tests", "results"), ("tests",)),
    ("/lab/tests", ("tests", "results", "prep", "api"), ("tests",)),
    ("/lab/test-", ("tests", "results", "prep", "api"), ("tests",)),
    ("/lab/workflows", ("tests", "architecture", "results"), ("tests", "architecture")),
    ("/lab/versions", ("tests", "architecture"), ("tests", "architecture")),
    ("/lab/packs", ("tests", "architecture", "system"), ("system",)),
    ("/lab/agents", ("system",), ("system",)),
    ("/lab/settings", ("system",), ("system",)),
    ("/sync", ("system",), ("system",)),
)
_TESTS_PREFIXES = ("/lab/scenarios", "/scenarios", "/lab/scripts", "/lab/process-set", "/lab/scenario-events", "/lab/event-",
                   "/lab/qualification", "/lab/components", "/lab/nodes", "/lab/edges", "/lab/assemblies", "/lab/projects",
                   "/lab/monitors", "/lab/dashboards", "/entities", "/simulations", "/world", "/agent/")
# reads of the shell of the interface that every signed-in role needs (the workspace, the list of plugins, the list of
# contours for the picker of the testing sections)
CORE_READS = re.compile(r"^/(lab/workspace|plugins/?)$")
CONTOUR_LIST = re.compile(r"^/lab/environments(/[^/]+)?/?$")
PLUGIN_ADMIN = re.compile(r"^/plugins/[^/]+(/settings)?/?$")


@dataclass(frozen=True)
class Need:
    level: str
    sections: tuple[str, ...]          # any of them; ("*",) - any section at all
    flag: str = ""


def sections_of(tail: str, write: bool) -> tuple[str, ...]:
    if write and PLUGIN_ADMIN.match(tail):
        return ("system",)
    if not write and CONTOUR_LIST.match(tail):
        return _TESTING
    for prefix, read_sections, write_sections in SECTION_MAP:
        if tail.startswith(prefix):
            return write_sections if write else read_sections
    if any(tail.startswith(prefix) for prefix in _TESTS_PREFIXES):
        return ("tests",)
    if tail.startswith("/plugins/"):
        return ("dev",)                          # another (external) plugin
    return ("system",)


def need(method: str, path: str) -> Need | None:
    """1.101.0: the level and the sections a request needs; ``None`` - nothing (the login, non-API addresses)."""
    legacy = required(method, path)
    if legacy is None:
        return None
    tail = path[len(API):]
    if MODULE_RE.match(tail):
        return Need("view", ("contours",), "remote.view")
    write = method.upper() not in ("GET", "HEAD", "OPTIONS")
    if not write and CORE_READS.match(tail):
        return Need("view", ("*",))
    return Need(LEGACY_LEVEL.get(legacy, "edit"), sections_of(tail, write))


def allows(roles: list[str] | tuple[str, ...] | set[str], wanted: Need) -> bool:
    levels = section_levels(roles)
    if wanted.flag and wanted.flag not in flags_of(roles):
        return False
    if "*" in wanted.sections:
        return any(RANK[level] >= RANK[wanted.level] for level in levels.values())
    return any(RANK[levels.get(section, "none")] >= RANK[wanted.level] for section in wanted.sections)


def describe(wanted: Need) -> str:
    where = "будь-якому розділі" if "*" in wanted.sections else ", ".join(SECTIONS.get(item, item).split(" (")[0] for item in wanted.sections)
    text = f"«{LEVEL_TITLES[wanted.level]}» у розділі {where}"
    return text + (f" і право «{FLAGS[wanted.flag]}»" if wanted.flag else "")
