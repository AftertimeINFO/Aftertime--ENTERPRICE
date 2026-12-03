"""Secret store (Aftertime 1.67.0): the service with a replaceable provider and the OpenBao provider over a fake HTTP.

No working database: the catalogue table lives in an in-memory SQLite, OpenBao is an httpx.MockTransport.
"""

from __future__ import annotations

import json

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import secret_store
from app.models import LabSecret
from app.secret_store.base import SecretBackend, SecretStoreError
from app.secret_store.openbao import OpenBaoBackend


class FakeVault(SecretBackend):
    id, title, external = "fake", "Fake", True

    def __init__(self):
        self.data: dict[str, str] = {}
        self.deleted: list[str] = []

    def read(self, name):
        return self.data.get(name)

    def write(self, name, value):
        self.data[name] = value

    def delete(self, name):
        self.deleted.append(name)
        self.data.pop(name, None)

    def status(self):
        return {"ready": True, "detail": "ok"}


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    LabSecret.__table__.create(engine)
    with Session(engine) as session:
        yield session
    secret_store.set_backend(None)


def test_database_provider_keeps_the_old_behaviour(db):
    secret_store.set_backend(secret_store.PROVIDERS["database"]())
    secret_store.put(db, "VNC_HALL", "pass-1", "зал 1")
    db.commit()
    assert db.get(LabSecret, "VNC_HALL").value == "pass-1"
    assert secret_store.get(db, "VNC_HALL") == "pass-1"
    assert secret_store.get_many(db, ["VNC_HALL", "NONE"]) == {"VNC_HALL": "pass-1"}
    assert secret_store.delete(db, "VNC_HALL") and not secret_store.exists(db, "VNC_HALL")


def test_external_provider_keeps_only_the_catalogue_in_the_database(db):
    vault = FakeVault()
    secret_store.set_backend(vault)
    secret_store.put(db, "VNC_HALL", "pass-1", "зал 1")
    secret_store.put(db, "plugin.agents.conn.a.KEY", "k")
    db.commit()
    row = db.get(LabSecret, "VNC_HALL")
    assert row.value == "" and row.description == "зал 1"           # the value is not in the database
    assert vault.data == {"VNC_HALL": "pass-1", "plugin.agents.conn.a.KEY": "k"}
    assert secret_store.get(db, "VNC_HALL") == "pass-1"
    assert secret_store.get_many(db, prefix="plugin.agents.conn.a.") == {"plugin.agents.conn.a.KEY": "k"}
    secret_store.put(db, "VNC_HALL", "pass-2")                       # description kept
    assert db.get(LabSecret, "VNC_HALL").description == "зал 1" and vault.data["VNC_HALL"] == "pass-2"
    secret_store.delete(db, "VNC_HALL")
    db.commit()
    assert vault.deleted == ["VNC_HALL"] and not secret_store.exists(db, "VNC_HALL")


def test_a_secret_not_moved_yet_is_read_from_the_database(db):
    db.add(LabSecret(name="OLD", value="from-db"))
    db.commit()
    vault = FakeVault()
    secret_store.set_backend(vault)
    assert secret_store.get(db, "OLD") == "from-db" and secret_store.get_many(db) == {"OLD": "from-db"}
    assert secret_store.status(db)["not_moved"] == 1
    secret_store.delete(db, "OLD")                                    # nothing to remove in the vault
    assert vault.deleted == []


def test_a_failed_write_leaves_the_row(db):
    class Down(FakeVault):
        def write(self, name, value):
            raise SecretStoreError("OpenBao недоступний")

    secret_store.set_backend(Down())
    with pytest.raises(SecretStoreError):
        secret_store.put(db, "VNC_HALL", "x")
    assert not secret_store.exists(db, "VNC_HALL")


def test_unknown_provider(monkeypatch):
    secret_store.set_backend(None)
    monkeypatch.setenv("AFTERTIME_SECRET_STORE", "nope")
    with pytest.raises(SecretStoreError):
        secret_store.backend()
    secret_store.set_backend(None)


