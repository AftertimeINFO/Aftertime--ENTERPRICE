"""Mockup v2 (mockups 0.2.0): the specification of a mockup, the expected forms and the check of the implementation.

A mockup is YAML (the text people and agents edit):

    forms:
      - id: rmop                       # id of the form inside the mockup
        title: Робоче місце оператора   # window title (default - from the real form)
        source: DataProcessor.X.Forms.Y # the real form from EDT is the base (imported, kept in the mockup)
        changes:                        # what the task changes - the plan of the implementation
          - add: {name: КомандаСклад, kind: button, title: Склад, command: КомандаСклад}
            to: Кнопки                  # parent group (default - the form itself)
            after: КомандаДашборд       # or before:
          - modify: Контрагент_Стол1
            set: {title: Клієнт}
          - remove: Команда_Переклейка
          - move: Настройки
            to: Кнопки
        elements: [...]                 # a new form (no source): its whole tree
        mock: {Name: {value: …, show: …, on: …}}   # mock-only properties of elements (no change marks)
    state: {mode: "'order'"}            # initial state of the mockup (expressions)
    data: {clients: [...]}              # test data
    scenarios: [{name, steps: [...]}]   # checks of the acceptance plan, run on the «Тестування» tab

Elements use the terms of 1C (EDT): ``kind`` group|pages|page|popup|buttonGroup|commandBar|field|button|decoration|table,
``grouping`` vertical|horizontal|alwaysHorizontal, ``field`` input|label|checkbox|radio|picture|…, ``dataPath``, ``command``.
The behaviour (expressions, events, conditional appearance) is evaluated by the frontend runtime; the server parses,
validates, applies the changes to the base and compares the expected form with the real one after the implementation.
"""

from __future__ import annotations

import copy
from typing import Any

import yaml

from .formbase import normalize_items, normalize_layout

KINDS = {"group", "pages", "page", "popup", "buttonGroup", "commandBar", "columnGroup", "field", "button", "decoration", "table", "unknown"}
CONTAINERS = {"group", "pages", "page", "popup", "buttonGroup", "commandBar", "columnGroup", "form"}
OPS = ("add", "modify", "remove", "move")
MAX_TEXT = 400_000


class SpecError(Exception):
    pass


class _Loader(yaml.SafeLoader):
    """YAML 1.2 booleans: only true/false. In YAML 1.1 (PyYAML) ``on``, ``off``, ``yes``, ``no`` are booleans - the key
    ``on:`` of events would become ``true``."""


_Loader.yaml_implicit_resolvers = {key: [(tag, regexp) for tag, regexp in resolvers if tag != "tag:yaml.org,2002:bool"]
                                   for key, resolvers in yaml.SafeLoader.yaml_implicit_resolvers.items()}
for _first in "tTfF":
    _Loader.yaml_implicit_resolvers.setdefault(_first, []).insert(
        0, ("tag:yaml.org,2002:bool", __import__("re").compile(r"^(?:true|True|TRUE|false|False|FALSE)$")))


def load(text: str) -> tuple[dict[str, Any], list[str]]:
    """YAML -> spec and the list of problems (an empty text is an empty mockup)."""
    if len(text) > MAX_TEXT:
        return {}, ["Текст макета завеликий"]
    try:
        data = yaml.load(text, Loader=_Loader) if text.strip() else {}
    except yaml.YAMLError as error:
        mark = getattr(error, "problem_mark", None)
        where = f" (рядок {mark.line + 1}, стовпець {mark.column + 1})" if mark else ""
        return {}, [f"YAML{where}: {getattr(error, 'problem', None) or error}"]
    if data is None:
        data = {}
    if not isinstance(data, dict):
        return {}, ["Макет - це словник YAML з ключами forms, state, data, scenarios"]
    problems: list[str] = []
    forms = data.get("forms") or []
    if not isinstance(forms, list):
        problems.append("forms: список форм")
        forms = []
    ids: set[str] = set()
    for index, form in enumerate(forms):
        where = f"forms[{index}]"
        if not isinstance(form, dict):
            problems.append(f"{where}: словник")
            continue
        form_id = str(form.get("id") or "")
        if not form_id:
            problems.append(f"{where}: немає id")
        elif form_id in ids:
            problems.append(f"{where}: id «{form_id}» повторюється")
        ids.add(form_id)
        if not form.get("source") and not form.get("elements"):
            problems.append(f"{where} ({form_id}): потрібен source (реальна форма з EDT) або elements (нова форма)")
        for op_index, op in enumerate(form.get("changes") or []):
            if not isinstance(op, dict) or sum(1 for key in OPS if key in op) != 1:
                problems.append(f"{where}.changes[{op_index}]: одна з операцій {', '.join(OPS)}")
            elif "add" in op and not isinstance(op["add"], dict):
                problems.append(f"{where}.changes[{op_index}]: add - елемент (словник)")
        problems += [f"{where}.elements: {item}" for item in check_elements(form.get("elements") or [])]
    for index, scenario in enumerate(data.get("scenarios") or []):
        if not isinstance(scenario, dict) or not isinstance(scenario.get("steps"), list):
            problems.append(f"scenarios[{index}]: потрібні name і steps (список)")
    return data, problems


