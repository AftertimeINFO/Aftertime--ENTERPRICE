"""Connections of the agents plugin (Aftertime 1.14.0): which agent engine runs a session and how it reaches its model.

A connection is a record edited in the interface: the engine (``claude`` - Claude Agent SDK / Claude Code, ``command`` -
another agent's CLI), how it signs in (the runner user's own Claude Code login, an API key, a gateway, Bedrock,
Vertex), the models a session may pick, effort, budget and extra environment. Secret values live in ``lab_secrets``
(``plugin.agents.conn.<id>.<NAME>``), are never returned by the API and are given only to a runner with its token.
"""

from __future__ import annotations

import re
from typing import Any

ENGINES = {"claude": "Claude Code (Agent SDK)", "command": "Інший агент (команда CLI)"}
AUTH = {
    "subscription": "Вхід Claude Code користувача ранера",
    "api_key": "Ключ Anthropic API",
    "gateway": "Шлюз / проксі (ANTHROPIC_BASE_URL)",
    "bedrock": "Amazon Bedrock",
    "vertex": "Google Vertex AI",
    "none": "Без входу (рушій входить сам)",
}
# Secrets each sign-in needs (the person enters them in the interface) and plain variables it may use.
AUTH_SECRETS = {
    "subscription": [],
    "api_key": ["ANTHROPIC_API_KEY"],
    "gateway": ["ANTHROPIC_AUTH_TOKEN"],
    "bedrock": ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
    "vertex": [],
    "none": [],
}
AUTH_VARIABLES = {"bedrock": ["AWS_REGION"], "vertex": ["CLOUD_ML_REGION", "ANTHROPIC_VERTEX_PROJECT_ID"], "gateway": []}
EFFORTS = ["", "low", "medium", "high", "xhigh", "max"]
THINKING = ["omitted", "summarized"]
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
ENV_RE = re.compile(r"^[A-Z_][A-Z0-9_]{0,79}$")
PACKAGE_PERIODS = {"month": "місяць", "year": "рік"}
CLAUDE_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"]

DEFAULTS = [
    {"id": "claude-code", "title": "Claude Code (вхід користувача ранера)", "engine": "claude", "auth": "subscription",
     "models": CLAUDE_MODELS, "default_model": "claude-opus-5-5", "effort": "high", "thinking": "summarized", "enabled": True,
     "note": "Ранер працює під окремим користувачем Windows (Agent), який один раз увійшов у Claude Code (claude /login)."},
    {"id": "anthropic-api", "title": "Anthropic API (ключ)", "engine": "claude", "auth": "api_key",
     "models": CLAUDE_MODELS, "default_model": "claude-opus-5-5", "effort": "high", "thinking": "summarized", "enabled": False},
]


def _list(value: Any) -> list[str]:
    if isinstance(value, str):
        value = re.split(r"[\n,]+", value)
    return [str(item).strip() for item in value or [] if str(item).strip()]


