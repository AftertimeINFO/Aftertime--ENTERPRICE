"""Sign-in and permissions (Aftertime 1.56.0): mapping of requests, tokens of the realm, sessions, contour permissions."""

import base64
import json
import time

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app import auth
from app.auth import oidc, permissions, sessions
from app.db import SessionLocal

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
CONFIG = oidc.AuthSettings(mode="optional", keycloak_url="http://keycloak:8080/auth", realm="aftertime", client_id="aftertime",
                           public_url="http://localhost:8083", service_clients=("aftertime-ci", "aftertime-bridge"), session_hours=1)


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def token(claims: dict, key=KEY, alg: str = "RS256") -> str:
    head = _b64(json.dumps({"alg": alg, "kid": "k1", "typ": "JWT"}).encode())
    body = _b64(json.dumps({"iss": CONFIG.issuer, "exp": time.time() + 300, **claims}).encode())
    signature = key.sign(f"{head}.{body}".encode(), padding.PKCS1v15(), hashes.SHA256())
    return f"{head}.{body}.{_b64(signature)}"


def test_requests_need_the_right_permission():
    assert permissions.required("GET", "/api/v1/lab/tests") == "view"
    assert permissions.required("POST", "/api/v1/lab/e2e-runs/abc/stop") == "tests.run"
    assert permissions.required("POST", "/api/v1/lab/workflows/v1/e2e-runs") == "tests.run"
    assert permissions.required("PUT", "/api/v1/lab/secrets/X") == "admin"
    assert permissions.required("PUT", "/api/v1/lab/environments/prod") == "admin"
    assert permissions.required("PUT", "/api/v1/plugins/agents") == "admin"
    assert permissions.required("PUT", "/api/v1/plugins/agents/settings") == "admin"
    assert permissions.required("POST", "/api/v1/plugins/agents/sessions") == "edit"
    assert permissions.required("PATCH", "/api/v1/lab/tests/t1") == "edit"
    assert permissions.required("POST", "/api/v1/lab/environments/prod/modules/remote/connect") == "remote.view"
    assert permissions.required("GET", "/api/v1/auth/status") is None
    assert permissions.required("GET", "/health") is None


def test_roles_and_contour_permissions():
    claims = {"realm_access": {"roles": ["offline_access", "aftertime-developer", "aftertime-viewer", "other"]}}
    roles = permissions.roles_from_claims(claims)
    assert roles == ["viewer", "developer"]
    assert {"edit", "remote.control"} <= permissions.permissions_of(roles)
    assert "admin" not in permissions.permissions_of(roles)
    prod = {"permissions": {"remote.control": ["admin"]}}
    assert permissions.allowed_in_contour({}, "remote.control", roles)
    assert not permissions.allowed_in_contour(prod, "remote.control", roles)
    assert permissions.allowed_in_contour(prod, "remote.control", ["admin"])
    assert permissions.allowed_in_contour(prod, "remote.view", roles)
    assert permissions.validate_model(prod) == []
    assert permissions.validate_model({"permissions": {"remote.control": ["boss"]}})
    assert permissions.validate_model({"permissions": {"fly": ["admin"]}})


def test_tokens_are_checked():
    good = token({"azp": "aftertime-ci", "sub": "s1"})
    assert oidc.verify(good, CONFIG, key=KEY.public_key())["azp"] == "aftertime-ci"
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    with pytest.raises(oidc.TokenError, match="підпис"):
        oidc.verify(token({"azp": "aftertime-ci"}, key=other), CONFIG, key=KEY.public_key())
    with pytest.raises(oidc.TokenError, match="термін"):
        oidc.verify(token({"exp": time.time() - 100}), CONFIG, key=KEY.public_key())
    with pytest.raises(oidc.TokenError, match="інший сервер"):
        oidc.verify(token({"iss": "http://evil/realms/aftertime"}), CONFIG, key=KEY.public_key())
    head, body, sign = good.split(".")
    forged = _b64(json.dumps({"iss": CONFIG.issuer, "exp": time.time() + 300, "azp": "aftertime-ci",
                              "realm_access": {"roles": ["aftertime-admin"]}}).encode())
    with pytest.raises(oidc.TokenError):
        oidc.verify(f"{head}.{forged}.{sign}", CONFIG, key=KEY.public_key())


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(oidc, "settings", lambda: CONFIG)
    monkeypatch.setattr(oidc, "key_for", lambda kid, config: KEY.public_key())
    monkeypatch.setattr(auth.keycloak_setup, "start", lambda: None)
    app = FastAPI()
    auth.install(app)

    @app.get("/api/v1/lab/thing")
    def read(request: Request) -> dict:
        return {"actor": request.state.actor}

    @app.post("/api/v1/lab/e2e-runs/r1/stop")
    def stop(request: Request) -> dict:
        return {"actor": request.state.actor}

    @app.put("/api/v1/lab/secrets/X")
    def secret() -> dict:
        return {"ok": True}

    return TestClient(app)


