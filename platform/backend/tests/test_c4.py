from app.services import api_runner, c4

MODEL = {
    "people": [{"id": "client", "name": "Клієнт", "description": "Бронює"}],
    "systems": [{"id": "ski", "name": "SKI \"HIRE\""}, {"id": "crm", "name": "CRM", "external": True}],
    "containers": [{"id": "web", "system": "ski", "name": "Веб", "technology": "Node"}, {"id": "b24", "system": "ski", "name": "B24"}],
    "nodes": [{"id": "host", "name": "Хост", "ip": ["10.0.0.1"], "hosts": ["b24"]},
              {"id": "docker", "parent": "host", "name": "Docker", "hosts": ["web"]}],
    "relations": [{"from": "client", "to": "web", "description": "Бронює"}, {"from": "web", "to": "b24", "description": "API", "technology": "HTTPS"},
                  {"from": "b24", "to": "crm", "description": "Профілі"}, {"from": "web", "to": "ski", "description": "власна система"}],
}


def test_structurizr_dsl_has_all_levels():
    text = c4.to_structurizr({"id": "dev", "title": "DEV", "description": "Розробка", "model": MODEL})
    assert 'p_client = person "Клієнт"' in text
    assert 's_ski = softwareSystem "SKI \\"HIRE\\""' in text
    assert 'c_web = container "Веб" "" "Node"' in text
    assert 'c_web -> c_b24 "API" "HTTPS"' in text
    assert "c_web -> s_ski" not in text  # a relation to its own parent is not allowed in Structurizr
    assert 'deploymentEnvironment "DEV"' in text and "containerInstance c_b24" in text and '"ip" "10.0.0.1"' in text
    assert "systemContext s_ski" in text and "container s_ski" in text and "deployment s_ski" in text
    assert text.count("{") == text.count("}")


def test_focus_and_validation():
    assert c4.focus_system(MODEL) == "ski"
    assert c4.focus_system({**MODEL, "focus": "crm"}) == "crm"
    problems = api_runner.validate_model({**MODEL, "focus": "nope", "containers": [{"id": "x", "system": "zz"}]})
    assert any("focus" in item for item in problems) and any("containers[0].system" in item for item in problems)