def normalize(raw: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """A connection as stored, and what is wrong with it (empty list - it can be saved)."""
    errors: list[str] = []
    conn = {
        "id": str(raw.get("id") or "").strip(),
        "title": str(raw.get("title") or "").strip()[:200],
        "engine": raw.get("engine") or "claude",
        "auth": raw.get("auth") or "subscription",
        "enabled": bool(raw.get("enabled", True)),
        "models": _list(raw.get("models"))[:40],
        "default_model": str(raw.get("default_model") or "").strip(),
        "fallback_model": str(raw.get("fallback_model") or "").strip(),
        "effort": raw.get("effort") or "",
        "thinking": raw.get("thinking") or "summarized",
        "max_budget_usd": raw.get("max_budget_usd") if raw.get("max_budget_usd") not in ("", None) else None,
        "base_url": str(raw.get("base_url") or "").strip(),
        "cli_path": str(raw.get("cli_path") or "").strip(),
        "runner": str(raw.get("runner") or "").strip(),
        "env": {str(k).strip(): str(v) for k, v in (raw.get("env") or {}).items() if str(k).strip()},
        "secret_env": _list(raw.get("secret_env")),
        "command": _list(raw.get("command")) if not isinstance(raw.get("command"), list) else [str(x) for x in raw["command"]],
        "trusted": bool(raw.get("trusted")),
        "note": str(raw.get("note") or "").strip()[:1000],
        # 1.28.0: several Claude accounts - the folder of an account's Claude Code login (CLAUDE_CONFIG_DIR on the runner,
        # empty - the runner user's own ~/.claude), the order of use and the pool that switches on a used-up limit
        "config_dir": str(raw.get("config_dir") or "").strip()[:400],
        "priority": raw.get("priority") if raw.get("priority") not in ("", None) else 100,
        "pool": bool(raw.get("pool")),
        # 1.77.0: the price of the package (subscription) of the account, in dollars, per month or year - it goes into the
        # cost (the statistics of the runner share it by time); empty - no package (paid by tokens)
        "package_price": raw.get("package_price") if raw.get("package_price") not in ("", None) else None,
        "package_period": raw.get("package_period") or "month",
    }
    if not ID_RE.match(conn["id"]):
        errors.append("id: малі латинські літери, цифри й «-», до 40 символів")
    if not conn["title"]:
        errors.append("Потрібна назва")
    if conn["engine"] not in ENGINES:
        errors.append(f"Рушій: {', '.join(ENGINES)}")
    if conn["auth"] not in AUTH:
        errors.append(f"Вхід: {', '.join(AUTH)}")
    if conn["effort"] not in EFFORTS:
        errors.append(f"Effort: {', '.join(item for item in EFFORTS if item)}")
    if conn["thinking"] not in THINKING:
        errors.append("Міркування: omitted або summarized")
    try:
        conn["priority"] = int(conn["priority"])
    except (TypeError, ValueError):
        errors.append("Пріоритет: ціле число (менше - раніше)")
    if conn["config_dir"] and conn["auth"] != "subscription":
        errors.append("Тека облікового запису - лише для входу Claude Code (subscription)")
    if conn["max_budget_usd"] is not None:
        try:
            conn["max_budget_usd"] = float(conn["max_budget_usd"])
            if conn["max_budget_usd"] <= 0:
                raise ValueError
        except (TypeError, ValueError):
            errors.append("Бюджет повідомлення: додатне число доларів")
    if conn["package_price"] is not None:
        try:
            conn["package_price"] = round(float(conn["package_price"]), 2)
            if conn["package_price"] < 0:
                raise ValueError
        except (TypeError, ValueError):
            errors.append("Вартість пакету: число доларів, не менше 0")
    if conn["package_period"] not in PACKAGE_PERIODS:
        errors.append("Період пакету: month або year")
    if conn["default_model"] and conn["models"] and conn["default_model"] not in conn["models"]:
        conn["models"].insert(0, conn["default_model"])
    for name in list(conn["env"]) + conn["secret_env"]:
        if not ENV_RE.match(name):
            errors.append(f"Змінна середовища «{name}»: великі латинські літери, цифри, _")
    if conn["auth"] == "gateway" and not conn["base_url"]:
        errors.append("Шлюз: потрібна адреса (ANTHROPIC_BASE_URL)")
    if conn["base_url"] and not re.match(r"^https?://", conn["base_url"]):
        errors.append("Адреса шлюзу: http:// або https://")
    if conn["engine"] == "command":
        if not conn["command"]:
            errors.append("Команда: рядок за рядком - програма й аргументи, {prompt} - повідомлення, {model} - модель")
        elif not any("{prompt}" in part for part in conn["command"]):
            errors.append("Команда має містити {prompt}")
    return conn, errors


def secret_names(conn: dict[str, Any]) -> list[str]:
    names = list(AUTH_SECRETS.get(conn["auth"], [])) if conn["engine"] == "claude" else []
    return names + [name for name in conn.get("secret_env") or [] if name not in names]


def environment(conn: dict[str, Any], secrets: dict[str, str]) -> tuple[dict[str, str], list[str]]:
    """Variables the runner sets for the engine, and what is missing (then the turn is not started)."""
    env: dict[str, str] = {}
    missing = [name for name in secret_names(conn) if not secrets.get(name)]
    if conn["engine"] == "claude":
        auth = conn["auth"]
        if auth == "subscription":
            # An API key in the runner's environment would win over the user's login: blank it for this engine.
            env.update({"ANTHROPIC_API_KEY": "", "ANTHROPIC_AUTH_TOKEN": "", "ANTHROPIC_BASE_URL": ""})
            if conn.get("config_dir"):  # 1.28.0: the login of this account, not the runner user's default one
                env["CLAUDE_CONFIG_DIR"] = conn["config_dir"]
        elif auth == "gateway":
            env["ANTHROPIC_BASE_URL"] = conn["base_url"]
        elif auth == "bedrock":
            env["CLAUDE_CODE_USE_BEDROCK"] = "1"
        elif auth == "vertex":
            env["CLAUDE_CODE_USE_VERTEX"] = "1"
        for name in AUTH_VARIABLES.get(auth, []):
            if not conn["env"].get(name):
                missing.append(name)
    env.update(conn["env"])
    for name in secret_names(conn):
        if secrets.get(name):
            env[name] = secrets[name]
    return env, missing


def runner_problem(conn: dict[str, Any], runner: dict[str, Any]) -> str | None:
    """Why this runner cannot run the connection (None - it can)."""
    if conn["runner"] and conn["runner"] != runner.get("runner"):
        return f"підключення виконує лише ранер «{conn['runner']}»"
    engines = runner.get("engines") or {}
    if conn["engine"] not in engines:
        return f"ранер «{runner.get('runner')}» не має рушія {conn['engine']}" + (f": {runner.get('sdk_error')}" if runner.get("sdk_error") else "")
    if conn["engine"] == "claude" and conn["auth"] == "subscription" and conn.get("config_dir"):
        login = account_of(conn, runner)
        if login is None:
            return f"ранер ще не перевірив вхід у теці {conn['config_dir']} (ранер 0.6.0+, наступний сигнал за хвилину)"
        if not login.get("login"):
            return (f"у теці {conn['config_dir']} ніхто не увійшов у Claude Code: під користувачем ранера "
                    f"$env:CLAUDE_CONFIG_DIR='{conn['config_dir']}'; claude auth login")
        return None
    if conn["engine"] == "claude" and conn["auth"] == "subscription" and not runner.get("claude_login"):
        return f"користувач ранера ({runner.get('os_user') or '?'}) не увійшов у Claude Code: claude /login під цим користувачем"
    return None


def dir_key(path: str) -> str:
    return path.replace("/", "\\").rstrip("\\").lower()


def account_of(conn: dict[str, Any], runner: dict[str, Any]) -> dict[str, Any] | None:
    """1.28.0: what the runner saw in the account folder of a connection: {login, email, plan} (None - not checked yet)."""
    if conn.get("auth") != "subscription":
        return None
    if not conn.get("config_dir"):
        return {"login": bool(runner.get("claude_login")), "email": runner.get("claude_email"), "plan": runner.get("claude_plan")}
    logins = runner.get("claude_logins") or {}
    return next((value for key, value in logins.items() if dir_key(key) == dir_key(conn["config_dir"])), None)


def pool_order(items: list[dict[str, Any]], current: dict[str, Any]) -> list[dict[str, Any]]:
    """1.28.0: the connections a turn of ``current`` may use, best first: the pool (same engine) by priority, or itself."""
    if not current.get("pool"):
        return [current]
    pool = [item for item in items if item.get("pool") and item.get("enabled") and item.get("engine") == current.get("engine")]
    if current not in pool:
        pool.append(current)
    return sorted(pool, key=lambda item: (int(item.get("priority") if item.get("priority") is not None else 100), item.get("id") != current.get("id")))
