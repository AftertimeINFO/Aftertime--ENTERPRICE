"""API tests written by a person as YAML templates, run against the entry points of a contour.

A template (see docs/api-templates.md)::

    id: b24-ordercost-codes          # unique, latin
    title: /ordercost/ by service code
    system: b24                      # which entry points of the contour it calls (endpoint.system)
    mutates: false                   # true - changes data: never run on a read-only contour
    vars: {date: "{{today}}"}
    steps:
      - name: services
        request: {method: GET, path: serviceslist/}
        expect:
          status: 200
          json:
            - {path: $.Result, equals: OK}
            - {path: "$.Answer.services[*]", each: [{path: $.id, type: string}]}
        capture: {main: "$.Answer.services[?(@.additional==false)]"}
      - name: cost
        request: {method: POST, path: ordercost/, json: {date: "{{date}}", lines: [{service_id: "{{main.id}}", amount: 2}]}}
        expect: {status: 200, json: [{path: "$.Answer.lines[0].service_id", equals: "{{main.id}}"}]}

The same template runs once for every entry point of its system that the contour marks ``role: api`` (for
example the https gateway with a key and the http publication without one).  Entry points marked
``role: policy`` are checked against the architecture instead: the answer they must give (``expect.status``)
or that they must refuse the connection (``expect.refused``) - an http port that must stay closed.

The result of a run is kept in the CTRF JSON format (Common Test Report Format) and as JUnit XML, and is
imported into the reports of Aftertime as a launch, so the tests have the history of any other test.
"""

from __future__ import annotations

import json
import re
import ssl
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any
from xml.sax.saxutils import escape, quoteattr

import httpx
import yaml

TEMPLATE_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{1,110}$")
METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
OPS = {"equals", "notEquals", "matches", "type", "exists", "minLength", "maxLength", "gt", "gte", "lt", "lte",
       "in", "contains", "each", "count"}
TYPES = {"string", "number", "integer", "boolean", "array", "object", "null"}
MAX_BODY = 20_000


class TemplateError(ValueError):
    """The template cannot be run as written; the message says where."""


# ---------------------------------------------------------------- parsing


def parse_template(source: str) -> dict[str, Any]:
    try:
        data = yaml.safe_load(source)
    except yaml.YAMLError as error:
        raise TemplateError(f"YAML: {error}") from error
    if not isinstance(data, dict):
        raise TemplateError("Шаблон має бути об'єктом YAML (id, title, system, steps)")
    errors = validate_template(data)
    if errors:
        raise TemplateError("; ".join(errors))
    return data


