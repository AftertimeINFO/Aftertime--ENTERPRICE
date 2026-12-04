"""Security of Aftertime - run with every release (Aftertime 1.106.0, AftertimeINFO/Aftertime--ENTERPRICE#3).

`make security` runs this file and the dependency audits; `tools/security-check.py` checks a running stand from the
outside. A failing test here means a release opens something it should not:

- every endpoint of the API needs a sign-in unless it is on the explicit public list (a new public endpoint fails here);
- the API documentation (/docs, /openapi.json) is not published;
- cookies of the sign-in are HttpOnly + SameSite (+ Secure behind HTTPS);
- a cross-site request with the session cookie is refused (CSRF);
- nginx sends the security headers, hides its version, blocks the administration of Keycloak and limits the rate of
  the sign-in and the invitations; Compose publishes only the web entrance (no ports of databases, Redis, OpenBao,
  Keycloak, Guacamole) and the API defaults to the required sign-in;
- secrets: a contour-limited role never sees or changes the secrets of the stand; a protected secret is changed only by
  an administrator of the stand; the test connection never changes nor reveals.
"""

from __future__ import annotations

import dataclasses
import os
import re
from pathlib import Path

import pytest
import yaml
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.auth import oidc, permissions, secret_policy

# the files of the platform (nginx.conf, compose.yaml): `make security` mounts them read-only at AFTERTIME_PLATFORM_DIR
PLATFORM = Path(os.environ.get("AFTERTIME_PLATFORM_DIR") or Path(__file__).resolve().parents[2])
needs_platform = pytest.mark.skipif(not (PLATFORM / "compose.yaml").exists(),
                                    reason="немає файлів платформи (запуск через make security монтує їх)")
REQUIRED = oidc.AuthSettings(mode="required", keycloak_url="http://keycloak:8080/auth", realm="aftertime", client_id="aftertime",
                             public_url="http://localhost:8083", service_clients=("aftertime-ci",), session_hours=1)

# endpoints open without a sign-in, on purpose; anything else answering an anonymous caller fails the test
PUBLIC_ENDPOINTS = {
    ("GET", "/health"),
    ("GET", "/api/v1/auth/status"), ("GET", "/api/v1/auth/catalog"), ("GET", "/api/v1/auth/login"),
    ("GET", "/api/v1/auth/callback"), ("POST", "/api/v1/auth/logout"),
    ("GET", "/api/v1/auth/invite/{token}"), ("POST", "/api/v1/auth/invite/{token}/accept"),
    ("POST", "/api/v1/auth/invite/{token}/preview"), ("POST", "/api/v1/auth/preview/end"),
}
PUBLIC_PREFIXES = ("/api/v1/public/",)          # published Swagger pages by their link (1.102.0): checked by their token


def _fill(path: str) -> str:
    return re.sub(r"\{[^}/]+(:path)?\}", "x0", path)


@pytest.fixture()
def app_required(monkeypatch):
    monkeypatch.setattr(oidc, "settings", lambda: REQUIRED)
    from app.main import app

    return app


def test_every_endpoint_needs_a_sign_in(app_required):
    client = TestClient(app_required, raise_server_exceptions=False)
    open_ones = []
    for route in app_required.routes:
        if not isinstance(route, APIRoute) or not route.path.startswith("/api/"):
            continue
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            if (method, route.path) in PUBLIC_ENDPOINTS or route.path.startswith(PUBLIC_PREFIXES) or route.path.startswith("/api/v1/auth/"):
                continue
            response = client.request(method, _fill(route.path), json={})
            if response.status_code != 401:
                open_ones.append(f"{method} {route.path} -> {response.status_code}")
    assert not open_ones, "без входу відповідають (додайте вхід або внесіть у PUBLIC_ENDPOINTS свідомо):\n" + "\n".join(open_ones)


