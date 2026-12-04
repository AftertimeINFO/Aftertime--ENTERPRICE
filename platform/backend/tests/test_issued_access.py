"""1.104.0: access we issued to others - values only in the secret store, generation, reveal by right, the journal."""

from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete

from app import secret_store
from app.api import issued_access
from app.db import SessionLocal
from app.models import LabEnvironment, LabEnvironmentVersion, LabSecret
from app.secret_store.base import SecretBackend
from app.services.audit import AuditEvent

ENV = "issued-test"
MODEL = {"systems": [
    {"id": "irent", "name": "iRent", "external": True, "issued": [
        {"id": "apisix", "title": "Ключ APISIX", "kind": "apikey", "by": "gateway", "consumer": "checkin", "issued_at": "2026-11-25"},
        {"id": "shared", "title": "Спільний", "kind": "token", "secret": "ISSUED_SHARED"}]},
    {"id": "ski", "name": "SKI"}],
    "containers": [{"id": "gateway", "name": "APISIX", "system": "ski"}]}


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
    app.include_router(issued_access.router)
    return app


def _cleanup() -> None:
    with SessionLocal() as db:
        db.execute(delete(LabEnvironmentVersion).where(LabEnvironmentVersion.environment_id == ENV))
        db.execute(delete(AuditEvent).where(AuditEvent.environment == ENV))
        db.execute(delete(LabSecret).where(LabSecret.name.in_([f"issued.{ENV}.irent.apisix", "ISSUED_SHARED"])))
        row = db.get(LabEnvironment, ENV)
        if row:
            db.delete(row)
        db.commit()


def test_problems_of_issued_access():
    bad = {"systems": [{"id": "a", "name": "A", "issued": [
        {"id": "x y"}, {"id": "k", "kind": "magic", "by": "ghost", "issued_at": "25.11.2026"},
        {"id": "k", "secret": "dgw_live 123"}, {"id": "v", "value": "typed-secret"}]}]}
    found = "\n".join(issued_access.problems(bad))
    assert "id латиницею" in found and "двічі" in found and "вид:" in found and "ghost" in found and "РРРР-ММ-ДД" in found
    assert "НАЗВА секрету" in found and "A.issued.v.value" in found and "typed-secret" not in found
    assert issued_access.problems(MODEL) == []


def test_issued_value_generate_reveal_and_journal():
    from app.services.audit import AuditEvent as Event

    vault = Vault()
    secret_store.set_backend(vault)
    _cleanup()
    with SessionLocal() as db:
        db.add(LabEnvironment(id=ENV, title="Issued test", revision=1, position=99, model=MODEL))
        db.commit()
    client = TestClient(_app())
    base = f"/api/v1/lab/environments/{ENV}/elements/irent/issued"
    own = f"issued.{ENV}.irent.apisix"
    try:
        state = client.get(f"{base}/apisix").json()
        assert state["credential"] == own and state["own"] and not state["set"] and state["can_reveal"]
        assert client.get(f"{base}/ghost").status_code == 404
        saved = client.put(f"{base}/apisix", json={"value": "given-Key-1"})
        assert saved.status_code == 200 and saved.json()["set"] and "given-Key-1" not in saved.text and vault.data[own] == "given-Key-1"
        generated = client.put(f"{base}/apisix", json={"generate": True})
        assert generated.status_code == 200 and vault.data[own] not in generated.text and len(vault.data[own]) >= 40
        shown = client.post(f"{base}/apisix/reveal")
        assert shown.json() == {"value": vault.data[own]} and shown.headers["cache-control"] == "no-store"
        assert client.delete(f"{base}/shared").status_code == 409            # a shared secret is removed where it is set
        # the list of everything we issued - no values
        listed = [row for row in client.get("/api/v1/lab/issued-access").json() if row["contour"] == ENV]
        assert {row["id"] for row in listed} == {"apisix", "shared"}
        first = next(row for row in listed if row["id"] == "apisix")
        assert first["to_name"] == "iRent" and first["by_name"] == "APISIX" and first["set"] and first["consumer"] == "checkin"
        assert vault.data[own] not in str(listed)
        # the secrets page says who got it
        secrets = {row["name"]: row for row in client.get("/api/v1/lab/secrets").json()}
        assert any("видано нами → iRent" in place for place in secrets[own]["used_by"])
        # without the rights: no value, no change
        class Deny:
            def __init__(self, app):
                self.app = app

            async def __call__(self, scope, receive, send):
                if scope["type"] == "http":
                    scope.setdefault("state", {})["identity"] = SimpleNamespace(roles=["developer"])
                await self.app(scope, receive, send)

        guarded = _app()
        guarded.add_middleware(Deny)
        denied = TestClient(guarded).post(f"{base}/apisix/reveal")
        assert denied.status_code == 403 and vault.data[own] not in denied.text
        assert TestClient(guarded).put(f"{base}/apisix", json={"generate": True}).status_code == 403
        # a value typed into the model is refused
        typed = {**MODEL, "systems": [{**MODEL["systems"][0], "issued": [{"id": "apisix", "token": "typed-in"}]}, MODEL["systems"][1]]}
        refused = client.put(f"/api/v1/lab/environments/{ENV}", json={"model": typed, "revision": 1})
        assert refused.status_code == 400 and "typed-in" not in refused.text
        assert client.delete(f"{base}/apisix").json()["set"] is False and own not in vault.data
        with SessionLocal() as db:
            events = db.query(Event).filter(Event.environment == ENV).all()
        assert sorted(event.action for event in events) == ["secret.delete", "secret.reveal", "secret.set", "secret.set"]
        assert all("given-Key-1" not in str(event.data) for event in events)
        assert any(event.data.get("generated") for event in events if event.action == "secret.set")
    finally:
        _cleanup()
