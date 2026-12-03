"""A contour model as C4 (https://c4model.com): the views it has and the model written as Structurizr DSL.

The model of a contour (see docs/api-templates.md) keeps people, software systems, containers, deployment nodes and
relations.  Diagrams are drawn by the interface; this module gives the same model to other tools: Structurizr DSL
(System Context, Container and Deployment views) so the architecture can be opened in Structurizr or kept in the
documentation next to the drawio diagrams.
"""

from __future__ import annotations

import re
from typing import Any


def _ident(prefix: str, value: str) -> str:
    return prefix + re.sub(r"[^A-Za-z0-9_]", "_", str(value))


def _q(value: Any) -> str:
    return '"' + str(value or "").replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ") + '"'


def focus_system(model: dict[str, Any]) -> str | None:
    """The system the Container and Deployment views are about: `focus`, else the first own system with containers."""
    systems = {item.get("id") for item in model.get("systems") or []}
    if model.get("focus") in systems:
        return model["focus"]
    with_containers = [item.get("system") for item in model.get("containers") or []]
    for item in model.get("systems") or []:
        if not item.get("external") and item.get("id") in with_containers:
            return item["id"]
    return next(iter(sorted(systems)), None) if systems else None


def to_structurizr(environment: dict[str, Any]) -> str:
    """The contour as a Structurizr DSL workspace with System Context, Container and Deployment views."""
    model = environment.get("model") or {}
    title = environment.get("title") or environment.get("id")
    names: dict[str, str] = {}
    kinds: dict[str, str] = {}
    lines = [f"workspace {_q('Aftertime · ' + str(title))} {_q(environment.get('description'))} {{", "", "    model {"]
    for person in model.get("people") or []:
        names[person["id"]], kinds[person["id"]] = _ident("p_", person["id"]), "person"
        tags = ' {\n            tags "External"\n        }' if person.get("external") else ""
        lines.append(f"        {names[person['id']]} = person {_q(person.get('name'))} {_q(person.get('description'))}{tags}")
    containers_of: dict[str, list[dict[str, Any]]] = {}
    for container in model.get("containers") or []:
        containers_of.setdefault(container.get("system"), []).append(container)
    for system in model.get("systems") or []:
        names[system["id"]], kinds[system["id"]] = _ident("s_", system["id"]), "system"
        own = containers_of.get(system["id"], [])
        lines.append(f"        {names[system['id']]} = softwareSystem {_q(system.get('name'))} {_q(system.get('description'))} {{")
        if system.get("external"):
            lines.append('            tags "External"')
        for container in own:
            names[container["id"]], kinds[container["id"]] = _ident("c_", container["id"]), "container"
            lines.append(f"            {names[container['id']]} = container {_q(container.get('name'))} {_q(container.get('description'))} {_q(container.get('technology'))}")
        lines.append("        }")
    system_of = {item["id"]: item.get("system") for item in model.get("containers") or []}
    lines.append("")
    seen = set()
    for relation in model.get("relations") or []:
        source, target = relation.get("from"), relation.get("to")
        if source not in names or target not in names or source == target:
            continue
        # Structurizr forbids a relation between an element and its own parent
        if system_of.get(source) == target or system_of.get(target) == source:
            continue
        key = (source, target, relation.get("description"))
        if key in seen:
            continue
        seen.add(key)
        lines.append(f"        {names[source]} -> {names[target]} {_q(relation.get('description'))} {_q(relation.get('technology'))}")
    nodes = model.get("nodes") or []
    if nodes:
        lines += ["", f"        deploymentEnvironment {_q(title)} {{"]

        def emit(parent: str | None, depth: int) -> None:
            pad = "    " * depth
            for node in [item for item in nodes if (item.get("parent") or None) == parent]:
                ident = _ident("d_", node["id"])
                # 1.54.0: equipment (POS, firewall...) is an infrastructure node; Structurizr allows it only inside a node
                if node.get("kind") == "infrastructure" and parent is not None:
                    lines.append(f"{pad}{ident} = infrastructureNode {_q(node.get('name'))} {_q(node.get('description'))} {_q(node.get('technology'))} {{")
                else:
                    lines.append(f"{pad}{ident} = deploymentNode {_q(node.get('name'))} {_q(node.get('description'))} {_q(node.get('technology'))} {_q(node.get('instances') or 1)} {{")
                users = [user for user in node.get("users") or [] if kinds.get(user) == "person"]
                access = [str(item.get("type")) for item in node.get("access") or [] if isinstance(item, dict)]
                if node.get("ip") or users or access:
                    lines.append(f"{pad}    properties {{")
                    for index, address in enumerate(node.get("ip") or []):
                        lines.append(f"{pad}        {_q('ip' if index == 0 else f'ip{index + 1}')} {_q(address)}")
                    if users:  # a person is not part of a deployment view (C4): who works on the node is a property
                        lines.append(f"{pad}        {_q('users')} {_q(', '.join(names[user].removeprefix('p_') for user in users))}")
                    if access:
                        lines.append(f"{pad}        {_q('remote')} {_q(', '.join(access))}")
                    lines.append(f"{pad}    }}")
                if node.get("kind") == "infrastructure" and parent is not None:
                    lines.append(f"{pad}}}")
                    continue
                for hosted in node.get("hosts") or []:
                    if kinds.get(hosted) == "container":
                        lines.append(f"{pad}    containerInstance {names[hosted]}")
                emit(node["id"], depth + 1)
                lines.append(f"{pad}}}")

        emit(None, 3)
        lines.append("        }")
    lines += ["    }", "", "    views {"]
    focus = focus_system(model)
    if focus in names:
        key = re.sub(r"[^A-Za-z0-9_-]", "-", str(environment.get("id")))
        lines += [f"        systemContext {names[focus]} {_q(key + '-context')} {{", "            include *", "            autolayout lr", "        }"]
        if containers_of.get(focus):
            lines += [f"        container {names[focus]} {_q(key + '-containers')} {{", "            include *", "            autolayout lr", "        }"]
        if nodes:
            lines += [f"        deployment {names[focus]} {_q(title)} {_q(key + '-deployment')} {{", "            include *", "            autolayout lr", "        }"]
    lines += [
        "        styles {",
        '            element "Person" {', "                shape Person", "                background #08427b", "                color #ffffff", "            }",
        '            element "Software System" {', "                background #1168bd", "                color #ffffff", "            }",
        '            element "Container" {', "                background #438dd5", "                color #ffffff", "            }",
        '            element "External" {', "                background #999999", "                color #ffffff", "            }",
        "        }",
        "    }",
        "}",
    ]
    return "\n".join(lines) + "\n"