def test_auth_endpoints_are_known(app_required):
    """Endpoints under /api/v1/auth/ skip the middleware: each must be on the list (public) or check the caller itself."""
    checked_inside = re.compile(r"^/api/v1/auth/(admin/|sessions$)")
    unknown = [f"{method} {route.path}" for route in app_required.routes if isinstance(route, APIRoute)
               and route.path.startswith("/api/v1/auth/") for method in route.methods - {"HEAD", "OPTIONS"}
               if (method, route.path) not in PUBLIC_ENDPOINTS and not checked_inside.match(route.path)]
    assert not unknown, "нові адреси /auth/ без перевірки: " + ", ".join(unknown)


def test_admin_endpoints_refuse_anonymous_and_others(app_required):
    client = TestClient(app_required, raise_server_exceptions=False)
    for route in app_required.routes:
        if isinstance(route, APIRoute) and route.path.startswith("/api/v1/auth/admin/"):
            for method in route.methods - {"HEAD", "OPTIONS"}:
                assert client.request(method, _fill(route.path), json={}).status_code in (401, 403), route.path


def test_api_documentation_is_not_published(app_required):
    client = TestClient(app_required)
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404, path


def test_cross_site_requests_are_refused(app_required):
    client = TestClient(app_required, raise_server_exceptions=False)
    response = client.post("/api/v1/lab/tests", json={}, headers={"Origin": "http://evil.example", "Sec-Fetch-Site": "cross-site"})
    assert response.status_code == 403 and "іншого сайту" in response.json()["detail"]
    same = client.post("/api/v1/lab/tests", json={}, headers={"Origin": "http://localhost:8083", "Sec-Fetch-Site": "same-origin"})
    assert same.status_code == 401          # passes the CSRF check, stops at the sign-in


def test_login_redirect_stays_on_site():
    from app.auth import _safe_next

    for bad in ("//evil.example", "https://evil.example", "/\\evil.example", "\\\\evil", "javascript:alert(1)"):
        assert _safe_next(bad) == "/", bad
    assert _safe_next("/#/contours") == "/#/contours"


def _calls(source: str, name: str) -> list[str]:
    """The full text of every call ``name(...)`` (balanced parentheses)."""
    found, start = [], 0
    while (index := source.find(name + "(", start)) >= 0:
        depth, end = 0, index + len(name)
        for end in range(index + len(name), len(source)):
            depth += {"(": 1, ")": -1}.get(source[end], 0)
            if depth == 0:
                break
        found.append(source[index:end + 1])
        start = end + 1
    return found


def test_session_cookie_flags():
    root = Path(__file__).resolve().parents[1] / "app" / "auth"
    calls = [call for path in root.glob("*.py") for call in _calls(path.read_text(encoding="utf-8"), "set_cookie")]
    assert len(calls) >= 3
    for call in calls:
        assert "httponly=True" in call and 'samesite="lax"' in call and "secure=config.secure" in call, call


# ------------------------------------------------------------------ nginx and Compose (the files that ship)

def _nginx() -> str:
    return (PLATFORM / "frontend" / "nginx.conf").read_text(encoding="utf-8")


@needs_platform
def test_nginx_headers_and_version():
    text = _nginx()
    assert re.search(r"server_tokens\s+off;", text)
    for header in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Content-Security-Policy", "Permissions-Policy"):
        assert re.search(r"add_header\s+" + header + r"\s", text), header
    assert "frame-ancestors 'self'" in text and "object-src 'none'" in text
    # 1.106.1: the pages of Keycloak keep their own CSP (inline scripts of the theme) - nginx adds none there
    for prefix in ("/auth/realms/", "/auth/resources/"):
        block = re.search(r"location\s+\^~\s+" + re.escape(prefix) + r"\s*\{(.*?)\n  \}", text, flags=re.S)
        assert block and "Content-Security-Policy" not in block.group(1) and "add_header X-Content-Type-Options" in block.group(1), prefix


@needs_platform
def test_nginx_blocks_keycloak_administration():
    text = _nginx()
    assert re.search(r"location\s+\^~\s+/auth/admin/\s*\{\s*return\s+403;", text)
    assert re.search(r"location\s+\^~\s+/auth/realms/master/\s*\{\s*return\s+403;", text)


