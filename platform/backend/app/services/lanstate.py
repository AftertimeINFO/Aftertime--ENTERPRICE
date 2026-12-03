"""Workstations of the halls from a 10-Strike LANState map (``.lsm``) as deployment nodes of a contour (Aftertime 1.54.0).

A LANState map is an INI file in cp1251: ``[OBJECT#n]`` sections, ``ObjType=1`` - a host (``IP``, ``ObjCaption``,
``TYPE_ID`` - the icon: 37 workstation, 2 computer, 15 and 5 POS terminal), ``ObjType=2`` - an area; on the maps of the
stand an area is the caption of a hall above its hosts (``Width`` 0 - a stray area without a size, ignored).

A host belongs to the nearest hall caption above it; when two captions stand in one row, the host belongs to the right
one if it stands past ``x of that caption + 60`` (the hosts of the left hall reach close to the right caption).

The hint and the description of a host (``ObjHint``, ``DESCRIPT``) often hold passwords in plain text: they are never
read into the model. Nodes keep only the name, the address, the kind and the hall.
"""

from __future__ import annotations

import re
from typing import Any

SOURCE = "lanstate"
POS_TYPES = {"15", "5"}
ZONE_ID = "halls"


def _sections(text: str) -> list[dict[str, str]]:
    objects: list[dict[str, str]] = []
    current: dict[str, str] | None = None
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = {} if line.upper().startswith("[OBJECT#") else None
            if current is not None:
                objects.append(current)
            continue
        if current is not None and "=" in line:
            key, value = line.split("=", 1)
            current[key.strip()] = value
    return objects


def decode(data: bytes) -> str:
    """Text of a map: UTF-8 when it is valid (a map re-saved by another tool), cp1251 as LANState writes it."""
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1251", errors="replace")


def _int(value: Any) -> int:
    try:
        return int(str(value).strip())
    except ValueError:
        return 0


def _slug(text: str) -> str:
    """``Прокат №01-3`` -> ``01-3``: the number of the hall, or the latin letters and digits of the caption."""
    number = re.search(r"\d+(?:[-./]\d+)*", text)
    if number:
        return re.sub(r"[./]", "-", number.group(0))
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "hall"


def _kind(type_id: str, name: str) -> tuple[str, str, str]:
    """(id prefix, technology, role) of a host: POS terminal, cash desk or operator workstation."""
    if type_id in POS_TYPES or name.lower().startswith("pos"):
        return "pos", "POS-термінал", "pos"
    if name.lower().startswith(("каса", "касса")):
        return "pc", "Windows, ПК каси", "cash"
    if name.lower().startswith("оператор"):
        return "pc", "Windows, ПК оператора", "operator"
    return "pc", "Windows, ПК залу", "other"


def parse(text: str) -> dict[str, Any]:
    """Halls and their hosts of a map: ``{"halls": [{"name", "hosts": [{"name", "ip", "kind", "role"}]}], "skipped": []}``."""
    objects = _sections(text)
    captions = sorted(
        ((_int(item.get("POS_Y")), _int(item.get("POS_X")), (item.get("ObjCaption") or "").strip())
         for item in objects if item.get("ObjType") == "2" and _int(item.get("Width")) > 0 and (item.get("ObjCaption") or "").strip()),
    )
    halls: dict[str, list[dict[str, Any]]] = {}
    order: list[str] = []
    skipped: list[str] = []
    for item in objects:
        if item.get("ObjType") != "1":
            continue
        name = (item.get("ObjCaption") or "").replace("$#", "").strip() or (item.get("IP") or "").strip()
        ip = (item.get("IP") or "").strip()
        if not ip:
            skipped.append(f"{name}: немає IP")
            continue
        x, y = _int(item.get("POS_X")), _int(item.get("POS_Y"))
        above = [row for row in captions if row[0] <= y + 5]
        if not above:
            skipped.append(f"{name} {ip}: вище немає підпису залу")
            continue
        band = max(row[0] for row in above)
        row = sorted((cx, caption) for cy, cx, caption in captions if abs(cy - band) < 5)
        hall = row[0][1]
        for cx, caption in row[1:]:
            if x >= cx + 60:
                hall = caption
        prefix, technology, role = _kind(str(item.get("TYPE_ID") or ""), name)
        if hall not in halls:
            halls[hall] = []
            order.append(hall)
        halls[hall].append({"name": name, "ip": ip, "kind": prefix, "technology": technology, "role": role})
    numbers = lambda caption: [int(part) for part in re.findall(r"\d+", caption)] or [10**6]  # noqa: E731
    return {"halls": [{"name": hall, "hosts": halls[hall]} for hall in sorted(order, key=numbers)], "skipped": skipped}