def test_middleware_service_accounts_and_anonymous(client):
    ci = {"Authorization": "Bearer " + token({"azp": "aftertime-ci", "sub": "s1", "realm_access": {"roles": ["aftertime-tester"]}})}
    assert client.get("/api/v1/lab/thing", headers=ci).json() == {"actor": "service:aftertime-ci"}
    assert client.post("/api/v1/lab/e2e-runs/r1/stop", headers=ci).status_code == 200
    denied = client.put("/api/v1/lab/secrets/X", headers=ci)
    assert denied.status_code == 403 and "admin" in denied.json()["detail"]
    # optional mode: anonymous works as before
    assert client.put("/api/v1/lab/secrets/X").status_code == 200
    # an Aftertime agent token (not a JWT) is left to its endpoint
    assert client.get("/api/v1/lab/thing", headers={"Authorization": "Bearer abc_def-123"}).status_code == 200
    # a JWT of an unknown client or a broken one
    assert client.get("/api/v1/lab/thing", headers={"Authorization": "Bearer " + token({"azp": "stranger"})}).status_code == 401
    assert client.get("/api/v1/lab/thing", headers={"Authorization": "Bearer a.b.c"}).status_code == 401
    status = client.get("/api/v1/auth/status", headers=ci).json()
    assert status["user"]["kind"] == "service" and status["permissions"] == ["tests.run", "view"]
    assert status["token_url"] == "http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/token"


def test_session_cookie_and_login_redirect(client, monkeypatch):
    with SessionLocal() as db:
        value = sessions.create(db, claims={"sub": "u-test", "preferred_username": "auth-test-user", "name": "Тест"},
                                roles=["viewer"], id_token="x", client="127.0.0.1", hours=1)
    try:
        client.cookies.set(sessions.COOKIE, value)
        assert client.get("/api/v1/lab/thing").json() == {"actor": "auth-test-user"}
        assert client.post("/api/v1/lab/e2e-runs/r1/stop").status_code == 403
        assert client.get("/api/v1/auth/status").json()["user"]["roles"] == ["viewer"]
        monkeypatch.setattr(oidc, "discovery", lambda config=None: {
            "authorization_endpoint": "http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/auth",
            "end_session_endpoint": "http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/logout"})
        login = client.get("/api/v1/auth/login?next=//evil.example&provider=google", follow_redirects=False)
        assert login.status_code == 302
        location = login.headers["location"]
        assert "code_challenge_method=S256" in location and "kc_idp_hint=google" in location
        assert "redirect_uri=http%3A%2F%2Flocalhost%3A8083%2Fapi%2Fv1%2Fauth%2Fcallback" in location
        assert auth._unsign(login.cookies[auth.LOGIN_COOKIE])["next"] == "/"
        bad = client.get("/api/v1/auth/callback?code=c&state=wrong", follow_redirects=False)
        assert bad.status_code == 302 and "auth_error" in bad.headers["location"]
        out = client.post("/api/v1/auth/logout").json()
        assert out["logout_url"].startswith("http://localhost:8083/auth/realms/aftertime/protocol/openid-connect/logout?")
        client.cookies.clear()
        with SessionLocal() as db:
            assert sessions.find(db, value) is None
    finally:
        with SessionLocal() as db:
            sessions.end(db, value)