def check_elements(items: Any, seen: set[str] | None = None) -> list[str]:
    seen = set() if seen is None else seen
    problems: list[str] = []
    if not isinstance(items, list):
        return ["список елементів"]
    for item in items:
        if not isinstance(item, dict):
            problems.append("елемент - словник")
            continue
        name = str(item.get("name") or "")
        if not name:
            problems.append(f"елемент без name ({item.get('title') or item.get('kind')})")
        elif name in seen:
            problems.append(f"name «{name}» повторюється")
        seen.add(name)
        if item.get("kind") and item["kind"] not in KINDS:
            problems.append(f"{name}: kind «{item['kind']}» невідомий (є: {', '.join(sorted(KINDS))})")
        problems += check_elements(item.get("children") or [], seen)
    return problems


# ---------------------------------------------------------------- changes over the base

def _index(items: list[dict[str, Any]], parent: dict[str, Any] | None = None, found: dict | None = None) -> dict[str, tuple[dict, dict | None]]:
    found = {} if found is None else found
    for item in items:
        found[item.get("name", "")] = (item, parent)
        _index(item.get("children") or [], item, found)
    return found


def _place(root: dict[str, Any], node: dict[str, Any], op: dict[str, Any], names: dict, problems: list[str], label: str) -> None:
    parent_name = op.get("to")
    if parent_name:
        if parent_name not in names:
            problems.append(f"{label}: групи «{parent_name}» немає у формі")
            return
        parent = names[parent_name][0]
    else:
        parent = root
    siblings = parent.setdefault("children", [])
    anchor = op.get("after") or op.get("before")
    position = len(siblings)
    if anchor:
        index = next((i for i, item in enumerate(siblings) if item.get("name") == anchor), None)
        if index is None:
            problems.append(f"{label}: «{anchor}» не в групі «{parent_name or 'форма'}» - елемент додано в кінець")
        else:
            position = index + 1 if op.get("after") else index
    siblings.insert(position, node)


def _mark_tree(items: list[dict[str, Any]], mark: str) -> None:
    for item in items:
        item["_mark"] = mark
        _mark_tree(item.get("children") or [], mark)


def expected_form(form: dict[str, Any], base: dict[str, Any] | None) -> tuple[dict[str, Any], list[str]]:
    """The form as it must be after the task: base + changes; every element has ``_mark`` (base/added/modified/removed/moved).

    Removed elements stay in the tree with ``_mark: removed`` (drawn struck out), ``expected_names`` skips them."""
    problems: list[str] = []
    if base:
        items = copy.deepcopy(base.get("items") or [])
        _mark_tree(items, "base")
        title = form.get("title") or base.get("title") or form.get("id")
    else:
        items = copy.deepcopy(form.get("elements") or [])
        _mark_tree(items, "added" if form.get("new", True) else "base")
        title = form.get("title") or form.get("id")
    root = {"name": "", "kind": "form", "children": items}
    normalize_items(root["children"])  # 0.7.0: the layout of an old base in the words of the .form
    for index, op in enumerate(form.get("changes") or []):
        if not isinstance(op, dict):
            continue
        names = _index(root["children"])
        label = f"{form.get('id')}.changes[{index}]"
        if "add" in op:
            node = copy.deepcopy(op["add"])
            normalize_items([node])
            if not node.get("name"):
                problems.append(f"{label}: новий елемент без name")
                continue
            if node["name"] in names and names[node["name"]][0].get("_mark") != "removed":
                problems.append(f"{label}: «{node['name']}» уже є у формі")
                continue
            _mark_tree([node], "added")
            _place(root, node, op, names, problems, label)
        elif "modify" in op:
            target = names.get(op["modify"])
            if not target:
                problems.append(f"{label}: елемента «{op['modify']}» немає у формі")
                continue
            node = target[0]
            changes = op.get("set") or {}
            node.setdefault("_was", {})
            for key, value in changes.items():
                node["_was"].setdefault(key, node.get(key))
                node[key] = normalize_layout(value) if key == "layout" else value
            if node.get("_mark") == "base":
                node["_mark"] = "modified"
        elif "remove" in op:
            target = names.get(op["remove"])
            if not target:
                problems.append(f"{label}: елемента «{op['remove']}» немає у формі")
                continue
            _mark_tree([target[0]], "removed")
        elif "move" in op:
            target = names.get(op["move"])
            if not target:
                problems.append(f"{label}: елемента «{op['move']}» немає у формі")
                continue
            node, parent = target
            (parent or root)["children"].remove(node)
            if node.get("_mark") == "base":
                node["_mark"] = "moved"
            _place(root, node, op, _index(root["children"]), problems, label)
    inherit_layout(root["children"])
    for name, patch in (form.get("mock") or {}).items():
        target = _index(root["children"]).get(name)
        if not target:
            problems.append(f"{form.get('id')}.mock: елемента «{name}» немає у формі")
            continue
        if isinstance(patch, dict):
            target[0].update({key: value for key, value in patch.items() if key not in ("name", "kind", "children", "layout")})
            if isinstance(patch.get("layout"), dict):  # 0.4.1: what the code of the form sets (color, visibility) adds to the .form
                target[0]["layout"] = {**(target[0].get("layout") or {}), **normalize_layout(patch["layout"])}
    # 0.7.0: the layout of the window (group, command bar location…) for the layouter of the form
    form_layout = (base or {}).get("form_layout") or {"group": "Vertical"}
    return {"id": form.get("id"), "title": title, "source": form.get("source"), "layout": form_layout, "children": root["children"]}, problems


