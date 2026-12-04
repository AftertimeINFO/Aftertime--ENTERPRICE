"""1.100.0: API (Swagger) of a block - the key from the secret store, calls only to the server of the saved model."""

import json
from types import SimpleNamespace

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete

from app import secret_store
from app.api import block_apis
from app.db import SessionLocal
from app.models import LabEnvironment, LabEnvironmentVersion, LabSecret
from app.secret_store.base import SecretBackend
from app.services.audit import AuditEvent

ENV = "apis-test"
MODEL = {"systems": [
    {"id": "gw", "name": "Diia Gateway", "external": True, "apis": [
        {"id": "consumer", "title": "API споживачів", "spec": "Architecture/x/api.yaml", "server": "https://dgw.example.com/api/v1",
         "auth": {"type": "bearer"}},
        {"id": "crm", "title": "CRM", "spec": "https://h.example.com/openapi.json", "server": "https://crm.example.com/crm",
         "auth": {"type": "header", "header": "API-Key", "secret": "SHARED_CRM"}}]}]}


class Vault(SecretBackend):
    id, title, external = "fake", "Fake vault", True

    def __init__(self):
        self.data = {}

    def read(self, name):
        return self.data.get(name)

    def write(self, name, value):
        self.data[name] = value

    def delete(self, name):
        self.data.pop(name, None)

    def status(self):
        return {"ready": True, "detail": "ok"}


def _app() -> FastAPI:
    app = FastAPI()
    from app.api.environments import router

    app.include_router(router)
    app.include_router(block_apis.router)
    return app


def _app_public() -> FastAPI:
    app = _app()
    app.include_router(block_apis.public_router)
    return app


def _cleanup() -> None:
    with SessionLocal() as db:
        db.execute(delete(LabEnvironmentVersion).where(LabEnvironmentVersion.environment_id == ENV))
        db.execute(delete(AuditEvent).where(AuditEvent.environment == ENV))
        db.execute(delete(LabSecret).where(LabSecret.name.in_([f"api.{ENV}.gw.consumer", "SHARED_CRM"])))
        row = db.get(LabEnvironment, ENV)
        if row:
            db.delete(row)
        db.commit()


def test_problems_of_apis():
    bad = {"systems": [{"id": "s", "name": "S", "apis": [
        {"id": "a b", "spec": "x.yaml"}, {"id": "ok", "spec": "", "server": "ftp://x", "auth": {"type": "header"}},
        {"id": "ok", "spec": "y.yaml", "auth": {"type": "bearer", "secret": "Bearer eyJ..."}}]}]}
    found = "\n".join(block_apis.problems(bad))
    assert "id латиницею" in found and "двічі" in found and "специфікація" in found and "http(s)://" in found
    assert "назва заголовка" in found and "НАЗВА секрету" in found
    assert block_apis.problems(MODEL) == []