def validate_template(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if not TEMPLATE_ID.match(str(data.get("id") or "")):
        errors.append("id: латиниця в нижньому регістрі, цифри, . _ - (2-110 символів)")
    if not str(data.get("title") or "").strip():
        errors.append("title: назва тесту обов'язкова")
    if not str(data.get("system") or "").strip():
        errors.append("system: до якої системи контуру звертається тест (наприклад b24)")
    if "environments" in data and not (isinstance(data["environments"], list) and all(isinstance(item, str) for item in data["environments"])):
        errors.append("environments: список id контурів, на яких тест має сенс (наприклад [dev, test])")
    if "vars" in data and not isinstance(data["vars"], dict):
        errors.append("vars: має бути об'єктом")
    steps = data.get("steps")
    if not isinstance(steps, list) or not steps:
        errors.append("steps: потрібен хоча б один крок")
        return errors
    for index, step in enumerate(steps):
        where = f"steps[{index}]"
        if not isinstance(step, dict):
            errors.append(f"{where}: має бути об'єктом")
            continue
        request = step.get("request")
        if not isinstance(request, dict):
            errors.append(f"{where}.request: обов'язковий")
        else:
            if str(request.get("method", "GET")).upper() not in METHODS:
                errors.append(f"{where}.request.method: {request.get('method')}")
            if not request.get("path") and not request.get("url"):
                errors.append(f"{where}.request: потрібен path (відносно адреси точки входу) або url")
        expect = step.get("expect") or {}
        if not isinstance(expect, dict):
            errors.append(f"{where}.expect: має бути об'єктом")
        else:
            for position, check in enumerate(expect.get("json") or []):
                errors += [f"{where}.expect.json[{position}]: {problem}" for problem in validate_check(check)]
        capture = step.get("capture") or {}
        if not isinstance(capture, dict):
            errors.append(f"{where}.capture: має бути об'єктом name: $.path")
    return errors


def validate_check(check: Any) -> list[str]:
    if not isinstance(check, dict) or not isinstance(check.get("path"), str):
        return ["потрібен path ($...)"]
    if not check["path"].startswith("$"):
        return ["path має починатися з $"]
    unknown = set(check) - OPS - {"path", "name"}
    problems = [f"невідома перевірка {name} (є: {', '.join(sorted(OPS))})" for name in sorted(unknown)]
    if "type" in check and check["type"] not in TYPES:
        problems.append(f"type: {check['type']} (є: {', '.join(sorted(TYPES))})")
    if "each" in check:
        if not isinstance(check["each"], list):
            problems.append("each: список перевірок для кожного елемента")
        else:
            for nested in check["each"]:
                problems += [f"each: {problem}" for problem in validate_check(nested)]
    return problems


# ---------------------------------------------------------------- JSONPath (subset)


_TOKEN = re.compile(r"\.\.|\.([A-Za-z_Ѐ-ӿ][\wЀ-ӿ-]*)|\[(\*|-?\d+|'[^']*'|\"[^\"]*\"|\?\(.*?\))\]|\.\*")
_FILTER = re.compile(r"^\?\(\s*@((?:\.[\wЀ-ӿ-]+)+)\s*(?:(==|!=|>=|<=|>|<|=~)\s*(.+?))?\s*\)$")


def _literal(text: str) -> Any:
    text = text.strip()
    if text[:1] in "'\"" and text[-1:] == text[:1]:
        return text[1:-1]
    try:
        return json.loads(text)
    except ValueError:
        return text


def _condition(item: Any, expression: str) -> bool:
    match = _FILTER.match(f"?({expression.strip()})")
    if not match:
        raise TemplateError(f"фільтр {expression}: підтримується @.поле, @.поле==значення, != > < >= <= =~, && між умовами")
    fields, operator, raw = match.group(1).strip(".").split("."), match.group(2), match.group(3)
    value = _literal(raw) if raw is not None else None
    current: Any = item
    for name in fields:
        current = current.get(name) if isinstance(current, dict) else None
    if operator is None:
        return current not in (None, False, "", [], {})
    if operator == "==":
        return current == value
    if operator == "!=":
        return current != value
    if operator == "=~":
        return isinstance(current, str) and re.search(str(value), current) is not None
    try:
        return {">": current > value, "<": current < value, ">=": current >= value, "<=": current <= value}[operator]
    except TypeError:
        return False


def _filter(items: list[Any], expression: str) -> list[Any]:
    inner = expression[2:-1] if expression.startswith("?(") and expression.endswith(")") else expression
    conditions = inner.split("&&")
    return [item for item in items if all(_condition(item, condition) for condition in conditions)]


def jsonpath(document: Any, path: str) -> list[Any]:
    """Values the path points to: $, .name, ['name'], [n], [-1], [*], .*, ?(@.a==v); a list of matches."""
    if not path.startswith("$"):
        raise TemplateError(f"шлях {path}: має починатися з $")
    rest = path[1:]
    nodes = [document]
    position = 0
    while position < len(rest):
        match = _TOKEN.match(rest, position)
        if not match:
            raise TemplateError(f"шлях {path}: не розібрано '{rest[position:]}'")
        position = match.end()
        token = match.group(0)
        if token == "..":
            raise TemplateError(f"шлях {path}: рекурсивний спуск .. не підтримується")
        name = match.group(1)
        bracket = match.group(2)
        following: list[Any] = []
        if token == ".*" or bracket == "*":
            for node in nodes:
                following += list(node.values()) if isinstance(node, dict) else node if isinstance(node, list) else []
        elif name is not None or (bracket and bracket[0] in "'\""):
            key = name if name is not None else bracket[1:-1]
            following = [node[key] for node in nodes if isinstance(node, dict) and key in node]
        elif bracket and bracket.startswith("?"):
            for node in nodes:
                following += _filter(node if isinstance(node, list) else list(node.values()) if isinstance(node, dict) else [], bracket)
        else:
            index = int(bracket)
            following = [node[index] for node in nodes if isinstance(node, list) and -len(node) <= index < len(node)]
        nodes = following
    return nodes


# ---------------------------------------------------------------- templating


_PLACEHOLDER = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


def _lookup(name: str, scope: dict[str, Any]) -> Any:
    builtins = {
        "today": lambda: date.today().isoformat(),
        "now": lambda: datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "uuid": lambda: str(uuid.uuid4()),
        "timestamp": lambda: str(int(time.time())),
    }
    if name in builtins and name not in scope:
        return builtins[name]()
    current: Any = scope
    for part in re.split(r"\.(?![^\[]*\])", name):
        index_match = re.fullmatch(r"(.+?)\[(-?\d+)\]", part)
        key, index = (index_match.group(1), int(index_match.group(2))) if index_match else (part, None)
        if isinstance(current, dict) and key in current:
            current = current[key]
        else:
            raise TemplateError(f"змінна {{{{{name}}}}} не визначена")
        if index is not None:
            if not isinstance(current, list) or not -len(current) <= index < len(current):
                raise TemplateError(f"змінна {{{{{name}}}}}: немає елемента [{index}]")
            current = current[index]
    return current


def render(value: Any, scope: dict[str, Any]) -> Any:
    """Put the values of variables into strings; "{{x}}" alone keeps the type of x."""
    if isinstance(value, str):
        whole = _PLACEHOLDER.fullmatch(value.strip())
        if whole:
            return _lookup(whole.group(1), scope)
        return _PLACEHOLDER.sub(lambda match: _text(_lookup(match.group(1), scope)), value)
    if isinstance(value, list):
        return [render(item, scope) for item in value]
    if isinstance(value, dict):
        return {key: render(item, scope) for key, item in value.items()}
    return value


def _text(value: Any) -> str:
    return value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)