# 0.7.0: the words of the .form (``stretch`` of the bases before 0.7.0 is ``horizontalStretch`` after normalize_layout)
SIZE_KEYS = ("height", "horizontalStretch", "width", "titleLocation", "representation")


def inherit_layout(items: list[dict[str, Any]]) -> None:
    """0.4.1: an element the task adds takes the size of its neighbours of the same kind in the real form (the buttons of
    a group of the РМОП are 2 lines high and stretched - a new button «Склад» there must be the same); ``layout.inherited``
    names the neighbour. An element with its own ``layout`` keeps it."""
    for item in items:
        children = item.get("children") or []
        for child in children:
            if child.get("_mark") != "added" or child.get("layout"):
                continue
            like = next((other for other in children if other is not child and other.get("_mark") != "added"
                         and other.get("kind") == child.get("kind") and (other.get("field") == child.get("field"))
                         and any(key in (other.get("layout") or {}) for key in SIZE_KEYS)), None)
            if like:
                child["layout"] = {key: like["layout"][key] for key in SIZE_KEYS if key in like["layout"]}
                child["layout"]["inherited"] = like.get("name")
        inherit_layout(children)


def layout_note(layout: dict[str, Any] | None) -> str:
    """The size of an element in the words of the EDT properties (for the plan of the implementation)."""
    lay = layout or {}
    parts = []
    if lay.get("height"):
        parts.append(f"Высота {lay['height']}")
    if lay.get("width"):
        parts.append(f"Ширина {lay['width']}")
    if lay.get("horizontalStretch") or lay.get("stretch"):
        parts.append("РастягиватьПоГоризонтали = Истина")
    if lay.get("titleLocation"):
        parts.append(f"ПоложениеЗаголовка {lay['titleLocation']}")
    if lay.get("representation"):
        parts.append(f"Отображение {lay['representation']}")
    if not parts:
        return ""
    return f"; розмір {', '.join(parts)}" + (f" (як «{lay['inherited']}»)" if lay.get("inherited") else "")


def compile_spec(text: str, bases: dict[str, Any]) -> dict[str, Any]:
    """YAML + imported bases -> forms to draw and run (with change marks), the plain spec, problems."""
    spec, problems = load(text)
    forms = []
    for form in spec.get("forms") or []:
        if not isinstance(form, dict):
            continue
        base = None
        if form.get("source"):
            base = bases.get(str(form["source"]))
            if base is None:
                problems.append(f"{form.get('id')}: реальну форму {form['source']} ще не імпортовано з EDT (кнопка «Імпорт з EDT»)")
        built, more = expected_form(form, base)
        problems += more
        forms.append(built)
    return {"spec": {key: spec.get(key) for key in ("state", "data", "scenarios") if key in spec}, "forms": forms, "problems": problems}


# ---------------------------------------------------------------- outline, plan of changes, check of the implementation

def expected_names(items: list[dict[str, Any]], parent: str = "", out: dict | None = None) -> dict[str, dict[str, Any]]:
    """Elements that must exist after the implementation: name -> kind, title, parent, order, visibility."""
    out = {} if out is None else out
    order = 0
    for item in items:
        if item.get("_mark") == "removed":
            continue
        out[item.get("name", "")] = {"kind": item.get("kind"), "title": item.get("title"), "parent": parent, "order": order,
                                     "visible": item.get("visible", True), "mark": item.get("_mark")}
        order += 1
        expected_names(item.get("children") or [], item.get("name", ""), out)
    return out


def removed_names(items: list[dict[str, Any]], out: list | None = None) -> list[str]:
    out = [] if out is None else out
    for item in items:
        if item.get("_mark") == "removed":
            out.append(item.get("name", ""))
        removed_names(item.get("children") or [], out)
    return out