def test_key_and_proxy(monkeypatch):
    vault = Vault()
    secret_store.set_backend(vault)
    _cleanup()
    with SessionLocal() as db:
        db.add(LabEnvironment(id=ENV, title="APIs test", revision=1, position=99, model=MODEL))
        db.commit()
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(202, json={"id": "op1", "status": "pending"}, headers={"Set-Cookie": "s=1", "X-RateLimit-Remaining": "59"})

    real = httpx.AsyncClient
    monkeypatch.setattr(block_apis.httpx, "AsyncClient", lambda **kwargs: real(transport=httpx.MockTransport(handler), **kwargs))
    client = TestClient(_app())
    base = f"/api/v1/lab/environments/{ENV}/elements/gw/apis"
    try:
        state = client.get(f"{base}/consumer").json()
        assert state["credential"] == f"api.{ENV}.gw.consumer" and state["own"] and not state["set"] and state["can_call"]
        assert state["proxy"].endswith(f"/{ENV}/elements/gw/apis/consumer/proxy")
        # no key yet - no call
        assert client.post(f"{base}/consumer/proxy/operations", json={}).status_code == 409 and not seen
        saved = client.put(f"{base}/consumer/secret", json={"value": "dgw_tok3n"})
        assert saved.status_code == 200 and saved.json()["set"] and "dgw_tok3n" not in saved.text
        answer = client.post(f"{base}/consumer/proxy/operations?dry=1", json={"barcode": "1234567890123"},
                             headers={"Idempotency-Key": "k1", "Cookie": "aftertime=session", "Authorization": "Bearer of-aftertime"})
        assert answer.status_code == 202 and answer.json()["id"] == "op1" and "set-cookie" not in answer.headers
        assert answer.headers["x-ratelimit-remaining"] == "59" and answer.headers["x-aftertime-target"] == "dgw.example.com"
        sent = seen[-1]
        assert str(sent.url) == "https://dgw.example.com/api/v1/operations?dry=1" and sent.method == "POST"
        assert sent.headers["authorization"] == "Bearer dgw_tok3n" and sent.headers["idempotency-key"] == "k1"
        assert "cookie" not in sent.headers and b"1234567890123" in sent.content
        # a path never leaves the server of the API
        client.get(f"{base}/consumer/proxy/a/%2E%2E/%2E%2E/%2E%2E/etc/passwd")
        assert str(seen[-1].url) == "https://dgw.example.com/api/v1/a/etc/passwd"
        # a shared secret by name, sent in its header
        vault.data["SHARED_CRM"] = "crm-key"
        with SessionLocal() as db:
            secret_store.put(db, "SHARED_CRM", "crm-key", "test")
            db.commit()
        client.get(f"{base}/crm/proxy/public_api/v1/diia/documents/by-operation/op1")
        assert str(seen[-1].url) == "https://crm.example.com/crm/public_api/v1/diia/documents/by-operation/op1" and seen[-1].headers["api-key"] == "crm-key"
        assert client.delete(f"{base}/crm/secret").status_code == 409            # a shared secret is removed where it is set
        # a person without «admin» reads the description, calls nothing
        class Deny:
            def __init__(self, app):
                self.app = app

            async def __call__(self, scope, receive, send):
                if scope["type"] == "http":
                    scope.setdefault("state", {})["identity"] = SimpleNamespace(roles=["developer"])
                await self.app(scope, receive, send)

        guarded = _app()
        guarded.add_middleware(Deny)
        calls = len(seen)
        assert TestClient(guarded).get(f"{base}/consumer").json()["can_call"] is False
        assert TestClient(guarded).get(f"{base}/consumer/proxy/me").status_code == 403 and len(seen) == calls
        assert TestClient(guarded).put(f"{base}/consumer/secret", json={"value": "x"}).status_code == 403
        with SessionLocal() as db:
            events = db.query(AuditEvent).filter(AuditEvent.environment == ENV, AuditEvent.action == "api.call").all()
        assert len(events) == 3 and all("dgw_tok3n" not in str(event.data) and "1234567890123" not in str(event.data) for event in events)
        # the secrets page knows whose keys these are
        secrets = {row["name"]: row for row in client.get("/api/v1/lab/secrets").json()}
        assert any("API API споживачів" in place for place in secrets[f"api.{ENV}.gw.consumer"]["used_by"])
        removed = client.delete(f"{base}/consumer/secret").json()
        assert not removed["set"] and f"api.{ENV}.gw.consumer" not in vault.data
    finally:
        _cleanup()