# ---------------------------------------------------------------- OpenBao over a fake HTTP


def fake_openbao(expire_first_token: bool = False):
    store: dict[str, str] = {}
    calls: list[tuple[str, str, str]] = []
    logins = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        path, token = request.url.path, request.headers.get("X-Vault-Token", "")
        calls.append((request.method, path, token))
        if path == "/v1/auth/approle/login":
            body = json.loads(request.content)
            if body != {"role_id": "r", "secret_id": "s"}:
                return httpx.Response(400, json={"errors": ["invalid role or secret ID"]})
            logins["n"] += 1
            return httpx.Response(200, json={"auth": {"client_token": f"t{logins['n']}", "lease_duration": 3600}})
        if path == "/v1/sys/health":
            return httpx.Response(200, json={"initialized": True, "sealed": False, "version": "2.7.3"})
        if expire_first_token and token == "t1":
            return httpx.Response(403, json={"errors": ["permission denied"]})
        if not token.startswith("t"):
            return httpx.Response(403, json={"errors": ["permission denied"]})
        if path == "/v1/aftertime/config":
            return httpx.Response(200, json={"data": {"max_versions": 0}})
        name = path.removeprefix("/v1/aftertime/data/secrets/")
        if request.method == "POST":
            store[name] = json.loads(request.content)["data"]["value"]
            return httpx.Response(200, json={"data": {"version": 1}})
        if request.method == "GET":
            if name not in store:
                return httpx.Response(404, json={"errors": []})
            return httpx.Response(200, json={"data": {"data": {"value": store[name]}, "metadata": {}}})
        if request.method == "DELETE":
            store.pop(name, None)
            return httpx.Response(204)
        return httpx.Response(405)

    env = {"OPENBAO_ADDR": "http://openbao:8200", "OPENBAO_ROLE_ID": "r", "OPENBAO_SECRET_ID": "s"}
    return OpenBaoBackend(env, transport=httpx.MockTransport(handler)), store, calls


def test_openbao_reads_writes_and_deletes():
    backend, store, calls = fake_openbao()
    backend.write("plugin.agents.conn.x.ANTHROPIC_API_KEY", "k-1")
    assert store == {"plugin.agents.conn.x.ANTHROPIC_API_KEY": "k-1"}
    assert backend.read("plugin.agents.conn.x.ANTHROPIC_API_KEY") == "k-1"
    assert backend.read("NONE") is None
    backend.delete("plugin.agents.conn.x.ANTHROPIC_API_KEY")
    backend.delete("NONE")                                            # a missing one is not an error
    assert store == {}
    assert sum(1 for method, path, _ in calls if path == "/v1/auth/approle/login") == 1   # the token is reused
    assert backend.status()["ready"] is True


def test_openbao_signs_in_again_after_403():
    backend, store, _ = fake_openbao(expire_first_token=True)
    backend.write("A", "1")
    assert store == {"A": "1"}


def test_openbao_without_credentials_or_unreachable():
    backend = OpenBaoBackend({"OPENBAO_ADDR": "http://openbao:8200"},
                             transport=httpx.MockTransport(lambda request: httpx.Response(200, json={})))
    with pytest.raises(SecretStoreError, match="OPENBAO_ROLE_ID"):
        backend.read("A")

    def refuse(request):
        raise httpx.ConnectError("refused", request=request)

    down = OpenBaoBackend({"OPENBAO_TOKEN": "t"}, transport=httpx.MockTransport(refuse))
    with pytest.raises(SecretStoreError, match="недоступний"):
        down.read("A")
    assert down.status()["ready"] is False


def test_openbao_sealed():
    sealed = OpenBaoBackend({"OPENBAO_TOKEN": "t"}, transport=httpx.MockTransport(
        lambda request: httpx.Response(200, json={"initialized": True, "sealed": True}) if request.url.path == "/v1/sys/health"
        else httpx.Response(503, json={"errors": ["Vault is sealed"]})))
    assert "запечатаний" in sealed.status()["detail"]
    with pytest.raises(SecretStoreError, match="запечатаний"):
        sealed.read("A")