def to_nodes(parsed: dict[str, Any], *, client: str | None = None, cash_containers: list[str] | None = None,
             access: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Deployment nodes of the halls: the zone «Прокати» (1.57.0: a nested block of the System Context), a node per hall, a node per host.

    ``client`` - the container a workstation runs (the 1C client), ``cash_containers`` - what a cash desk runs besides it,
    ``access`` - the remote access of a workstation (``{"type": "vnc", "port": 5900, "credential": ...}``); POS terminals
    are infrastructure nodes without access. Ids come from the address, so a new import of the same map keeps them.
    """
    nets = sorted({".".join(host["ip"].split(".")[:3]) + ".0/24" for hall in parsed["halls"] for host in hall["hosts"]})
    nodes: list[dict[str, Any]] = [{"id": ZONE_ID, "name": "Прокати", "technology": "ЛВС залів" + (f" {', '.join(nets)}" if nets else ""),
                                    "description": "Робочі місця залів (карта LANState)", "source": SOURCE, "collapsed": True,
                                    "context": True}]
    used: set[str] = {ZONE_ID}
    for hall in parsed["halls"]:
        hall_id = f"hall-{_slug(hall['name'])}"
        while hall_id in used:
            hall_id += "-x"
        used.add(hall_id)
        roles = [host["role"] for host in hall["hosts"]]
        nodes.append({"id": hall_id, "name": hall["name"], "technology": "Зал прокату", "parent": ZONE_ID, "source": SOURCE,
                      "description": f"ПК операторів: {roles.count('operator')}, кас: {roles.count('cash')}, POS: {roles.count('pos')}"})
        for host in hall["hosts"]:
            node_id = f"{host['kind']}-{'-'.join(host['ip'].split('.')[2:])}"
            while node_id in used:  # the same address twice on the map (e.g. a POS and a PC)
                node_id += "-x"
            used.add(node_id)
            node: dict[str, Any] = {"id": node_id, "name": host["name"], "technology": host["technology"], "ip": [host["ip"]],
                                    "parent": hall_id, "source": SOURCE}
            if host["kind"] == "pos":
                node["kind"] = "infrastructure"
            else:
                hosts = [client] if client else []
                if host["role"] == "cash":
                    hosts += cash_containers or []
                if hosts:
                    node["hosts"] = hosts
                node["users"] = ["operator"] if host["role"] in ("operator", "cash") else []
                if access:
                    node["access"] = [dict(access)]
            nodes.append(node)
    return nodes


def merge(model: dict[str, Any], nodes: list[dict[str, Any]]) -> dict[str, Any]:
    """The model with the nodes of a previous import replaced by ``nodes`` (other nodes are kept).

    A hand-made change of an imported node (``access``, ``hosts``, ``users``, ``description``) survives a new import of
    the same map: the node keeps those fields when its id comes again.
    """
    old = {item.get("id"): item for item in model.get("nodes") or [] if isinstance(item, dict) and item.get("source") == SOURCE}
    kept = [item for item in model.get("nodes") or [] if not (isinstance(item, dict) and item.get("source") == SOURCE)]
    taken = {item.get("id") for item in kept}
    merged = []
    for node in nodes:
        if node["id"] in taken:
            continue
        previous = old.get(node["id"]) or {}
        for key in ("access", "hosts", "users", "description", "collapsed", "context"):
            if key in previous:
                node[key] = previous[key]
        merged.append(node)
    return {**model, "nodes": kept + merged}