def test_publication_by_link_without_secrets(monkeypatch):
    """1.102.0: a snapshot by a link - no login, no key of the secret store, republish keeps the link, a new link revokes it."""
    from app.auth import permissions

    vault = Vault()
    secret_store.set_backend(vault)
    _cleanup()
    with SessionLocal() as db:
        from app.models import CenterSnapshot

        row = db.get(CenterSnapshot, block_apis.PUBLICATIONS)
        saved = dict(row.data or {}) if row else None
        db.add(LabEnvironment(id=ENV, title="APIs test", revision=1, position=99, model=MODEL))
        db.commit()
    spec = {"openapi": "3.0.3", "info": {"title": "Gateway", "version": "1.6.0", "description": "Опис"},
            "servers": [{"url": "https://dgw.example.dev/api/v1"}], "paths": {"/ping": {"get": {}}, "/operations": {"get": {}, "post": {}}},
            "components": {"securitySchemes": {"bearer": {"type": "http", "scheme": "bearer"}}}}
    monkeypatch.setattr(block_apis, "_read_spec", lambda db, api: json.loads(json.dumps(spec)))
    client = TestClient(_app_public())
    base = f"/api/v1/lab/environments/{ENV}/elements/gw/apis/consumer"
    try:
        client.put(f"{base}/secret", json={"value": "dgw_SECRET_tok"})
        assert client.get(base).json()["publication"] is None
        first = client.post(f"{base}/publish").json()["publication"]
        token = first["token"]
        assert first["path"] == f"/swagger/?p={token}" and first["methods"] == 3
        assert permissions.required("GET", f"/api/v1/public/apis/{token}") is None      # no login for the link
        page = client.get(f"/api/v1/public/apis/{token}")
        assert page.status_code == 200 and page.headers["cache-control"] == "no-store" and "noindex" in page.headers["x-robots-tag"]
        public = page.json()
        assert public["title"] == "API споживачів" and public["block"] == "Diia Gateway"
        urls = [item["url"] for item in public["spec"]["servers"]]
        assert urls == ["https://dgw.example.com/api/v1", "https://dgw.example.dev/api/v1"]        # the server of the API + the spec's
        assert public["spec"]["components"]["securitySchemes"]["bearer"]["scheme"] == "bearer"     # a reader uses his own key
        text = page.text
        assert "dgw_SECRET_tok" not in text and f"api.{ENV}" not in text and "/proxy" not in text
        # republish: a fresh snapshot, the same link
        spec["paths"]["/me"] = {"get": {}}
        again = client.post(f"{base}/publish").json()["publication"]
        assert again["token"] == token and again["methods"] == 4
        assert "/me" in client.get(f"/api/v1/public/apis/{token}").json()["spec"]["paths"]
        # a new link: the old one stops
        fresh = client.post(f"{base}/publish", json={"new_link": True}).json()["publication"]["token"]
        assert fresh != token and client.get(f"/api/v1/public/apis/{token}").status_code == 404
        assert any(item["path"].endswith(fresh) for item in client.get("/api/v1/lab/api-publications").json())
        # without «admin» - no publishing
        class Deny:
            def __init__(self, app):
                self.app = app

            async def __call__(self, scope, receive, send):
                if scope["type"] == "http":
                    scope.setdefault("state", {})["identity"] = SimpleNamespace(roles=["developer"])
                await self.app(scope, receive, send)

        guarded = _app_public()
        guarded.add_middleware(Deny)
        assert TestClient(guarded).post(f"{base}/publish").status_code == 403
        assert TestClient(guarded).delete(f"{base}/publish").status_code == 403
        # unpublished: the link is 404, malformed links too
        assert client.delete(f"{base}/publish").json()["publication"] is None
        assert client.get(f"/api/v1/public/apis/{fresh}").status_code == 404
        assert client.get("/api/v1/public/apis/x").status_code == 404
        with SessionLocal() as db:
            actions = sorted(row.action for row in db.query(AuditEvent).filter(AuditEvent.environment == ENV, AuditEvent.action.like("api.%")))
        assert actions == ["api.publish", "api.publish", "api.publish", "api.unpublish"]
    finally:
        with SessionLocal() as db:
            from app.models import CenterSnapshot

            row = db.get(CenterSnapshot, block_apis.PUBLICATIONS)
            if row is not None:
                if saved is None:
                    db.delete(row)
                else:
                    row.data = saved
            db.commit()
        _cleanup()


def test_public_document_has_no_key():
    document = {"openapi": "3.0.3", "info": {"title": "T"}, "servers": [{"url": "/relative"}], "paths": {}}
    api = {"id": "a", "server": "https://x.example.com/v1", "auth": {"type": "header", "header": "API-Key", "secret": "MY_SECRET"}}
    out = block_apis._public_document(document, api, {"name": "Blk"}, "2026-12-04T10:00:00+00:00")
    assert out["servers"] == [{"url": "https://x.example.com/v1", "description": "Сервер API"}]
    assert "MY_SECRET" not in json.dumps(out) and "Опубліковано з Aftertime 2026-12-04" in out["info"]["description"]


def test_read_spec_from_vault(tmp_path, monkeypatch):
    from app.models import CenterSnapshot

    (tmp_path / "api").mkdir()
    (tmp_path / "api" / "s.yaml").write_text("openapi: 3.0.3\ninfo: {title: S, version: '1'}\npaths: {}\n", encoding="utf-8")
    (tmp_path / "api" / "bad.yaml").write_text("just: text\n", encoding="utf-8")

    class Db:
        def get(self, model, key):
            return CenterSnapshot(id=key, data={"settings": {"root": str(tmp_path)}})

    assert block_apis._read_spec(Db(), {"spec": "api/s.yaml"})["info"]["title"] == "S"
    for spec, code in (("api/bad.yaml", 422), ("../etc/passwd.yaml", 400), ("api/none.yaml", 404), ("api/s.md", 400)):
        try:
            block_apis._read_spec(Db(), {"spec": spec})
            raise AssertionError(spec)
        except block_apis.HTTPException as error:
            assert error.status_code == code, (spec, error.status_code)
