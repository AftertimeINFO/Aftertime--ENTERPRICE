"""1.54.0: workstations of the halls from a LANState map, nodes with remote access; 1.55.0: module «Віддалений доступ» of a contour."""

import base64
import json

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete

from app import modules
from app.db import SessionLocal
from app.models import LabEnvironment, LabEnvironmentVersion, LabSecret
from app.modules import remote as remote_module
from app.modules.remote import guacamole as remote
from app.services import api_runner, c4, lanstate
from app.services.audit import AuditEvent

# A map as LANState writes it (cp1251): two halls in one row, a stray area without size, a password in the hint.
MAP = """[VERSION INFO]
PROG_NAME=LANState

[OBJECT#1]
ObjType=2
ObjCaption=Прокат №08
POS_X=29
POS_Y=1127
Width=272
[OBJECT#2]
ObjType=2
ObjCaption=Прокат №09
POS_X=735
POS_Y=1125
Width=272
[OBJECT#3]
ObjType=2
ObjCaption=Прокат №10
POS_X=160
POS_Y=1208
Width=0
[OBJECT#4]
ObjType=1
ObjCaption=Оператор 6$#
ObjHint=Пароль: topsecret1$#
DESCRIPT=Пароль: topsecret1$#
IP=192.168.180.88
TYPE_ID=37
POS_X=655
POS_Y=1192
[OBJECT#5]
ObjType=1
ObjCaption=Каса 1
ObjHint=Пароль: topsecret2$#
IP=192.168.180.71
TYPE_ID=2
POS_X=831
POS_Y=1183
[OBJECT#6]
ObjType=1
ObjCaption=POS (1)
IP=192.168.180.89
TYPE_ID=15
POS_X=201
POS_Y=1257
[OBJECT#7]
ObjType=1
ObjCaption=Без IP
TYPE_ID=37
POS_X=300
POS_Y=1190
""".replace("\n", "\r\n").encode("cp1251")

MODEL = {
    "people": [{"id": "operator", "name": "Оператор"}],
    "systems": [{"id": "ski", "name": "SKI"}],
    "containers": [{"id": "client_1c", "system": "ski", "name": "Клієнт 1С"}, {"id": "ib", "system": "ski", "name": "База"},
                   {"id": "webcheck", "system": "ski", "name": "ВебЧек"}],
    "nodes": [{"id": "srv", "name": "Сервер", "hosts": ["ib"]}],
    "relations": [{"from": "client_1c", "to": "ib", "description": "Працює в 1С"}],
}


def test_map_gives_halls_hosts_and_no_hints():
    parsed = lanstate.parse(lanstate.decode(MAP))
    assert [hall["name"] for hall in parsed["halls"]] == ["Прокат №08", "Прокат №09"]
    hosts = {host["ip"]: host for hall in parsed["halls"] for host in hall["hosts"]}
    assert hosts["192.168.180.88"]["name"] == "Оператор 6" and hosts["192.168.180.88"]["role"] == "operator"
    assert [h["ip"] for h in parsed["halls"][1]["hosts"]] == ["192.168.180.71"]  # right of the caption of hall 09 + 60
    assert hosts["192.168.180.89"]["kind"] == "pos"  # under hall 08 (the stray area of hall 10 has no size)
    assert parsed["skipped"] == ["Без IP: немає IP"]
    nodes = lanstate.to_nodes(parsed, client="client_1c", cash_containers=["webcheck"], access={"type": "vnc", "port": 5900})
    text = json.dumps(nodes, ensure_ascii=False)
    assert "topsecret" not in text and "Пароль" not in text
    by_id = {node["id"]: node for node in nodes}
    assert by_id["hall-08"]["parent"] == "halls" and by_id["pc-180-88"]["parent"] == "hall-08"
    assert by_id["pc-180-71"]["hosts"] == ["client_1c", "webcheck"] and by_id["pc-180-71"]["access"] == [{"type": "vnc", "port": 5900}]
    assert by_id["pos-180-89"]["kind"] == "infrastructure" and "access" not in by_id["pos-180-89"]


