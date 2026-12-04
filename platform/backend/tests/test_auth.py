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
    assert permissions.roles_from_claims({"realm_access": {"roles": ["aftertime-rental-admin"]}}) in ([], ["rental-admin"])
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
    monkeypatch.setattr(auth, "_check_keycloak", lambda subject: "unknown")   # 1.103.0: no Keycloak in the tests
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
    assert denied.status_code == 403 and "Адміністрування" in denied.json()["detail"]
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


RENTAL = permissions.Role("rental-admin", "Адміністратор прокатної системи", sections={"contours": "admin"},
                          flags=frozenset({"remote.view", "remote.control", "secrets.reveal"}))


@pytest.fixture()
def rental_role():
    permissions.set_custom({"rental-admin": RENTAL})
    yield RENTAL
    permissions.invalidate()


def test_sections_of_addresses():
    """1.101.0: a request needs a level in a section; an unknown address belongs to «system»."""
    assert permissions.need("GET", "/api/v1/lab/tests") == permissions.Need("view", ("tests", "results", "prep", "api"))
    assert permissions.need("PUT", "/api/v1/lab/secrets/X") == permissions.Need("admin", ("contours",))
    assert permissions.need("PUT", "/api/v1/lab/environments/prod") == permissions.Need("admin", ("contours",))
    assert permissions.need("GET", "/api/v1/lab/environments") .sections == permissions._TESTING
    assert permissions.need("PUT", "/api/v1/plugins/agents") == permissions.Need("admin", ("system",))
    assert permissions.need("POST", "/api/v1/plugins/agents/sessions") == permissions.Need("edit", ("dev",))
    assert permissions.need("POST", "/api/v1/plugins/vault/blocks/x") .sections == ("dev", "contours")
    assert permissions.need("POST", "/api/v1/lab/e2e-runs/r/stop") == permissions.Need("run", ("tests",))
    assert permissions.need("POST", "/api/v1/lab/environments/prod/modules/remote/connect") == permissions.Need("view", ("contours",), "remote.view")
    assert permissions.need("GET", "/api/v1/lab/workspace") == permissions.Need("view", ("*",))
    assert permissions.need("GET", "/api/v1/lab/something-new").sections == ("system",)
    assert permissions.need("GET", "/api/v1/plugins/external-x/items").sections == ("dev",)
    assert permissions.need("GET", "/api/v1/auth/status") is None


def test_rental_admin_sees_only_contours(rental_role):
    roles = ["rental-admin"]
    levels = permissions.section_levels(roles)
    assert levels["contours"] == "admin" and all(level == "none" for key, level in levels.items() if key != "contours")
    allowed = lambda method, path: permissions.allows(roles, permissions.need(method, path))  # noqa: E731
    for method, path in (("GET", "/api/v1/lab/environments"), ("PUT", "/api/v1/lab/environments/prod"), ("POST", "/api/v1/lab/environments"),
                         ("PUT", "/api/v1/lab/secrets/X"), ("GET", "/api/v1/lab/secret-store"), ("PUT", "/api/v1/lab/c4/system-types"),
                         ("GET", "/api/v1/plugins/vault/note"), ("POST", "/api/v1/lab/environments/prod/modules/remote/connect"),
                         ("GET", "/api/v1/lab/workspace"), ("GET", "/api/v1/plugins")):
        assert allowed(method, path), (method, path)
    for method, path in (("GET", "/api/v1/lab/tests"), ("GET", "/api/v1/lab/reports"), ("GET", "/api/v1/plugins/agents/sessions"),
                         ("GET", "/api/v1/plugins/edt/tree"), ("GET", "/api/v1/plugins/architecture/objects"), ("GET", "/api/v1/lab/pipelines/runs"),
                         ("GET", "/api/v1/lab/stand/files"), ("GET", "/api/v1/lab/packs"), ("PUT", "/api/v1/plugins/vault/settings"),
                         ("POST", "/api/v1/lab/e2e-runs/r/stop"), ("GET", "/api/v1/lab/new-endpoint")):
        assert not allowed(method, path), (method, path)
    assert permissions.allowed_in_contour({}, "admin", roles) and permissions.allowed_in_contour({}, "secrets.reveal", roles)
    assert not permissions.allowed_in_contour({"permissions": {"remote.control": ["admin"]}}, "remote.control", roles)
    assert not permissions.is_stand_admin(roles) and permissions.is_stand_admin(["admin"])
    assert "admin" not in permissions.permissions_of(roles)
    # the built-in roles keep what they had
    assert permissions.allows(["viewer"], permissions.need("GET", "/api/v1/lab/new-endpoint"))
    assert not permissions.allows(["viewer"], permissions.need("POST", "/api/v1/lab/e2e-runs/r/stop"))
    assert permissions.allows(["developer"], permissions.need("POST", "/api/v1/plugins/agents/sessions"))
    assert not permissions.allows(["developer"], permissions.need("PUT", "/api/v1/lab/secrets/X"))