@needs_platform
def test_nginx_limits_sign_in_and_invitations():
    text = _nginx()
    assert re.search(r"limit_req_zone\s+\$binary_remote_addr\s+zone=auth:", text)
    assert re.search(r"location\s+\^~\s+/api/v1/auth/invite/[\s\S]*?limit_req\s+zone=auth", text)
    assert re.search(r"location\s+\^~\s+/auth/realms/[\s\S]*?limit_req\s+zone=auth", text)


def _compose() -> dict:
    return yaml.safe_load((PLATFORM / "compose.yaml").read_text(encoding="utf-8"))


@needs_platform
def test_compose_publishes_only_the_entrance():
    services = _compose()["services"]
    for name in ("postgres", "redis", "openbao", "keycloak", "keycloak-db", "guacamole", "guacd", "worker"):
        assert not (services.get(name) or {}).get("ports"), f"{name} не має публікувати порти"
    api_ports = services["api"].get("ports") or []
    assert all(str(port).startswith("${AFTERTIME_API_BIND") for port in api_ports), api_ports


@needs_platform
def test_compose_requires_sign_in_by_default():
    assert "${AUTH_MODE:-required}" in (PLATFORM / "compose.yaml").read_text(encoding="utf-8")


# ------------------------------------------------------------------ secrets (1.106.0)

RENTAL = permissions.Role("rental-admin", "Адміністратор прокатної системи", sections={"contours": "admin"},
                          flags=frozenset({"remote.view", "remote.control", "secrets.reveal"}))
PROD_READ = permissions.Role("prod-read", "Перегляд PROD", sections={"contours": "admin"}, secrets={"*": ["view", "use", "change"], "prod": ["view"]})


@dataclasses.dataclass
class Who:
    roles: list
    kind: str = "user"
    preview: dict | None = None


@pytest.fixture()
def roles():
    permissions.set_custom({"rental-admin": RENTAL, "prod-read": PROD_READ})
    yield
    permissions.invalidate()


def test_secret_areas():
    assert secret_policy.area_of("remote.prod.pc-1.vnc") == "contour:prod"
    assert secret_policy.area_of("param.test.diia.token") == "contour:test"
    assert secret_policy.area_of("plugin.devportal.webhook") == "system"
    assert secret_policy.area_of("B24_KEY", users={"prod"}) == "contour:prod"
    assert secret_policy.area_of("B24_KEY", users={"prod", "test"}) == "system"
    assert secret_policy.area_of("B24_KEY", explicit="contour:dev", users={"prod"}) == "contour:dev"


def test_contour_role_never_touches_stand_secrets(roles):
    rental = Who(["rental-admin"])
    assert not secret_policy.allowed(rental, "system", "view")
    assert not secret_policy.allowed(rental, "system", "change")
    assert secret_policy.allowed(rental, "contour:prod", "change")
    assert secret_policy.allowed(rental, "contour:prod", "reveal")
    assert not secret_policy.allowed(rental, "contour:prod", "change", protected=True)
    assert secret_policy.allowed(Who(["admin"]), "contour:prod", "change", protected=True)
    assert secret_policy.allowed(Who(["admin"]), "system", "change")


def test_role_rules_per_contour(roles):
    who = Who(["prod-read"])
    assert secret_policy.allowed(who, "contour:test", "change")
    assert secret_policy.allowed(who, "contour:prod", "view")
    assert not secret_policy.allowed(who, "contour:prod", "change")
    assert not secret_policy.allowed(who, "contour:prod", "use")


def test_test_connection_never_changes_nor_reveals(roles):
    preview = Who(["admin"], preview={"invite": "i1"})
    assert secret_policy.allowed(preview, "contour:prod", "view")
    assert not secret_policy.allowed(preview, "contour:prod", "change")
    assert not secret_policy.allowed(preview, "contour:prod", "reveal")


def test_viewer_and_agents(roles):
    assert secret_policy.allowed(Who(["viewer"]), "contour:prod", "view")
    assert not secret_policy.allowed(Who(["viewer"]), "contour:prod", "change")
    assert not secret_policy.allowed(Who(["developer"]), "system", "view")
    assert not secret_policy.allowed(Who(["admin"], kind="agent"), "contour:prod", "view")