def test_reimport_keeps_hand_made_fields_and_other_nodes():
    nodes = lanstate.to_nodes(lanstate.parse(lanstate.decode(MAP)), client="client_1c")
    model = lanstate.merge(MODEL, nodes)
    assert api_runner.validate_model(model) == []
    for node in model["nodes"]:
        if node["id"] == "pc-180-88":
            node["access"] = [{"type": "vnc", "port": 5900, "credential": "HALL_VNC"}]
    again = lanstate.merge(model, lanstate.to_nodes(lanstate.parse(lanstate.decode(MAP)), client="client_1c"))
    by_id = {node["id"]: node for node in again["nodes"]}
    assert by_id["pc-180-88"]["access"][0]["credential"] == "HALL_VNC"
    assert "srv" in by_id and len(again["nodes"]) == len(model["nodes"])


def test_node_validation_and_dsl():
    ids = {"operator": "people"}
    assert api_runner.validate_node({"kind": "infrastructure", "users": ["operator"], "access": [{"type": "rdp", "credential": "X"}]}, ids) == []
    problems = api_runner.validate_node({"kind": "box", "users": ["nobody"], "access": [{"type": "telnet"}, {"type": "vnc", "port": 0, "password": "x"}]}, ids)
    assert any("kind" in p for p in problems) and any("nobody" in p for p in problems)
    assert any("type" in p for p in problems) and any("port" in p for p in problems) and any("password" in p for p in problems)
    model = lanstate.merge(MODEL, lanstate.to_nodes(lanstate.parse(lanstate.decode(MAP)), client="client_1c",
                                                    access={"type": "vnc", "port": 5900}))
    for node in model["nodes"]:
        if node.get("users") is not None:
            node["users"] = ["operator"]
    text = c4.to_structurizr({"id": "prod", "title": "PROD", "model": model})
    assert 'd_pos_180_89 = infrastructureNode "POS (1)"' in text
    assert '"users" "operator"' in text and '"remote" "vnc"' in text and "containerInstance c_client_1c" in text
    assert text.count("{") == text.count("}")


def test_guacamole_data_is_signed_and_encrypted():
    key = bytes.fromhex("00112233445566778899aabbccddeeff")
    data = remote.sign_and_encrypt({"username": "u", "connections": {"Каса": {"protocol": "vnc"}}}, key)
    assert remote.decrypt(data, key)["connections"]["Каса"]["protocol"] == "vnc"
    other = bytes.fromhex("ffeeddccbbaa99887766554433221100")
    try:
        remote.decrypt(data, other)
        raise AssertionError("another key must not open the data")
    except ValueError:
        pass
    node = {"ip": ["192.168.180.88"]}
    view = remote.parameters(node, {"type": "vnc", "port": 5900, "credential": "HALL"}, {"HALL": "pw"}, read_only=True)
    assert view == {"hostname": "192.168.180.88", "port": "5900", "password": "pw", "read-only": "true", "cursor": "remote"}
    tuned = remote.parameters(node, {"type": "vnc"}, {}, read_only=True, options={"vnc_cursor": "local", "vnc_encodings": "zrle raw"})
    assert tuned["cursor"] == "local" and tuned["encodings"] == "zrle raw" and tuned["port"] == "5900"
    rdp = remote.parameters(node, {"type": "rdp", "user_secret": "U"}, {"U": "admin"}, read_only=False)
    assert rdp["username"] == "admin" and "password" not in rdp and "read-only" not in rdp and rdp["ignore-cert"] == "true"
    assert remote.allowed("192.168.105.43", "") and remote.allowed("192.168.105.43", "10.0.0.0/8, 192.168.105.0/24")
    assert not remote.allowed("172.17.0.1", "192.168.105.0/24")


def _app() -> FastAPI:
    app = FastAPI()
    from app.api.environments import router
    app.include_router(router)
    modules.install(app)
    return app


def _cleanup() -> None:
    with SessionLocal() as db:
        db.execute(delete(LabEnvironmentVersion).where(LabEnvironmentVersion.environment_id == "remote-test"))
        db.execute(delete(AuditEvent).where(AuditEvent.environment == "remote-test"))
        for model, key in ((LabEnvironment, "remote-test"), (LabSecret, "REMOTE_TEST_VNC")):
            row = db.get(model, key)
            if row:
                db.delete(row)
        db.commit()