def test_role_validation():
    from app.auth.roles_store import validate

    value, problems = validate({"id": "rental-ops", "title": "Оператор", "sections": {"contours": "view", "tests": "none"}, "flags": ["remote.view"]}, new=True)
    assert problems == [] and value["sections"] == {"contours": "view"}
    assert validate({"id": "admin", "title": "x", "sections": {"contours": "view"}}, new=True)[1]
    assert validate({"id": "Bad Id", "title": "x", "sections": {"contours": "view"}}, new=True)[1]
    assert validate({"id": "ok-id", "title": "x", "sections": {"nowhere": "view"}}, new=True)[1]
    assert validate({"id": "ok-id", "title": "x", "sections": {}}, new=True)[1]
    assert validate({"id": "ok-id", "title": "x", "sections": {"contours": "god"}}, new=True)[1]


def test_rental_admin_through_the_middleware(client, rental_role):
    with SessionLocal() as db:
        value = sessions.create(db, claims={"sub": "u-rental", "preferred_username": "rental-test"}, roles=["rental-admin"],
                                id_token="x", client="127.0.0.1", hours=1)
    app = client.app

    @app.get("/api/v1/lab/tests")
    def tests_list() -> list:
        return []

    try:
        client.cookies.set(sessions.COOKIE, value)
        assert client.put("/api/v1/lab/secrets/X").status_code == 200
        denied = client.get("/api/v1/lab/tests")
        assert denied.status_code == 403 and "Тести" in denied.json()["detail"]
        assert client.get("/api/v1/lab/thing").status_code == 403          # an address of no section - «system»
        status = client.get("/api/v1/auth/status").json()
        assert status["sections"]["contours"] == "admin" and status["sections"]["tests"] == "none"
        assert status["user"]["stand_admin"] is False
        assert client.get("/api/v1/auth/admin/roles").status_code == 403
    finally:
        client.cookies.clear()
        with SessionLocal() as db:
            sessions.end(db, value)


