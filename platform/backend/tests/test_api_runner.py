import json
from xml.etree import ElementTree

import httpx
import pytest

from app.services import api_runner as r

TEMPLATE = """
id: demo.ordercost
title: Розрахунок за кодом
system: b24
vars: {date: "{{today}}"}
steps:
  - name: список
    request: {method: GET, path: serviceslist/}
    expect:
      status: 200
      json:
        - {path: $.Result, equals: OK}
        - {path: "$.Answer.services[*]", each: [{path: $.id, type: string}, {path: $.additional, type: boolean}]}
    capture: {main: "$.Answer.services[?(@.additional==false)]"}
  - name: вартість
    request: {method: POST, path: /ordercost/, json: {date: "{{date}}", lines: [{service_id: "{{main.id}}", amount: 2}]}}
    expect:
      status: 200
      json:
        - {path: "$.Answer.lines[0].service_id", equals: "{{main.id}}"}
        - {path: "$.Answer.total", gt: 0}
"""

SERVICES = {"Result": "OK", "Answer": {"services": [{"id": "A1/G", "additional": True}, {"id": "A1", "additional": False}]}}


def handler(seen):
    def respond(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path.endswith("/serviceslist/"):
            return httpx.Response(200, content=("﻿" + json.dumps(SERVICES)).encode())
        body = json.loads(request.content)
        line = body["lines"][0]
        return httpx.Response(200, json={"Result": "OK", "Answer": {"lines": [{"service_id": line["service_id"]}], "total": 100}})
    return respond


def endpoint(**extra):
    data = {"id": "gw", "title": "Шлюз", "system": "b24", "url": "https://gw.example/base/", "auth": {"type": "apikey", "secret": "KEY"}}
    data.update(extra)
    return r.endpoints_of({"endpoints": [data]})[0]


def context(readonly=False):
    return r.Context(secrets={"KEY": "s3cret"}, certificates={}, variables={}, readonly=readonly)


def test_template_runs_steps_with_capture_and_key():
    seen = []
    client = httpx.Client(transport=httpx.MockTransport(handler(seen)))
    case = r.run_template(r.parse_template(TEMPLATE), endpoint(), context(), client)
    assert case["status"] == "passed", case
    assert [step["status"] for step in case["steps"]] == ["passed", "passed"]
    assert str(seen[0].url) == "https://gw.example/base/serviceslist/"
    assert seen[1].headers["apikey"] == "s3cret"
    assert json.loads(seen[1].content)["lines"][0]["service_id"] == "A1"


def test_failed_check_stops_and_says_why():
    source = TEMPLATE.replace("gt: 0", "gt: 1000")
    client = httpx.Client(transport=httpx.MockTransport(handler([])))
    case = r.run_template(r.parse_template(source), endpoint(), context(), client)
    assert case["status"] == "failed"
    assert "$.Answer.total = 100" in case["message"]


def test_mutating_template_is_skipped_on_readonly_contour():
    source = TEMPLATE.replace("system: b24", "system: b24\nmutates: true")
    case = r.run_template(r.parse_template(source), endpoint(), context(readonly=True))
    assert case["status"] == "skipped"


def test_missing_secret_is_broken_not_failed():
    case = r.run_template(r.parse_template(TEMPLATE), endpoint(auth={"type": "apikey", "secret": "NONE"}), context())
    assert case["status"] == "broken" and "NONE" in case["message"]


def test_validation_names_the_place():
    with pytest.raises(r.TemplateError) as error:
        r.parse_template("id: X\ntitle: t\nsystem: b24\nsteps: [{request: {method: FETCH}}]")
    text = str(error.value)
    assert "id:" in text and "steps[0].request.method" in text and "path" in text


def test_jsonpath_subset():
    doc = {"a": [{"k": 1, "n": "x"}, {"k": 2, "n": "y"}], "b": {"c d": 5}}
    assert r.jsonpath(doc, "$.a[*].k") == [1, 2]
    assert r.jsonpath(doc, "$.a[-1].n") == ["y"]
    assert r.jsonpath(doc, "$.a[?(@.k>1)].n") == ["y"]
    assert r.jsonpath(doc, "$.a[?(@.n=~'^x')]") == [{"k": 1, "n": "x"}]
    assert r.jsonpath(doc, "$['b']['c d']") == [5]
    assert r.jsonpath(doc, "$.missing") == []
    assert r.jsonpath(doc, "$.a[?(@.k>=1 && @.n=='y')].k") == [2]


def test_template_limited_to_environments_is_skipped_elsewhere():
    source = TEMPLATE.replace("system: b24", "system: b24\nenvironments: [dev]")
    ctx = context()
    ctx.environment = "prod"
    assert r.run_template(r.parse_template(source), endpoint(), ctx)["status"] == "skipped"


def test_render_keeps_type_of_whole_placeholder():
    scope = {"n": 2, "o": {"id": "Z"}, "l": [1, 2]}
    assert r.render("{{n}}", scope) == 2
    assert r.render("id={{o.id}}", scope) == "id=Z"
    assert r.render({"x": ["{{l[1]}}"]}, scope) == {"x": [2]}
    with pytest.raises(r.TemplateError):
        r.render("{{nope}}", scope)


def test_plan_pairs_templates_with_api_endpoints_of_their_system_and_policies_once():
    model = {"endpoints": [
        {"id": "https", "system": "b24", "url": "https://h/x", "role": "api"},
        {"id": "http", "system": "b24", "url": "http://h/x", "role": "api"},
        {"id": "closed", "system": "b24", "url": "http://h:9080/x", "role": "policy", "expect": {"refused": True}},
        {"id": "other", "system": "web", "url": "http://w", "role": "api"},
    ]}
    pairs = r.plan([r.parse_template(TEMPLATE)], r.endpoints_of(model))
    assert [(t and t["id"], e.id) for t, e in pairs] == [("demo.ordercost", "https"), ("demo.ordercost", "http"), (None, "closed")]


def test_model_validation():
    problems = r.validate_model({"containers": [{"id": "c"}], "nodes": [{"id": "n", "hosts": ["c", "zz"]}],
                                 "relations": [{"from": "c", "to": "q"}],
                                 "endpoints": [{"id": "e", "url": "ftp://x", "role": "policy"}]})
    joined = " | ".join(problems)
    assert "zz" in joined and "relations[0].to" in joined and "http://" in joined and "expect" in joined


def test_reports_ctrf_junit_allure():
    client = httpx.Client(transport=httpx.MockTransport(handler([])))
    ok = r.run_template(r.parse_template(TEMPLATE), endpoint(), context(), client)
    bad = r.run_template(r.parse_template(TEMPLATE), endpoint(id="plain", url="http://h/b", auth={}), context(),
                         httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(500, text="boom"))))
    env = {"id": "dev", "title": "DEV"}
    ctrf = r.to_ctrf("run1", env, [ok, bad])
    assert ctrf["reportFormat"] == "CTRF" and ctrf["results"]["summary"]["tests"] == 2 and ctrf["results"]["summary"]["failed"] == 1
    root = ElementTree.fromstring(r.to_junit(env, [ok, bad]))
    assert root.get("tests") == "2" and root.get("failures") == "1"
    allure = r.to_allure("run1", env, [ok, bad])
    assert len(allure) == 1 and allure[0]["fullName"] == "api.demo.ordercost" and allure[0]["status"] == "failed"
    assert len(allure[0]["steps"]) == 2