def test_module_settings_are_validated():
    assert modules.validate({}) == []
    assert modules.validate({"modules": {"remote": {"enabled": True, "allow_control": True, "vnc_cursor": "local"}}}) == []
    problems = modules.validate({"modules": {"remote": {"enabled": "yes", "vnc_cursor": "sideways", "nope": 1}, "ghost": {}}})
    assert any("enabled" in p for p in problems) and any("vnc_cursor" in p for p in problems)
    assert any("nope" in p for p in problems) and any("ghost" in p for p in problems)
    config = modules.modules()["remote"].config({"modules": {"remote": {"enabled": True}}})
    assert config["enabled"] is True and config["allow_control"] is False and config["vnc_cursor"] == "auto"


def test_import_endpoint_and_remote_module_of_a_contour(monkeypatch):
    _cleanup()
    with SessionLocal() as db:
        db.add(LabEnvironment(id="remote-test", title="Remote test", revision=1, position=99, model=MODEL))
        if not db.get(LabSecret, "REMOTE_TEST_VNC"):
            db.add(LabSecret(name="REMOTE_TEST_VNC", value="vnc-pass"))
        db.commit()
    client = TestClient(_app())
    base = "/api/v1/lab/environments/remote-test/modules/remote"
    try:
        content = base64.b64encode(MAP).decode()
        answer = client.post("/api/v1/lab/environments/remote-test/import-lanstate",
                             json={"content": content, "client": "client_1c", "cash": ["webcheck", "nope"],
                                   "access": {"type": "vnc", "port": 5900, "credential": "REMOTE_TEST_VNC"}})
        assert answer.status_code == 200, answer.text
        body = answer.json()
        assert body["problems"] == [] and body["summary"]["halls"] == 2 and body["summary"]["pos"] == 1
        assert "topsecret" not in answer.text
        assert client.put("/api/v1/lab/environments/remote-test", json={"model": body["model"], "revision": 1}).status_code == 200
        assert client.get(f"{base}/nodes").status_code == 409  # the module is off for the contour by default
        bad = client.put("/api/v1/lab/environments/remote-test",
                         json={"model": {**body["model"], "modules": {"remote": {"enabled": "1"}}}, "revision": 2})
        assert bad.status_code == 400 and "modules.remote.enabled" in bad.text
        model = {**body["model"], "modules": {"remote": {"enabled": True}}}
        assert client.put("/api/v1/lab/environments/remote-test", json={"model": model, "revision": 2}).status_code == 200
        listed = {item["id"]: item for item in client.get("/api/v1/lab/environments/remote-test/modules").json()}
        assert listed["remote"]["config"]["enabled"] is True and "remote.control" in listed["remote"]["permissions"]
        nodes = client.get(f"{base}/nodes").json()["nodes"]
        operator = next(node for node in nodes if node["id"] == "pc-180-88")
        assert operator["path"] == ["Прокати", "Прокат №08"] and operator["access"][0]["credential_set"] is True
        assert not any(node["id"].startswith("pos") for node in nodes)
        monkeypatch.setattr(remote, "tcp_open", lambda host, port, timeout: host.endswith(".88"))
        assert client.post(f"{base}/check", json={}).json()["open"] == {"pc-180-88": True, "pc-180-71": False}
        monkeypatch.delenv(remote.KEY_ENV, raising=False)
        assert client.post(f"{base}/connect", json={"node": "pc-180-88"}).status_code == 503
        key = "00112233445566778899aabbccddeeff"
        monkeypatch.setenv(remote.KEY_ENV, key)
        sent = {}

        def fake_post(url, data, timeout):
            sent.update(remote.decrypt(data["data"], bytes.fromhex(key)))
            return httpx.Response(200, json={"authToken": "TOKEN1", "dataSource": "json"})

        monkeypatch.setattr(remote_module.httpx, "post", fake_post)
        opened = client.post(f"{base}/connect", json={"node": "pc-180-88", "control": True})
        assert opened.status_code == 200, opened.text
        result = opened.json()
        assert result["read_only"] is True  # control is off for the contour
        name = next(iter(sent["connections"]))
        assert name == "pc-180-88 VNC view" and name.isascii()  # the browser part of Guacamole encodes it with btoa
        prefix = "/guacamole/#/client/"
        assert result["url"].startswith(prefix) and result["url"].endswith("?token=TOKEN1")
        assert base64.b64decode(result["url"][len(prefix):].split("?")[0]).decode("latin-1") == f"{name}\0c\0json"
        assert result["title"] == "Оператор 6 · VNC · перегляд"
        parameters = next(iter(sent["connections"].values()))["parameters"]
        assert parameters["password"] == "vnc-pass" and parameters["read-only"] == "true" and "vnc-pass" not in opened.text
        model["modules"]["remote"].update({"allow_control": True, "vnc_cursor": "remote"})
        assert client.put("/api/v1/lab/environments/remote-test", json={"model": model, "revision": 3}).status_code == 200
        controlled = client.post(f"{base}/connect", json={"node": "pc-180-88", "control": True}).json()
        parameters = next(iter(sent["connections"].values()))["parameters"]
        assert controlled["read_only"] is False and "read-only" not in parameters and parameters["cursor"] == "remote"
        log = client.get(f"{base}/log").json()
        assert [item["read_only"] for item in log[:2]] == [False, True] and log[0]["node"] == "pc-180-88"
        assert "vnc-pass" not in json.dumps(log, default=str)
        secrets = {row["name"]: row for row in client.get("/api/v1/lab/secrets").json()}
        assert "remote-test: віддалений доступ" in secrets["REMOTE_TEST_VNC"]["used_by"]
        model["modules"]["remote"]["allowed_clients"] = "10.9.9.0/24"
        assert client.put("/api/v1/lab/environments/remote-test", json={"model": model, "revision": 4}).status_code == 200
        assert client.post(f"{base}/check", json={}).status_code == 403
    finally:
        _cleanup()