def test_invitation_preview_and_accept(client, rental_role, monkeypatch):
    """An administrator makes an invitation, looks through it (read only, the invitation stays), the person makes the account."""
    from app.auth import keycloak_setup
    from app.auth.roles_store import AuthInvite

    made = {}
    monkeypatch.setattr(keycloak_setup, "admin_client", lambda: object())
    monkeypatch.setattr(keycloak_setup, "create_user", lambda admin, **kwargs: made.update(kwargs) or "kc-1")
    with SessionLocal() as db:
        admin_value = sessions.create(db, claims={"sub": "u-admin", "preferred_username": "admin-test"}, roles=["admin"],
                                      id_token="x", client="127.0.0.1", hours=1)
    invite_id = None
    try:
        client.cookies.set(sessions.COOKIE, admin_value)
        created = client.post("/api/v1/auth/admin/invites", json={"roles": ["rental-admin"], "note": "test", "days": 1})
        assert created.status_code == 200, created.text
        invite_id, link = created.json()["id"], created.json()["link"]
        token_value = link.rsplit("/", 1)[-1]
        page = client.get(f"/api/v1/auth/invite/{token_value}").json()
        assert page["state"] == "active" and page["can_preview"] and page["sections"]["contours"] == "admin"
        started = client.post(f"/api/v1/auth/invite/{token_value}/preview")
        assert started.status_code == 200
        client.cookies.set(auth.PREVIEW_COOKIE, started.cookies[auth.PREVIEW_COOKIE])
        status = client.get("/api/v1/auth/status").json()
        assert status["user"]["preview"]["invite"] == invite_id and status["sections"]["tests"] == "none"
        assert status["user"]["username"] == "admin-test"
        # 1.104.3: in the test connection the remote module may check and connect (the module forces view only)
        from app.auth import PREVIEW_ACTIONS
        assert PREVIEW_ACTIONS.match("/api/v1/lab/environments/prod/modules/remote/connect")
        assert PREVIEW_ACTIONS.match("/api/v1/lab/environments/prod/modules/remote/check")
        assert not PREVIEW_ACTIONS.match("/api/v1/lab/environments/prod/modules/remote/nodes/pc/password")
        blocked = client.put("/api/v1/lab/secrets/X")
        assert blocked.status_code == 403 and "лише перегляд" in blocked.json()["detail"]
        assert client.get("/api/v1/lab/thing").status_code == 403
        assert client.post("/api/v1/auth/admin/invites", json={"roles": ["viewer"]}).status_code == 403
        assert client.post("/api/v1/auth/preview/end").status_code == 200
        client.cookies.delete(auth.PREVIEW_COOKIE)
        assert client.get("/api/v1/auth/status").json()["user"]["preview"] is None
        # the person: a weak password is refused, then the account is made once
        client.cookies.clear()
        weak = client.post(f"/api/v1/auth/invite/{token_value}/accept", json={"username": "ren.ops", "name": "Тест Тестовий", "password": "short"})
        assert weak.status_code == 422
        good = client.post(f"/api/v1/auth/invite/{token_value}/accept",
                           json={"username": "ren.ops", "name": "Тест Тестовий", "email": "", "password": "Long-enough-1"})
        assert good.status_code == 422 and "пошту" in good.json()["detail"]
        good = client.post(f"/api/v1/auth/invite/{token_value}/accept",
                           json={"username": "ren.ops", "name": "Тест Тестовий", "email": "ren.ops@example.test", "password": "Long-enough-1"})
        assert good.status_code == 200, good.text
        assert made["roles"] == ["rental-admin"] and made["username"] == "ren.ops"
        again = client.post(f"/api/v1/auth/invite/{token_value}/accept",
                            json={"username": "ren.ops2", "name": "Тест Другий", "email": "ops2@example.test", "password": "Long-enough-1"})
        assert again.status_code == 409
        assert client.get(f"/api/v1/auth/invite/{token_value}").json()["state"] == "used"
    finally:
        client.cookies.clear()
        with SessionLocal() as db:
            sessions.end(db, admin_value)
            if invite_id:
                db.delete(db.get(AuthInvite, invite_id))
            db.commit()


def test_sessions_follow_keycloak(client, monkeypatch):
    """1.103.0: a session ends when the account is switched off or deleted; changed roles take effect without a new sign-in;
    an administrator changing roles or switching an account off ends its sessions at once."""
    from app.auth import access as access_module

    state = {"u-follow": {"enabled": True, "roles": ["viewer"]}}
    monkeypatch.setattr(auth, "_check_keycloak", lambda subject: state.get(subject))
    monkeypatch.setattr(auth, "CHECK_SECONDS", 0)
    with SessionLocal() as db:
        value = sessions.create(db, claims={"sub": "u-follow", "preferred_username": "follow-test"}, roles=["viewer"],
                                id_token="x", client="127.0.0.1", hours=1)
        admin_value = sessions.create(db, claims={"sub": "u-admin2", "preferred_username": "admin-test2"}, roles=["admin"],
                                      id_token="x", client="127.0.0.1", hours=1)
    state["u-admin2"] = {"enabled": True, "roles": ["admin"]}
    try:
        client.cookies.set(sessions.COOKIE, value)
        assert client.get("/api/v1/lab/thing").status_code == 200
        state["u-follow"]["roles"] = ["tester"]
        assert client.get("/api/v1/auth/status").json()["user"]["roles"] == ["tester"]
        state["u-follow"]["enabled"] = False
        assert client.get("/api/v1/auth/status").json()["user"] is None
        with SessionLocal() as db:
            assert sessions.find(db, value) is None
        # the administrator: new roles / switching off end the person's sessions at once
        with SessionLocal() as db:
            value = sessions.create(db, claims={"sub": "u-follow", "preferred_username": "follow-test"}, roles=["viewer"],
                                    id_token="x", client="127.0.0.1", hours=1)
        state["u-follow"]["enabled"] = True
        monkeypatch.setattr(access_module.keycloak_setup, "admin_client", lambda: object())
        monkeypatch.setattr(access_module.keycloak_setup, "set_user_roles", lambda admin, user, roles: roles)
        monkeypatch.setattr(access_module.keycloak_setup, "set_enabled", lambda admin, user, enabled: None)
        client.cookies.set(sessions.COOKIE, admin_value)
        changed = client.put("/api/v1/auth/admin/users/u-follow/roles", json={"roles": ["tester"]})
        assert changed.status_code == 200 and changed.json()["sessions_ended"] == 1
        with SessionLocal() as db:
            assert sessions.find(db, value) is None
        assert client.put("/api/v1/auth/admin/users/u-admin2/enabled", json={"enabled": False}).status_code == 409
        assert client.put("/api/v1/auth/admin/users/u-follow/enabled", json={"enabled": False}).json()["enabled"] is False
    finally:
        client.cookies.clear()
        with SessionLocal() as db:
            sessions.end_subject(db, "u-follow")
            sessions.end_subject(db, "u-admin2")


