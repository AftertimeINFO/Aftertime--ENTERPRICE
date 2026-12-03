"""Types of systems of the contour models (Aftertime 1.84.0): the parameters an integration with each system needs."""

from app.services import c4_types


def test_default_types_cover_the_integrations_of_ski_hire():
    keys = {item["key"] for item in c4_types.DEFAULT_TYPES}
    assert {"diia", "hms", "skidata", "bills", "event-store", "itsm", "poll", "reservation-web", "webcheck", "pos-terminal", "sms"} <= keys
    types, errors = c4_types.normalize(c4_types.DEFAULT_TYPES)
    assert not errors and types == [{**item, "params": [dict(param) for param in item["params"]]} for item in c4_types.DEFAULT_TYPES]


def test_a_person_edits_the_types():
    types, errors = c4_types.normalize([{"key": "clickup", "title": "ClickUp", "params": [
        {"key": "workspace", "title": "Workspace", "required": True}, {"key": "token", "kind": "secret"},
        {"key": "mode", "kind": "select", "options": " , "}]}])
    assert errors == ["Тип 1, параметр mode: для вибору потрібні варіанти"]
    types, errors = c4_types.normalize([{"key": "clickup", "title": "ClickUp", "params": [{"key": "mode", "kind": "select", "options": "a, b"}]}])
    assert not errors and types[0]["params"][0]["options"] == ["a", "b"]
    _, errors = c4_types.normalize([{"key": "Bad", "title": ""}, {"key": "x", "title": "X", "params": [{"key": "a"}, {"key": "a"}]}])
    assert any("ключ" in error for error in errors) and any("потрібна назва" in error for error in errors) and any("без повторів" in error for error in errors)
    assert c4_types.normalize([])[1] == ["Потрібен хоча б один тип"]


def test_missing_required_parameters_of_a_system():
    types = c4_types.DEFAULT_TYPES
    assert c4_types.missing({"system_type": "diia", "params": {"gateway": "http://x"}}, types) == ["Токен шлюзу (ДияТокенШлюза)"]
    assert c4_types.missing({"system_type": "diia", "params": {"gateway": "http://x", "token": "diia.token"}}, types) == []
    assert c4_types.missing({"name": "без типу"}, types) == []