def verify(expected: dict[str, Any], real: dict[str, Any]) -> dict[str, Any]:
    """The real form after the implementation against the expected one (by element names).

    Only what the task changes decides «відповідає»: added/modified/moved elements and removed ones; differences in
    untouched elements of the base are reported as notes (the base may be older than the real form)."""
    want = expected_names(expected.get("children") or [])
    have = expected_names(real.get("items") or [])
    rows = []
    for name, item in want.items():
        if item["mark"] == "base":
            continue
        got = have.get(name)
        problems = []
        if got is None:
            problems.append("немає у формі")
        else:
            if item.get("title") and got.get("title") != item["title"]:
                problems.append(f"заголовок «{got.get('title')}», а в макеті «{item['title']}»")
            if got["parent"] != item["parent"]:
                problems.append(f"у групі «{got['parent'] or 'форма'}», а в макеті «{item['parent'] or 'форма'}»")
            if got["kind"] != item["kind"] and item["kind"]:
                problems.append(f"вид {got['kind']}, а в макеті {item['kind']}")
            if bool(got["visible"]) != bool(item["visible"]):
                problems.append("інша видимість")
        rows.append({"name": name, "mark": item["mark"], "title": item.get("title"), "ok": not problems, "problems": problems})
    for name in removed_names(expected.get("children") or []):
        rows.append({"name": name, "mark": "removed", "ok": name not in have,
                     "problems": [] if name not in have else ["ще є у формі"]})
    notes = [f"«{name}» є у формі, але не в макеті" for name in have if name not in want and name not in removed_names(expected.get("children") or [])]
    notes += [f"«{name}» (база) немає у формі" for name, item in want.items() if item["mark"] == "base" and name not in have]
    return {"ok": all(row["ok"] for row in rows), "checked": len(rows), "failed": sum(1 for row in rows if not row["ok"]),
            "rows": rows, "notes": notes[:200]}


def outline(items: list[dict[str, Any]], depth: int = 0, limit: int = 400) -> list[str]:
    """A readable tree for the agent: name, kind, title, mark."""
    lines: list[str] = []
    for item in items:
        if len(lines) >= limit:
            break
        mark = {"added": " [+ нове]", "modified": " [~ змінене]", "removed": " [- прибрати]", "moved": " [> перенесене]"}.get(item.get("_mark", ""), "")
        extra = []
        if item.get("grouping"):
            extra.append(item["grouping"])
        if item.get("field"):
            extra.append(item["field"])
        if item.get("command"):
            extra.append(f"команда {item['command']}")
        if item.get("dataPath"):
            extra.append(f"дані {item['dataPath']}")
        if item.get("visible") is False:
            extra.append("невидимий")
        title = f" «{item['title']}»" if item.get("title") else ""
        lines.append(f"{'  ' * depth}- {item.get('name')} ({item.get('kind')}{', ' + ', '.join(extra) if extra else ''}){title}{mark}")
        lines += outline(item.get("children") or [], depth + 1, limit - len(lines))
    return lines


def plan(form: dict[str, Any], expected: dict[str, Any] | None = None) -> list[str]:
    """The changes of a form as steps of the implementation in EDT; with the compiled form - the size of new elements too."""
    names = _index((expected or {}).get("children") or [])
    steps = []
    for op in form.get("changes") or []:
        if not isinstance(op, dict):
            continue
        place = f" у групу «{op['to']}»" if op.get("to") else " у форму"
        place += f" після «{op['after']}»" if op.get("after") else f" перед «{op['before']}»" if op.get("before") else ""
        if "add" in op:
            node = op["add"]
            steps.append(f"Додати {node.get('kind', 'елемент')} «{node.get('name')}»{(' (' + node['title'] + ')') if node.get('title') else ''}{place}"
                         + (f", команда {node['command']}" if node.get("command") else "") + (f", дані {node['dataPath']}" if node.get("dataPath") else "")
                         + layout_note((names.get(node.get("name")) or [{}])[0].get("layout")))
        elif "modify" in op:
            steps.append(f"Змінити «{op['modify']}»: " + ", ".join(f"{key} = {value!r}" for key, value in (op.get("set") or {}).items()))
        elif "remove" in op:
            steps.append(f"Прибрати «{op['remove']}» (у коді - закоментувати використання, не видаляти)")
        elif "move" in op:
            steps.append(f"Перенести «{op['move']}»{place}")
    if not form.get("source"):
        steps.insert(0, f"Нова форма «{form.get('title') or form.get('id')}»: створити за деревом елементів макета")
    return steps


def to_yaml(value: Any) -> str:
    return yaml.safe_dump(value, allow_unicode=True, sort_keys=False, width=120)
