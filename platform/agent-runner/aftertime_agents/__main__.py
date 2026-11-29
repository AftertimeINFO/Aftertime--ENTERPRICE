"""Runner of Aftertime agents.

    python -m aftertime_agents serve     виконувати повідомлення сесій агентів, запитані в Aftertime
    python -m aftertime_agents check     перевірити SDK, токен і зв'язок з Aftertime (нічого не виконує)

The runner's folder is ``AFTERTIME_AGENTS_HOME`` (default ``%LOCALAPPDATA%\\AftertimeAgents`` of the user it runs as):
``agent-runner.env`` (``AFTERTIME_URL``, optionally ``CLAUDE_CONFIG_DIR``) and ``agent-runner.token`` (the runner token
from «Налаштування агентів → Ранери»). Connections, models and secrets come from Aftertime with each turn.
Every event is printed as one JSON line; secrets are never printed.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

from aftertime_agents.runner import Aftertime, hello_body, load_sdk, serve

ROOT = Path(__file__).resolve().parents[5]  # <Aftertime>/src/Aftertime/platform/agent-runner/aftertime_agents


def home() -> Path:
    """Folder of this runner in the profile of the user it runs as (venv, settings, token, log)."""
    value = os.environ.get("AFTERTIME_AGENTS_HOME")
    return Path(value) if value else Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "AftertimeAgents"


def emit(event: dict) -> None:
    print(json.dumps(event, ensure_ascii=False, default=str), flush=True)


def load_env() -> None:
    path = Path(os.environ.get("AFTERTIME_AGENTS_ENV") or home() / "agent-runner.env")
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


def client() -> Aftertime:
    token = os.environ.get("AFTERTIME_AGENT_TOKEN", "").strip()
    token_file = os.environ.get("AFTERTIME_AGENT_TOKEN_FILE") or str(home() / "agent-runner.token")
    if not token and Path(token_file).is_file():
        token = Path(token_file).read_text(encoding="utf-8-sig").strip()
    if not token:
        raise SystemExit(f"Немає токена ранера: «Розробка → Налаштування агентів → Ранери → Новий токен ранера», "
                         f"потім Start-AgentRunner.ps1 -SaveToken (файл {token_file})")
    return Aftertime(os.environ.get("AFTERTIME_URL") or "http://localhost:8000/api/v1", token)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve")
    commands.add_parser("check")
    args = parser.parse_args(argv)
    load_env()
    api = client()
    sdk, sdk_error = load_sdk()
    if args.command == "check":
        body = hello_body(sdk, sdk_error, [], 0, str(home()))
        try:
            answer = api.call("POST", "/runner/hello", body)
        except OSError as error:
            emit({"type": "check", **body, "aftertime": f"помилка: {error}"})
            return 1
        emit({"type": "check", **body, "aftertime": "ok", "max_parallel": (answer or {}).get("max_parallel")})
        return 0 if sdk else 2
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
    asyncio.run(serve(api, emit, sdk, sdk_error, home=str(home())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