def test_required_mode(client, monkeypatch):
    """1.62.0: no anonymous callers; an Aftertime agent token only on the addresses of the agent and the runner."""
    import dataclasses
    import hashlib

    from app.models import LabAgent

    monkeypatch.setattr(oidc, "settings", lambda: dataclasses.replace(CONFIG, mode="required"))
    app = client.app

    @app.get("/api/v1/agent/time")
    def agent_time(request: Request) -> dict:
        return {"actor": request.state.actor}

    anonymous = client.get("/api/v1/lab/thing")
    assert anonymous.status_code == 401 and anonymous.headers["x-aftertime-login"] == "required"
    assert client.put("/api/v1/lab/secrets/X").status_code == 401
    status = client.get("/api/v1/auth/status").json()
    assert status["mode"] == "required" and status["login_required"] is True and status["permissions"] == []
    ci = {"Authorization": "Bearer " + token({"azp": "aftertime-ci", "sub": "s1", "realm_access": {"roles": ["aftertime-tester"]}})}
    assert client.get("/api/v1/lab/thing", headers=ci).json() == {"actor": "service:aftertime-ci"}
    assert client.get("/api/v1/auth/status", headers=ci).json()["login_required"] is False

    secret = "required-mode-test-" + str(time.time())
    with SessionLocal() as db:
        row = LabAgent(name="auth-test-agent", machine="test", token_hash=hashlib.sha256(secret.encode()).hexdigest())
        db.add(row)
        db.commit()
        agent_id = row.id
    try:
        bearer = {"Authorization": "Bearer " + secret}
        assert client.get("/api/v1/agent/time", headers=bearer).json() == {"actor": "agent:auth-test-agent"}
        outside = client.get("/api/v1/lab/thing", headers=bearer)
        assert outside.status_code == 401 and "лише для адрес агента" in outside.json()["detail"]
        assert client.get("/api/v1/agent/time", headers={"Authorization": "Bearer wrong-token"}).status_code == 401
        assert client.get("/api/v1/agent/time").status_code == 401
    finally:
        with SessionLocal() as db:
            db.delete(db.get(LabAgent, agent_id))
            db.commit()


def test_agent_session_token(client, monkeypatch):
    """1.65.0: the token of an agent session reaches only the hooks of that session, in both modes."""
    import dataclasses

    app = client.app

    @app.post("/api/v1/plugins/hooks/sessions/{sid}/run/{hook}")
    def run(sid: str, hook: str, request: Request) -> dict:
        return {"actor": request.state.actor}

    @app.get("/api/v1/plugins/hooks/runs/{rid}")
    def run_state(rid: str, request: Request) -> dict:
        return {"actor": request.state.actor}

    for mode in ("optional", "required"):
        monkeypatch.setattr(oidc, "settings", lambda mode=mode: dataclasses.replace(CONFIG, mode=mode))
        bearer = {"Authorization": "Bearer " + auth.session_token("s-1")}
        assert client.post("/api/v1/plugins/hooks/sessions/s-1/run/update", headers=bearer).json() == {"actor": "agent-session:s-1"}
        assert client.get("/api/v1/plugins/hooks/runs/r9", headers=bearer).status_code == 200
        # another session, another address, a forged token - refused
        assert client.post("/api/v1/plugins/hooks/sessions/s-2/run/update", headers=bearer).status_code == 401
        assert client.get("/api/v1/lab/thing", headers=bearer).status_code == 401
        assert client.put("/api/v1/lab/secrets/X", headers=bearer).status_code == 401
        forged = {"Authorization": "Bearer " + auth.session_token("s-1")[:-2] + "00"}
        assert client.post("/api/v1/plugins/hooks/sessions/s-1/run/update", headers=forged).status_code == 401
    anonymous = client.post("/api/v1/plugins/hooks/sessions/s-1/run/update")
    assert anonymous.status_code == 401 and "AFTERTIME_SESSION_TOKEN" in anonymous.json()["detail"]