def test_preview_only_for_a_signed_in_administrator(client, rental_role):
    """1.104.1: the test connection - only a person signed in with the administration of the stand; anonymous (even in the
    optional mode), another role, a service account with the role «admin» - refused, the page does not offer it."""
    from app.auth.roles_store import AuthInvite

    with SessionLocal() as db:
        admin_value = sessions.create(db, claims={"sub": "u-admin3", "preferred_username": "admin-test3"}, roles=["admin"],
                                      id_token="x", client="127.0.0.1", hours=1)
        rental_value = sessions.create(db, claims={"sub": "u-rental3", "preferred_username": "rental-test3"}, roles=["rental-admin"],
                                       id_token="x", client="127.0.0.1", hours=1)
    invite_id = None
    try:
        client.cookies.set(sessions.COOKIE, admin_value)
        created = client.post("/api/v1/auth/admin/invites", json={"roles": ["rental-admin"], "days": 1}).json()
        invite_id, token_value = created["id"], created["link"].rsplit("/", 1)[-1]
        client.cookies.clear()
        # anonymous (the fixture runs in the optional mode)
        assert client.get(f"/api/v1/auth/invite/{token_value}").json()["can_preview"] is False
        assert client.post(f"/api/v1/auth/invite/{token_value}/preview").status_code == 401
        assert client.post(f"/api/v1/auth/admin/invites/{invite_id}/preview").status_code == 401
        # a person without the administration of the stand
        client.cookies.set(sessions.COOKIE, rental_value)
        assert client.get(f"/api/v1/auth/invite/{token_value}").json()["can_preview"] is False
        assert client.post(f"/api/v1/auth/invite/{token_value}/preview").status_code == 403
        assert client.post(f"/api/v1/auth/admin/invites/{invite_id}/preview").status_code == 403
        client.cookies.clear()
        # a service account with the role «admin»
        service = {"Authorization": "Bearer " + token({"azp": "aftertime-ci", "sub": "s9", "realm_access": {"roles": ["aftertime-admin"]}})}
        assert client.post(f"/api/v1/auth/invite/{token_value}/preview", headers=service).status_code == 403
        assert client.post(f"/api/v1/auth/admin/invites/{invite_id}/preview", headers=service).status_code == 403
        # the signed-in administrator
        client.cookies.set(sessions.COOKIE, admin_value)
        assert client.get(f"/api/v1/auth/invite/{token_value}").json()["can_preview"] is True
        assert client.post(f"/api/v1/auth/invite/{token_value}/preview").status_code == 200
    finally:
        client.cookies.clear()
        with SessionLocal() as db:
            sessions.end_subject(db, "u-admin3")
            sessions.end_subject(db, "u-rental3")
            if invite_id:
                db.delete(db.get(AuthInvite, invite_id))
            db.commit()