# ---------------------------------------------------------------- 1.68.0: the password of a node from its panel


def test_password_of_a_node_from_its_panel(monkeypatch):
    from app import secret_store
    from app.secret_store.base import SecretBackend

    class Vault(SecretBackend):
        id, title, external = "fake", "Fake vault", True
        data: dict = {}

        def read(self, name):
            return self.data.get(name)

        def write(self, name, value):
            self.data[name] = value

        def delete(self, name):
            self.data.pop(name, None)

        def status(self):
            return {"ready": True, "detail": "ok"}

    vault = Vault()
    vault.data = {}
    secret_store.set_backend(vault)
    own = "remote.remote-test.pc-1.vnc"
    model = {"nodes": [
        {"id": "hall", "name": "Зал", "kind": "infrastructure"},
        {"id": "pc-1", "name": "Каса 1", "parent": "hall", "ip": ["10.0.0.1"], "access": [{"type": "vnc", "port": 5900}]},
        {"id": "pc-2", "name": "Каса 2", "parent": "hall", "ip": ["10.0.0.2"], "access": [{"type": "vnc", "credential": "REMOTE_TEST_HALL"}]},
        {"id": "pc-3", "name": "Каса 3", "parent": "hall", "ip": ["10.0.0.3"], "access": [{"type": "vnc", "credential": "REMOTE_TEST_HALL"}]},
    ], "modules": {"remote": {"enabled": True}}}

    def cleanup():
        _cleanup()
        with SessionLocal() as db:
            for name in (own, "REMOTE_TEST_HALL"):
                row = db.get(LabSecret, name)
                if row:
                    db.delete(row)
            db.commit()

    cleanup()
    with SessionLocal() as db:
        db.add(LabEnvironment(id="remote-test", title="Remote test", revision=1, position=99, model=model))
        db.commit()
    client = TestClient(_app())
    base = "/api/v1/lab/environments/remote-test/modules/remote"
    try:
        state = client.get(f"{base}/nodes/pc-1/password").json()
        assert state["credential"] == own and state["own"] is True and state["set"] is False and state["store"] == "Fake vault"
        assert client.get(f"{base}/nodes/ghost/password").status_code == 404
        assert client.get(f"{base}/nodes/hall/password").status_code == 400          # no remote access
        assert client.put(f"{base}/nodes/pc-1/password", json={"password": ""}).status_code == 400
        saved = client.put(f"{base}/nodes/pc-1/password", json={"index": 0, "password": "vnc-own1"})
        assert saved.status_code == 200, saved.text
        assert saved.json()["set"] is True and "vnc-own1" not in saved.text
        assert vault.data == {own: "vnc-own1"}
        with SessionLocal() as db:
            assert db.get(LabSecret, own).value == ""                             # only the catalogue in the database
        nodes = {node["id"]: node for node in client.get(f"{base}/nodes").json()["nodes"]}
        assert nodes["pc-1"]["access"][0]["credential_set"] is True and nodes["pc-1"]["access"][0]["own"] is True
        assert nodes["pc-2"]["access"][0]["credential"] == "REMOTE_TEST_HALL" and nodes["pc-2"]["access"][0]["credential_set"] is False
        # the connection takes the node's own password
        key = "00112233445566778899aabbccddeeff"
        monkeypatch.setenv(remote.KEY_ENV, key)
        sent = {}

        def fake_post(url, data, timeout):
            sent.update(remote.decrypt(data["data"], bytes.fromhex(key)))
            return httpx.Response(200, json={"authToken": "T", "dataSource": "json"})

        monkeypatch.setattr(remote_module.httpx, "post", fake_post)
        opened = client.post(f"{base}/connect", json={"node": "pc-1"})
        assert opened.status_code == 200 and opened.json()["password_from_secret"] is True
        assert next(iter(sent["connections"].values()))["parameters"]["password"] == "vnc-own1"
        # a shared secret: replaced for every node using it, removed only in «Контури → Секрети»
        shared = client.put(f"{base}/nodes/pc-2/password", json={"password": "hall-pw"}).json()
        assert shared["own"] is False and shared["shared_with"] == ["pc-3"] and vault.data["REMOTE_TEST_HALL"] == "hall-pw"
        assert client.delete(f"{base}/nodes/pc-2/password").status_code == 409
        secrets = {row["name"]: row for row in client.get("/api/v1/lab/secrets").json()}
        assert any("вузол Каса 1" in place for place in secrets[own]["used_by"])
        assert not any(name.startswith("remote.remote-test.pc-3") for name in secrets)  # unset own secrets are not listed
        # 1.70.1: a password typed into the name field is never saved in the model (nor repeated in the answer)
        typed = {**model, "nodes": [{**node, "access": [{"type": "vnc", "credential": "typed-Pass-123"}]} if node["id"] == "pc-1" else node
                                    for node in model["nodes"]]}
        refused = client.put("/api/v1/lab/environments/remote-test", json={"model": typed, "revision": 1})
        assert refused.status_code == 400 and "nodes.pc-1.access[0].credential" in refused.text and "typed-Pass-123" not in refused.text
        with SessionLocal() as db:
            assert db.get(LabEnvironment, "remote-test").revision == 1
        assert client.put("/api/v1/lab/environments/remote-test", json={"model": model, "revision": 1}).status_code == 200
        removed = client.delete(f"{base}/nodes/pc-1/password?index=0").json()
        assert removed["set"] is False and own not in vault.data
        log = client.get(f"{base}/log").json()
        assert [item["action"] for item in log[:3]] == ["remote.password", "remote.password", "remote.connect"]
        assert [item.get("set") for item in log[:2]] == [False, True] and "hall-pw" not in json.dumps(log, default=str)
    finally:
        cleanup()
        secret_store.set_backend(None)