# ---------------------------------------------------------------- checks


def _type_of(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object"


def _short(value: Any) -> str:
    text = _text(value)
    return text if len(text) <= 120 else text[:117] + "..."


def check_value(document: Any, check: dict[str, Any], scope: dict[str, Any]) -> list[str]:
    """Problems found by one check of a JSON answer (none - the check passed)."""
    path = check["path"]
    found = jsonpath(document, path)
    problems: list[str] = []
    expected = {key: render(value, scope) for key, value in check.items() if key not in ("path", "name", "each")}
    if "exists" in expected:
        if bool(found) != bool(expected["exists"]):
            problems.append(f"{path}: {'немає' if expected['exists'] else 'є, хоча не має бути'}")
        return problems
    if "count" in expected and len(found) != int(expected["count"]):
        problems.append(f"{path}: знайдено {len(found)}, очікувалось {expected['count']}")
    if "each" in check:
        if not found:
            problems.append(f"{path}: немає елементів для перевірки each")
        for index, item in enumerate(found):
            for nested in check["each"]:
                problems += [f"{path}[{index}] {problem}" for problem in check_value(item, nested, scope)]
                if len(problems) > 20:
                    return problems + ["... далі не перевірялось"]
    rest = {key: value for key, value in expected.items() if key != "count"}
    if not rest:
        return problems
    if not found:
        return problems + [f"{path}: значення немає у відповіді"]
    actual = found[0] if len(found) == 1 else found
    if "equals" in rest and actual != rest["equals"]:
        problems.append(f"{path} = {_short(actual)}, очікувалось {_short(rest['equals'])}")
    if "notEquals" in rest and actual == rest["notEquals"]:
        problems.append(f"{path} = {_short(actual)}, а не має дорівнювати")
    if "matches" in rest and not (isinstance(actual, str) and re.search(str(rest["matches"]), actual)):
        problems.append(f"{path} = {_short(actual)} не відповідає {rest['matches']}")
    if "type" in rest:
        kind = _type_of(actual)
        if not (kind == rest["type"] or (rest["type"] == "number" and kind == "integer")):
            problems.append(f"{path}: тип {kind}, очікувався {rest['type']}")
    for name, compare in (("gt", lambda a, b: a > b), ("gte", lambda a, b: a >= b), ("lt", lambda a, b: a < b), ("lte", lambda a, b: a <= b)):
        if name in rest:
            try:
                if not compare(actual, rest[name]):
                    problems.append(f"{path} = {_short(actual)}, очікувалось {name} {rest[name]}")
            except TypeError:
                problems.append(f"{path} = {_short(actual)} не порівнюється з {rest[name]}")
    for name, compare in (("minLength", lambda n, b: n >= b), ("maxLength", lambda n, b: n <= b)):
        if name in rest:
            size = len(actual) if isinstance(actual, (list, str, dict)) else None
            if size is None or not compare(size, int(rest[name])):
                problems.append(f"{path}: довжина {size}, {name} {rest[name]}")
    if "in" in rest and actual not in (rest["in"] or []):
        problems.append(f"{path} = {_short(actual)} не з переліку {_short(rest['in'])}")
    if "contains" in rest:
        haystack = actual if isinstance(actual, (list, str)) else _text(actual)
        if rest["contains"] not in haystack:
            problems.append(f"{path} не містить {_short(rest['contains'])}")
    return problems


# ---------------------------------------------------------------- endpoints of a contour


@dataclass
class Endpoint:
    id: str
    title: str
    system: str
    url: str
    role: str = "api"
    auth: dict[str, Any] = field(default_factory=dict)
    tls: dict[str, Any] = field(default_factory=dict)
    expect: dict[str, Any] = field(default_factory=dict)
    probe: str = ""

    @property
    def scheme(self) -> str:
        return self.url.split(":", 1)[0].lower()


def endpoints_of(model: dict[str, Any]) -> list[Endpoint]:
    result = []
    for item in model.get("endpoints") or []:
        if not isinstance(item, dict) or not item.get("id") or not item.get("url"):
            continue
        result.append(Endpoint(
            id=str(item["id"]), title=str(item.get("title") or item["id"]), system=str(item.get("system") or ""),
            url=str(item["url"]), role=str(item.get("role") or "api"), auth=item.get("auth") or {},
            tls=item.get("tls") or {}, expect=item.get("expect") or {}, probe=str(item.get("probe") or ""),
        ))
    return result


def validate_model(model: dict[str, Any]) -> list[str]:
    """Problems of a contour model that would break the API tests or the diagrams."""
    errors: list[str] = []
    if not isinstance(model, dict):
        return ["модель контуру має бути об'єктом"]
    ids: dict[str, str] = {}
    for kind in ("people", "systems", "containers", "nodes", "endpoints"):
        items = model.get(kind) or []
        if not isinstance(items, list):
            errors.append(f"{kind}: має бути списком")
            continue
        for index, item in enumerate(items):
            if not isinstance(item, dict) or not str(item.get("id") or "").strip():
                errors.append(f"{kind}[{index}]: потрібен id")
                continue
            if item["id"] in ids and kind != "endpoints":
                errors.append(f"{kind}[{index}]: id {item['id']} уже є в {ids[item['id']]}")
            ids.setdefault(item["id"], kind)
    for index, item in enumerate(model.get("relations") or []):
        if not isinstance(item, dict):
            errors.append(f"relations[{index}]: має бути об'єктом")
            continue
        for end in ("from", "to"):
            if item.get(end) not in ids:
                errors.append(f"relations[{index}].{end}: {item.get(end)} немає серед елементів")
    seen = set()
    for index, item in enumerate(model.get("endpoints") or []):
        if not isinstance(item, dict):
            continue
        if item.get("id") in seen:
            errors.append(f"endpoints[{index}]: id {item.get('id')} повторюється")
        seen.add(item.get("id"))
        url = str(item.get("url") or "")
        if not re.match(r"^https?://", url):
            errors.append(f"endpoints[{index}].url: має починатися з http:// або https://")
        if item.get("role", "api") not in ("api", "policy"):
            errors.append(f"endpoints[{index}].role: api або policy")
        if item.get("role") == "policy" and not (item.get("expect") or {}):
            errors.append(f"endpoints[{index}].expect: для policy вкажіть status або refused: true")
        auth = item.get("auth") or {}
        if auth.get("type") not in (None, "none", "apikey", "basic", "bearer"):
            errors.append(f"endpoints[{index}].auth.type: none, apikey, basic або bearer")
        if auth.get("type") in ("apikey", "bearer") and not auth.get("secret"):
            errors.append(f"endpoints[{index}].auth.secret: назва секрету з ключем")
        container = item.get("container")
        if container and ids.get(container) != "containers":
            errors.append(f"endpoints[{index}].container: {container} немає серед containers")
    if model.get("focus") and ids.get(model["focus"]) != "systems":
        errors.append(f"focus: {model['focus']} немає серед systems")
    for index, container in enumerate(model.get("containers") or []):
        if isinstance(container, dict) and ids.get(container.get("system")) != "systems":
            errors.append(f"containers[{index}].system: {container.get('system')} немає серед systems")
    for node_index, node in enumerate(model.get("nodes") or []):
        if isinstance(node, dict):
            if node.get("parent") and ids.get(node["parent"]) != "nodes":
                errors.append(f"nodes[{node_index}].parent: {node['parent']} немає серед nodes")
            for hosted in node.get("hosts") or []:
                if ids.get(hosted) != "containers":
                    errors.append(f"nodes[{node_index}].hosts: {hosted} немає серед containers")
            errors += [f"nodes[{node_index}].{problem}" for problem in validate_node(node, ids)]
    return errors


ACCESS_TYPES = {"vnc": 5900, "rdp": 3389, "ssh": 22}
SECRET_NAME = re.compile(r"^[A-Za-z0-9_.-]{1,120}$")


def validate_node(node: dict[str, Any], ids: dict[str, str]) -> list[str]:
    """1.54.0: what a deployment node may say besides its place - kind, users, remote access (no secret values)."""
    errors: list[str] = []
    if node.get("kind") not in (None, "", "node", "infrastructure"):
        errors.append("kind: node (вузол розгортання) або infrastructure (обладнання: POS, фаєрвол...)")
    if node.get("context") not in (None, True, False):
        errors.append("context: true - вкладений блок на System Context (1.57.0), false або не вказано - ні")
    users = node.get("users")
    if users is not None:
        if not isinstance(users, list):
            errors.append("users: список id людей (people), що працюють на вузлі")
        else:
            errors += [f"users: {user} немає серед people" for user in users if ids.get(user) != "people"]
    access = node.get("access")
    if access is not None:
        if not isinstance(access, list):
            return errors + ["access: список способів віддаленого доступу [{type, port, credential}]"]
        for index, item in enumerate(access):
            where = f"access[{index}]"
            if not isinstance(item, dict) or item.get("type") not in ACCESS_TYPES:
                errors.append(f"{where}.type: {', '.join(ACCESS_TYPES)}")
                continue
            port = item.get("port", ACCESS_TYPES[item["type"]])
            if not isinstance(port, int) or not 0 < port < 65536:
                errors.append(f"{where}.port: число 1-65535")
            for key in ("credential", "user_secret"):
                if item.get(key) and not SECRET_NAME.match(str(item[key])):
                    errors.append(f"{where}.{key}: назва секрету (латиниця, цифри, _ . -), не значення")
            if "password" in item:
                errors.append(f"{where}.password: пароль у модель не пишеться - лише назва секрету в credential")
    return errors


# ---------------------------------------------------------------- execution


@dataclass
class Context:
    """What a run needs besides the templates: secrets by name, certificates (PEM) by id, variables of the contour."""

    secrets: dict[str, str]
    certificates: dict[str, str]
    variables: dict[str, Any]
    readonly: bool
    timeout: float = 60.0
    environment: str = ""


def _verify(endpoint: Endpoint, context: Context) -> ssl.SSLContext | bool:
    if endpoint.scheme != "https":
        return True
    if endpoint.tls.get("verify") is False:
        return False
    ca = endpoint.tls.get("ca")
    if ca:
        pem = context.certificates.get(ca)
        if not pem:
            raise TemplateError(f"точка {endpoint.id}: сертифіката {ca} немає в контурі (certificates)")
        tls = ssl.create_default_context()
        tls.load_verify_locations(cadata=pem)
        return tls
    return True


def _auth(endpoint: Endpoint, context: Context) -> tuple[dict[str, str], tuple[str, str] | None]:
    auth = endpoint.auth or {}
    kind = auth.get("type") or "none"
    if kind == "none":
        return {}, None

    def secret(name: str | None) -> str:
        if not name:
            return ""
        if name not in context.secrets:
            raise TemplateError(f"точка {endpoint.id}: секрет {name} не задано (Контури → Секрети)")
        return context.secrets[name]

    if kind == "apikey":
        return {str(auth.get("header") or "apikey"): secret(auth.get("secret"))}, None
    if kind == "bearer":
        return {"Authorization": f"Bearer {secret(auth.get('secret'))}"}, None
    if kind == "basic":
        return {}, (str(auth.get("user") or ""), secret(auth.get("secret")) if auth.get("secret") else "")
    raise TemplateError(f"точка {endpoint.id}: невідомий auth.type {kind}")


def _body(response: httpx.Response) -> tuple[str, Any]:
    text = response.content.decode("utf-8", errors="replace").lstrip("﻿")
    try:
        return text, json.loads(text) if text.strip() else None
    except ValueError:
        return text, None


def _url(endpoint: Endpoint, request: dict[str, Any]) -> str:
    if request.get("url"):
        # 1.106.0: a full address only on the server of the entry point - the credential of the entry point is attached
        # to every step, so another host would receive it (and the server could be pointed at internal services)
        from urllib.parse import urlsplit  # noqa: PLC0415

        url, base = urlsplit(str(request["url"])), urlsplit(endpoint.url)
        if (url.scheme, url.hostname, url.port) != (base.scheme, base.hostname, base.port):
            raise TemplateError(f"точка {endpoint.id}: request.url {url.scheme}://{url.netloc} - не сервер точки входу "
                                f"({base.scheme}://{base.netloc}); інший сервер - окрема точка входу контуру")
        return str(request["url"])
    return endpoint.url.rstrip("/") + "/" + str(request.get("path") or "").lstrip("/")


def _basic_header(user: str, password: str) -> dict[str, str]:
    # 1C reads the user name of Basic authentication as UTF-8; httpx would encode it as latin-1.
    import base64
    token = base64.b64encode(f"{user}:{password}".encode()).decode("ascii")
    return {"Authorization": f"Basic {token}"}


def run_template(template: dict[str, Any], endpoint: Endpoint, context: Context, client: httpx.Client | None = None) -> dict[str, Any]:
    """Run every step of one template against one entry point; a step that fails stops the rest."""
    started = time.time()
    scope: dict[str, Any] = {"env": dict(context.variables), "endpoint": {"id": endpoint.id, "url": endpoint.url, "scheme": endpoint.scheme}}
    steps: list[dict[str, Any]] = []
    status, message = "passed", ""
    if template.get("mutates") and context.readonly:
        return _case(template, endpoint, "skipped", "Тест змінює дані, а контур лише для читання (readonly)", started, steps)
    if template.get("environments") and context.environment and context.environment not in template["environments"]:
        return _case(template, endpoint, "skipped", f"Шаблон лише для контурів {', '.join(template['environments'])}", started, steps)
    try:
        scope.update(render(template.get("vars") or {}, scope))
        headers, basic = _auth(endpoint, context)
        if basic:
            headers = {**headers, **_basic_header(*basic)}
        own = client is None
        client = client or httpx.Client(verify=_verify(endpoint, context), timeout=context.timeout, follow_redirects=False)
        try:
            for index, step in enumerate(template["steps"]):
                result = _run_step(client, step, index, endpoint, headers, scope)
                steps.append(result)
                if result["status"] != "passed":
                    status, message = result["status"], f"{result['name']}: {result['message']}"
                    break
        finally:
            if own:
                client.close()
    except TemplateError as error:
        status, message = "broken", str(error)
    except (httpx.HTTPError, ssl.SSLError, OSError) as error:
        status, message = "broken", f"{type(error).__name__}: {error}"
    return _case(template, endpoint, status, message, started, steps)


def _run_step(client: httpx.Client, step: dict[str, Any], index: int, endpoint: Endpoint, headers: dict[str, str], scope: dict[str, Any]) -> dict[str, Any]:
    name = str(step.get("name") or f"крок {index + 1}")
    started = time.time()
    request = render(step["request"], scope)
    method = str(request.get("method") or "GET").upper()
    url = _url(endpoint, request)
    sent = {"method": method, "url": url}
    try:
        options: dict[str, Any] = {"headers": {**headers, **(request.get("headers") or {})}, "params": request.get("query") or None}
        if "json" in request:
            options["content"] = json.dumps(request["json"], ensure_ascii=False).encode()
            options["headers"].setdefault("Content-Type", "application/json; charset=utf-8")
            sent["json"] = request["json"]
        elif "body" in request:
            options["content"] = str(request["body"]).encode()
        if request.get("timeout"):
            options["timeout"] = float(request["timeout"])
        response = client.request(method, url, **options)
    except (httpx.HTTPError, OSError) as error:
        return _step(name, "broken", f"{type(error).__name__}: {error}", started, sent, None)
    text, document = _body(response)
    received = {"status": response.status_code, "ms": int((time.time() - started) * 1000),
                "headers": {key: value for key, value in response.headers.items() if key.lower().startswith(("content-", "x-"))},
                "body": text[:MAX_BODY]}
    expect = step.get("expect") or {}
    problems: list[str] = []
    expected_status = render(expect.get("status", 200), scope)
    allowed = expected_status if isinstance(expected_status, list) else [expected_status]
    if response.status_code not in [int(value) for value in allowed]:
        problems.append(f"HTTP {response.status_code}, очікувався {expected_status}")
    if expect.get("maxMs") and received["ms"] > int(expect["maxMs"]):
        problems.append(f"тривалість {received['ms']} мс > {expect['maxMs']} мс")
    for header, rule in (expect.get("headers") or {}).items():
        value = response.headers.get(header)
        rule = render(rule, scope)
        if isinstance(rule, dict):
            if "equals" in rule and value != str(rule["equals"]):
                problems.append(f"заголовок {header} = {value}, очікувалось {rule['equals']}")
            if "matches" in rule and not (value and re.search(str(rule["matches"]), value)):
                problems.append(f"заголовок {header} = {value} не відповідає {rule['matches']}")
            if rule.get("exists") is not None and (value is not None) != bool(rule["exists"]):
                problems.append(f"заголовок {header}: {'немає' if rule['exists'] else 'є'}")
        elif value != str(rule):
            problems.append(f"заголовок {header} = {value}, очікувалось {rule}")
    if expect.get("bodyContains") and str(render(expect["bodyContains"], scope)) not in text:
        problems.append(f"тіло не містить {expect['bodyContains']}")
    if expect.get("json"):
        if document is None:
            problems.append("відповідь не JSON")
        else:
            for check in expect["json"]:
                try:
                    problems += check_value(document, check, scope)
                except TemplateError as error:
                    problems.append(str(error))
    if not problems:
        for variable, path in (step.get("capture") or {}).items():
            spec = path if isinstance(path, dict) else {"path": path}
            found = jsonpath(document, str(spec["path"])) if document is not None else []
            if not found:
                problems.append(f"capture {variable}: {spec['path']} нічого не знайдено")
                break
            scope[variable] = found if spec.get("all") else found[0]
    status = "passed" if not problems else "failed"
    return _step(name, status, "; ".join(problems[:10]), started, sent, received, problems)


def _step(name: str, status: str, message: str, started: float, sent: dict[str, Any], received: dict[str, Any] | None,
          problems: list[str] | None = None) -> dict[str, Any]:
    return {"name": name, "status": status, "message": message, "start": int(started * 1000), "stop": int(time.time() * 1000),
            "request": sent, "response": received, "problems": problems or []}


def _case(template: dict[str, Any], endpoint: Endpoint, status: str, message: str, started: float, steps: list[dict[str, Any]]) -> dict[str, Any]:
    return {"kind": "template", "template": template["id"], "title": template["title"], "system": template.get("system"),
            "endpoint": endpoint.id, "endpoint_title": endpoint.title, "scheme": endpoint.scheme, "url": endpoint.url,
            "status": status, "message": message, "start": int(started * 1000), "stop": int(time.time() * 1000), "steps": steps}


def run_policy(endpoint: Endpoint, context: Context) -> dict[str, Any]:
    """Check that an entry point answers the way the architecture says (a closed http port, a 403 without a key)."""
    started = time.time()
    expect = endpoint.expect or {}
    url = endpoint.url.rstrip("/") + ("/" + endpoint.probe.lstrip("/") if endpoint.probe else "")
    scope = f"{context.environment}." if context.environment else ""
    template = {"id": f"policy.{scope}{endpoint.id}", "title": f"Політика доступу {context.environment.upper()}: {endpoint.title}".replace("  ", " "),
                "system": endpoint.system}
    sent = {"method": "GET", "url": url}
    try:
        with httpx.Client(verify=_verify(endpoint, context), timeout=min(context.timeout, 15.0), follow_redirects=False) as client:
            response = client.get(url)
    except (httpx.ConnectError, httpx.ConnectTimeout) as error:
        if expect.get("refused"):
            step = _step("з'єднання відхилено", "passed", "", started, sent, None)
            return _case(template, endpoint, "passed", "", started, [step]) | {"kind": "policy"}
        step = _step("запит", "failed", f"з'єднання не встановлено: {error}", started, sent, None)
        return _case(template, endpoint, "failed", step["message"], started, [step]) | {"kind": "policy"}
    except (httpx.HTTPError, ssl.SSLError, OSError) as error:
        step = _step("запит", "broken", f"{type(error).__name__}: {error}", started, sent, None)
        return _case(template, endpoint, "broken", step["message"], started, [step]) | {"kind": "policy"}
    text, _ = _body(response)
    received = {"status": response.status_code, "ms": int((time.time() - started) * 1000), "headers": {}, "body": text[:2000]}
    if expect.get("refused"):
        problem = f"порт має бути закритий, а відповів HTTP {response.status_code}"
    else:
        allowed = expect.get("status") if isinstance(expect.get("status"), list) else [expect.get("status")]
        problem = "" if response.status_code in allowed else f"HTTP {response.status_code}, за архітектурою має бути {expect.get('status')}"
    step = _step("відповідь за політикою", "failed" if problem else "passed", problem, started, sent, received, [problem] if problem else [])
    return _case(template, endpoint, step["status"], problem, started, [step]) | {"kind": "policy"}


def plan(templates: list[dict[str, Any]], endpoints: list[Endpoint], only_endpoints: set[str] | None = None) -> list[tuple[dict[str, Any] | None, Endpoint]]:
    """Pairs to run: each template on each api entry point of its system; each policy entry point once."""
    chosen = [endpoint for endpoint in endpoints if not only_endpoints or endpoint.id in only_endpoints]
    pairs: list[tuple[dict[str, Any] | None, Endpoint]] = []
    for template in templates:
        for endpoint in chosen:
            if endpoint.role == "api" and endpoint.system == template.get("system"):
                pairs.append((template, endpoint))
    pairs += [(None, endpoint) for endpoint in chosen if endpoint.role == "policy"]
    return pairs


# ---------------------------------------------------------------- results


def summary_of(cases: list[dict[str, Any]]) -> dict[str, Any]:
    counts = {key: 0 for key in ("passed", "failed", "broken", "skipped")}
    for case in cases:
        counts[case["status"]] = counts.get(case["status"], 0) + 1
    starts = [case["start"] for case in cases]
    stops = [case["stop"] for case in cases]
    return {"tests": len(cases), **counts, "start": min(starts) if starts else 0, "stop": max(stops) if stops else 0}


def to_ctrf(run_id: str, environment: dict[str, Any], cases: list[dict[str, Any]]) -> dict[str, Any]:
    """The run in CTRF (https://ctrf.io): a JSON report readable by other tools; failed and broken become failed/other."""
    summary = summary_of(cases)
    status_map = {"passed": "passed", "failed": "failed", "broken": "other", "skipped": "skipped"}
    return {
        "reportFormat": "CTRF",
        "specVersion": "0.0.0",
        "reportId": run_id,
        "timestamp": datetime.now(UTC).isoformat(),
        "generatedBy": "Aftertime API tests",
        "results": {
            "tool": {"name": "aftertime-api"},
            "summary": {"tests": summary["tests"], "passed": summary["passed"], "failed": summary["failed"],
                        "pending": 0, "skipped": summary["skipped"], "other": summary["broken"],
                        "start": summary["start"], "stop": summary["stop"]},
            "tests": [{
                "name": f"{case['title']} [{case['endpoint_title']}]",
                "status": status_map.get(case["status"], "other"),
                "duration": case["stop"] - case["start"],
                "start": case["start"], "stop": case["stop"],
                "message": case["message"] or None,
                "suite": [environment.get("title") or environment.get("id"), case.get("system") or "", case["endpoint"]],
                "type": "api",
                "rawStatus": case["status"],
                "steps": [{"name": step["name"], "status": status_map.get(step["status"], "other")} for step in case["steps"]],
                "extra": {"template": case["template"], "endpoint": case["endpoint"], "url": case["url"], "scheme": case["scheme"], "kind": case["kind"]},
            } for case in cases],
            "environment": {"appName": "Aftertime", "testEnvironment": environment.get("id"), "extra": {"title": environment.get("title")}},
        },
    }


def to_junit(environment: dict[str, Any], cases: list[dict[str, Any]]) -> str:
    """The run as JUnit XML: one testsuite per entry point, one testcase per template."""
    suites: dict[str, list[dict[str, Any]]] = {}
    for case in cases:
        suites.setdefault(case["endpoint"], []).append(case)
    lines = ['<?xml version="1.0" encoding="UTF-8"?>']
    summary = summary_of(cases)
    lines.append(f'<testsuites name={quoteattr("Aftertime API · " + str(environment.get("title") or environment.get("id")))} '
                 f'tests="{summary["tests"]}" failures="{summary["failed"]}" errors="{summary["broken"]}" skipped="{summary["skipped"]}" '
                 f'time="{(summary["stop"] - summary["start"]) / 1000:.3f}">')
    for endpoint, items in suites.items():
        failures = sum(1 for item in items if item["status"] == "failed")
        errors = sum(1 for item in items if item["status"] == "broken")
        skipped = sum(1 for item in items if item["status"] == "skipped")
        timestamp = datetime.fromtimestamp(min(item["start"] for item in items) / 1000, UTC).strftime("%Y-%m-%dT%H:%M:%S")
        lines.append(f'  <testsuite name={quoteattr(f"{environment.get("id")}.{endpoint}")} tests="{len(items)}" failures="{failures}" '
                     f'errors="{errors}" skipped="{skipped}" timestamp="{timestamp}" '
                     f'time="{sum(item["stop"] - item["start"] for item in items) / 1000:.3f}">')
        lines.append(f'    <properties><property name="url" value={quoteattr(items[0]["url"])}/><property name="scheme" value={quoteattr(items[0]["scheme"])}/></properties>')
        for item in items:
            lines.append(f'    <testcase classname={quoteattr(f"{environment.get("id")}.{endpoint}")} name={quoteattr(item["title"])} '
                         f'time="{(item["stop"] - item["start"]) / 1000:.3f}">')
            if item["status"] == "failed":
                lines.append(f'      <failure message={quoteattr(item["message"][:500])}>{escape(item["message"])}</failure>')
            elif item["status"] == "broken":
                lines.append(f'      <error message={quoteattr(item["message"][:500])}>{escape(item["message"])}</error>')
            elif item["status"] == "skipped":
                lines.append(f'      <skipped message={quoteattr(item["message"][:500])}/>')
            out = "\n".join(f"[{step['status']}] {step['name']} {step['request'].get('method', '')} {step['request'].get('url', '')}"
                            f" -> {(step.get('response') or {}).get('status', '-')} {step['message']}" for step in item["steps"])
            if out:
                lines.append(f"      <system-out>{escape(out)}</system-out>")
            lines.append("    </testcase>")
        lines.append("  </testsuite>")
    lines.append("</testsuites>")
    return "\n".join(lines) + "\n"


def test_id(template_id: str) -> str:
    """The test of Aftertime that keeps the history of a template."""
    return f"api.{template_id}"


def to_allure(run_id: str, environment: dict[str, Any], cases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One result per template (all its entry points as steps) and one per policy check, in the Allure format of the reports."""
    grouped: dict[str, list[dict[str, Any]]] = {}
    for case in cases:
        grouped.setdefault(case["template"], []).append(case)
    rank = {"broken": 3, "failed": 2, "passed": 1, "skipped": 0}
    results = []
    for template, items in grouped.items():
        worst = max(items, key=lambda item: rank.get(item["status"], 0))
        status = worst["status"] if any(item["status"] != "skipped" for item in items) else "skipped"
        messages = [f"{item['endpoint_title']}: {item['message']}" for item in items if item["message"] and item["status"] != "passed"]
        results.append({
            "uuid": str(uuid.uuid5(uuid.NAMESPACE_URL, f"aftertime-api/{run_id}/{template}")),
            "historyId": test_id(template),
            "fullName": test_id(template),
            "name": items[0]["title"],
            "status": status,
            "statusDetails": {"message": "; ".join(messages)[:4000]},
            "start": min(item["start"] for item in items),
            "stop": max(item["stop"] for item in items),
            "labels": [{"name": "parentSuite", "value": "API"}, {"name": "suite", "value": str(environment.get("title") or environment.get("id"))},
                       {"name": "subSuite", "value": str(items[0].get("system") or "")}],
            "parameters": [{"name": "контур", "value": str(environment.get("id"))}],
            "steps": [{
                "name": f"{item['endpoint_title']} ({item['scheme']})", "status": item["status"], "start": item["start"], "stop": item["stop"],
                "statusDetails": {"message": item["message"]},
                "steps": [{"name": f"{step['name']}: {step['request'].get('method', '')} {step['request'].get('url', '')} -> "
                                   f"{(step.get('response') or {}).get('status', '-')}", "status": step["status"],
                           "start": step["start"], "stop": step["stop"], "statusDetails": {"message": step["message"]}} for step in item["steps"]],
            } for item in items],
        })
    return results