def test_layout_of_the_diagram_is_validated():
    """1.78.0: hand-made positions of blocks: {view: {element: [x, y]}}."""
    from app.api.environments import _layout_problems

    assert _layout_problems({}) == []
    assert _layout_problems({"layout": {"context::TB": {"client": [10, 20.5]}}}) == []
    assert _layout_problems({"layout": []})
    assert _layout_problems({"layout": {"context::TB": {"client": [10]}}})
    assert _layout_problems({"layout": {"context::TB": {"client": ["1", 2]}}})
    assert _layout_problems({"layout": {"context::TB": {"client": [True, 2]}}})
    assert _layout_problems({"layout": {"deployment::TB": {"node:hall": [0, 0, 400, 300], "pc": [1, 2, 120, 80]}}}) == []   # 1.81.0
    assert _layout_problems({"layout": {"deployment::TB": {"pc": [1, 2, 0, 80]}}})
    assert _layout_problems({"layout": {"deployment::TB": {"pc": [1, 2, 3]}}})


def test_secrets_of_integration_parameters(monkeypatch):
    """1.85.0: a parameter «секрет» of a system type: own secret of the element in the store, shown only with secrets.reveal."""
    from types import SimpleNamespace

    from app import secret_store
    from app.secret_store.base import SecretBackend
    from app.services.audit import AuditEvent as Event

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

    vault = Vault()
    secret_store.set_backend(vault)
    own = "param.remote-test.sms.password"
    model = {"systems": [{"id": "sms", "name": "SMS", "external": True, "system_type": "sms", "params": {"provider": "TurboSMS", "gateway_url": "https://api.turbosms.ua"}}]}

    def cleanup():
        _cleanup()
        with SessionLocal() as db:
            for name in (own, "param.remote-test.sms.login"):
                row = db.get(LabSecret, name)
                if row:
                    db.delete(row)
            db.commit()

    cleanup()
    with SessionLocal() as db:
        db.add(LabEnvironment(id="remote-test", title="Remote test", revision=1, position=99, model=model))
        db.commit()
    client = TestClient(_app())
    base = "/api/v1/lab/environments/remote-test/elements/sms/secrets"
    try:
        state = client.get(f"{base}/password").json()
        assert state["credential"] == own and state["own"] and not state["set"] and state["can_reveal"]
        assert client.get(f"{base}/provider").status_code == 400                 # not a secret parameter
        assert client.get("/api/v1/lab/environments/remote-test/elements/ghost/secrets/password").status_code == 404
        saved = client.put(f"{base}/password", json={"value": "sms-Pa55"})
        assert saved.status_code == 200 and saved.json()["set"] and "sms-Pa55" not in saved.text
        assert vault.data == {own: "sms-Pa55"}
        revealed = client.post(f"{base}/password/reveal")
        assert revealed.status_code == 200 and revealed.json() == {"value": "sms-Pa55"} and revealed.headers["cache-control"] == "no-store"
        # a person without secrets.reveal: no value
        class Deny:
            def __init__(self, app):
                self.app = app

            async def __call__(self, scope, receive, send):
                if scope["type"] == "http":
                    scope.setdefault("state", {})["identity"] = SimpleNamespace(roles=["developer"])
                await self.app(scope, receive, send)

        guarded = _app()
        guarded.add_middleware(Deny)
        denied = TestClient(guarded).post(f"{base}/password/reveal")
        assert denied.status_code == 403 and "sms-Pa55" not in denied.text
        assert TestClient(guarded).put(f"{base}/password", json={"value": "x"}).status_code == 403
        with SessionLocal() as db:
            actions = sorted(row.action for row in db.query(Event).filter(Event.environment == "remote-test"))
        assert actions == ["secret.reveal", "secret.set"]
        # a password typed into the parameter itself is never saved in the model
        typed = {"systems": [{**model["systems"][0], "params": {**model["systems"][0]["params"], "password": "typed-Pass"}}]}
        refused = client.put("/api/v1/lab/environments/remote-test", json={"model": typed, "revision": 1})
        assert refused.status_code == 400 and "systems.sms.params.password" in refused.text and "typed-Pass" not in refused.text
        secrets = {row["name"]: row for row in client.get("/api/v1/lab/secrets").json()}
        assert any("Пароль шлюзу" in place for place in secrets[own]["used_by"])
        removed = client.delete(f"{base}/password").json()
        assert not removed["set"] and own not in vault.data
    finally:
        cleanup()
        secret_store.set_backend(None)
