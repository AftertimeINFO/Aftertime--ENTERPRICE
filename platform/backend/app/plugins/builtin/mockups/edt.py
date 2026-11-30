"""The real form from EDT (mockups 0.2.0): read-only calls of EDT-MCP and the form as a tree of elements.

EDT-MCP (plugin EDT-MCP, streamable HTTP, ``http://host.docker.internal:8765/mcp`` from the API container) is called only
with ``get_metadata_details`` - it reads the model, changes nothing. Its answer is markdown; ``parse_form`` turns the
``## Items`` list into elements in the terms of 1C (the same names, kinds, groupings, commands and data paths as the
``.form``), ``parse_object`` gives the synonyms of the owner's attributes: a field without its own title shows the synonym
of its attribute, as 1C does.
"""

from __future__ import annotations

import json
import os
import re
import xml.etree.ElementTree as ET
from typing import Any

import httpx

TIMEOUT = 60.0


class EdtError(Exception):
    pass


class EdtClient:
    def __init__(self, url: str, project: str, timeout: float = TIMEOUT, client_name: str = "aftertime-mockups"):
        self.url, self.project = url.rstrip("/"), project
        self.timeout, self.client_name = timeout, client_name  # 1.32.0: the hooks plugin waits longer (update_database)
        self.session: str | None = None
        self.structured: dict[str, Any] | None = None
        self._id = 0

    def _post(self, client: httpx.Client, body: dict[str, Any]) -> dict[str, Any] | None:
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        response = client.post(self.url, content=json.dumps(body, ensure_ascii=False).encode("utf-8"), headers=headers)
        if response.status_code >= 400:
            raise EdtError(f"EDT-MCP {response.status_code}: {response.text[:300]}")
        self.session = response.headers.get("mcp-session-id") or self.session
        text = response.text
        if "id" not in body:
            return None
        if response.headers.get("content-type", "").startswith("text/event-stream"):
            payloads = [line[5:].strip() for line in text.splitlines() if line.startswith("data:")]
            for payload in payloads:
                try:
                    data = json.loads(payload)
                except ValueError:
                    continue
                if data.get("id") == body["id"]:
                    return data
            raise EdtError("EDT-MCP: немає відповіді в потоці")
        return response.json()

    def call(self, tool: str, arguments: dict[str, Any]) -> str:
        try:
            with httpx.Client(timeout=self.timeout) as client:
                self._id += 1
                self._post(client, {"jsonrpc": "2.0", "id": self._id, "method": "initialize", "params": {
                    "protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": self.client_name, "version": "0.2.0"}}})
                self._post(client, {"jsonrpc": "2.0", "method": "notifications/initialized"})
                self._id += 1
                data = self._post(client, {"jsonrpc": "2.0", "id": self._id, "method": "tools/call", "params": {"name": tool, "arguments": arguments}})
        except httpx.HTTPError as error:
            raise EdtError(f"EDT-MCP недоступний ({self.url}): {error}. Чи запущена EDT з плагіном EDT-MCP?") from None
        if not data:
            raise EdtError("EDT-MCP: порожня відповідь")
        if data.get("error"):
            raise EdtError(f"EDT-MCP: {data['error'].get('message')}")
        result = data.get("result") or {}
        # 1.33.1: tools of EDT-MCP answer with a short text and the data in ``structuredContent`` (get_applications,
        # update_database); the hooks plugin reads it from here
        self.structured = result.get("structuredContent") if isinstance(result.get("structuredContent"), dict) else None
        parts = []
        for item in result.get("content") or []:
            if item.get("type") == "text":
                parts.append(item.get("text") or "")
            elif item.get("type") == "resource":
                parts.append((item.get("resource") or {}).get("text") or "")
        text = "\n".join(parts)
        if result.get("isError"):
            reason = (self.structured or {}).get("error") or (self.structured or {}).get("message") or ""
            raise EdtError(f"EDT-MCP {tool}: {text[:400]}{f' - {reason}' if reason and str(reason) not in text else ''}")
        return text

    def details(self, fqn: str, language: str = "uk") -> str:
        return self.call("get_metadata_details", {"projectName": self.project, "objectFqns": [fqn], "language": language})


# ---------------------------------------------------------------- markdown of get_metadata_details -> elements

ITEM_RE = re.compile(r"^(?P<indent>\s*)- (?P<name>[^\s(]+) \((?P<props>.*)\)\s*$")
STANDARD_COMMANDS = {
    "PostAndClose": "Провести і закрити", "Write": "Записати", "Post": "Провести", "WriteAndClose": "Записати і закрити",
    "Close": "Закрити", "Cancel": "Скасувати", "OK": "OK", "Reread": "Перечитати", "Copy": "Скопіювати", "Delete": "Видалити",
    "SetDeletionMark": "Позначити на видалення", "UndoPosting": "Скасувати проведення", "Find": "Знайти", "Refresh": "Оновити",
    "Create": "Створити", "Change": "Змінити", "Help": "Довідка", "CustomizeForm": "Змінити форму", "Choose": "Вибрати",
}
STANDARD_ATTRIBUTES = {"Number": "Номер", "Date": "Дата", "Code": "Код", "Description": "Найменування", "Owner": "Власник",
                       "Parent": "Батько", "Posted": "Проведено", "DeletionMark": "Позначка видалення", "Ref": "Посилання"}


def _props(text: str) -> dict[str, str]:
    """``type: Button, id: 91, title: Друк, standardCommand: Post`` -> dict; a title may hold commas, so keys are anchored."""
    keys = list(re.finditer(r"(?:^|, )([a-zA-Z]+): ", text))
    result: dict[str, str] = {}
    for index, match in enumerate(keys):
        end = keys[index + 1].start() if index + 1 < len(keys) else len(text)
        result[match.group(1)] = text[match.end():end].strip()
    return result


def _element(name: str, props: dict[str, str]) -> dict[str, Any]:
    kind_raw = props.get("type", "")
    group_info = props.get("group", "")
    field_info = props.get("field", "")
    element: dict[str, Any] = {"name": name}
    if props.get("title") not in (None, ""):
        element["title"] = props["title"]
    if props.get("visible") == "false":
        element["visible"] = False
    if props.get("dataPath"):
        element["dataPath"] = props["dataPath"]
    if kind_raw in ("AutoCommandBar", "CommandBar"):
        element["kind"] = "commandBar"
    elif kind_raw == "Button":
        element["kind"] = "button"
        if props.get("command"):
            element["command"] = props["command"]
        if props.get("standardCommand"):
            element["command"] = "Form.Standard." + props["standardCommand"]
            element.setdefault("title", STANDARD_COMMANDS.get(props["standardCommand"], props["standardCommand"]))
    elif kind_raw == "Decoration":
        element["kind"] = "decoration"
        element["decoration"] = "picture" if "Picture" in props.get("decoration", "") else "label"
    elif kind_raw == "FormGroup":
        info = group_info.split()
        head = info[0] if info else ""
        element["kind"] = {"PagesGroupExtInfo": "pages", "PageGroupExtInfo": "page", "PopupGroupExtInfo": "popup",
                           "ButtonGroupExtInfo": "buttonGroup", "ColumnGroupExtInfo": "columnGroup"}.get(head, "group")
        grouping = next((part for part in info[1:] if part in ("Vertical", "Horizontal", "AlwaysHorizontal", "HorizontalIfPossible")), None)
        if element["kind"] in ("group", "page"):
            element["grouping"] = {"Vertical": "vertical", "Horizontal": "horizontal", "AlwaysHorizontal": "alwaysHorizontal",
                                   "HorizontalIfPossible": "horizontal"}.get(grouping or "", "vertical" if element["kind"] == "page" else "horizontal")
    elif kind_raw in ("Table", "FormTable"):
        element["kind"] = "table"
    elif kind_raw == "FormField":
        field_type = re.search(r"type=(\w+)", field_info)
        kind = (field_type.group(1) if field_type else "InputField")
        element["kind"] = "field"
        element["field"] = {"InputField": "input", "LabelField": "label", "CheckBoxField": "checkbox", "RadioButtonField": "radio",
                            "PictureField": "picture", "HTMLDocumentField": "html", "SpreadSheetDocumentField": "spreadsheet",
                            "TextDocumentField": "text", "CalendarField": "calendar", "ProgressBarField": "progress",
                            "TrackBarField": "track"}.get(kind, "input")
    else:
        element["kind"] = "unknown"
        element["type"] = kind_raw
    return element


def parse_items(markdown: str) -> list[dict[str, Any]]:
    """The ``## Items`` list of a form as a tree."""
    section = markdown.split("## Items", 1)
    if len(section) < 2:
        raise EdtError("У відповіді EDT немає розділу «Items» - це не керована форма?")
    body = section[1].split("\n## ", 1)[0]
    roots: list[dict[str, Any]] = []
    stack: list[tuple[int, dict[str, Any]]] = []
    for line in body.splitlines():
        match = ITEM_RE.match(line)
        if not match:
            continue
        depth = len(match.group("indent")) // 2
        element = _element(match.group("name"), _props(match.group("props")))
        while stack and stack[-1][0] >= depth:
            stack.pop()
        if stack:
            stack[-1][1].setdefault("children", []).append(element)
        else:
            roots.append(element)
        stack.append((depth, element))
    return roots


def _table(markdown: str, heading: str) -> list[dict[str, str]]:
    """Rows of the first markdown table after a heading line that contains ``heading``."""
    lines = markdown.splitlines()
    start = next((index for index, line in enumerate(lines) if line.lstrip("#* ").startswith(heading)), None)
    if start is None:
        return []
    rows: list[dict[str, str]] = []
    header: list[str] | None = None
    for line in lines[start + 1:]:
        if not line.startswith("|"):
            if header is not None and rows:
                break
            if line.startswith("#"):
                break
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if header is None:
            header = cells
        elif set(line.replace("|", "").strip()) <= {"-", " ", ":"}:
            continue
        else:
            rows.append(dict(zip(header, cells)))
    return rows


def parse_form(markdown: str) -> dict[str, Any]:
    """Elements, attributes and commands of a form from ``get_metadata_details``."""
    head = re.search(r"# Form Structure: (\S+)", markdown)
    return {
        "fqn": head.group(1) if head else "",
        "items": parse_items(markdown),
        "attributes": [{"name": row.get("Name", ""), "synonym": row.get("Synonym", ""), "type": row.get("Type", ""),
                        "main": row.get("Main") == "true"} for row in _table(markdown, "Attributes")],
        "commands": [{"name": row.get("Name", ""), "title": row.get("Title", ""), "action": row.get("Action handler", "")}
                     for row in _table(markdown, "Commands")],
    }


def parse_object(markdown: str) -> dict[str, Any]:
    """Synonym of the owner object and of its attributes and tabular sections (``Name -> synonym``)."""
    synonym = next((row.get("Value", "") for row in _table(markdown, "Basic Properties") if row.get("Property") == "Synonym"), "")
    attributes = {row.get("Name", ""): row.get("Synonym", "") for row in _table(markdown, "Attributes")}
    sections: dict[str, dict[str, Any]] = {}
    for match in re.finditer(r"^#### (\S+)\s*$", markdown, flags=re.M):
        name = match.group(1)
        chunk = markdown[match.end():].split("\n#### ", 1)[0].split("\n### ", 1)[0]
        rows = _table(chunk, "Attributes:")
        title = re.search(r"\| Synonym \| (.*?) \|", chunk)
        sections[name] = {"synonym": title.group(1).strip() if title else "", "attributes": {row.get("Name", ""): row.get("Synonym", "") for row in rows}}
    return {"synonym": synonym, "attributes": attributes, "sections": sections}


def owner_fqn(form_fqn: str) -> str | None:
    """``Document.X.Forms.Y`` / ``Document.X.Form.Y`` -> ``Document.X``; a common form has no owner."""
    parts = form_fqn.split(".")
    if len(parts) >= 4 and parts[2] in ("Forms", "Form"):
        return ".".join(parts[:2])
    return None


def resolve_titles(items: list[dict[str, Any]], form: dict[str, Any], owner: dict[str, Any] | None) -> None:
    """A field without its own title gets the synonym of its attribute (``Объект.X`` - owner attribute, ``X`` - form attribute)."""
    form_attrs = {item["name"]: item for item in form.get("attributes") or []}
    commands = {item["name"]: item for item in form.get("commands") or []}

    def title_of(path: str) -> str | None:
        parts = path.split(".")
        if parts[0] == "Объект" and len(parts) >= 2 and owner:
            if len(parts) == 2:
                return owner["attributes"].get(parts[1]) or STANDARD_ATTRIBUTES.get(parts[1]) or parts[1]
            section = owner["sections"].get(parts[1])
            if section:
                return section["attributes"].get(parts[2]) or parts[2]
        if len(parts) == 1 and parts[0] in form_attrs:
            return form_attrs[parts[0]].get("synonym") or None
        return None

    def walk(nodes: list[dict[str, Any]]) -> None:
        for node in nodes:
            if "title" not in node:
                if node.get("dataPath"):
                    title = title_of(node["dataPath"])
                    if title:
                        node["title"] = title
                elif node.get("kind") == "button" and node.get("command") in commands:
                    node["title"] = commands[node["command"]].get("title") or node["name"]
            walk(node.get("children") or [])

    walk(items)


# ---------------------------------------------------------------- layout from the .form file (mockups 0.4.0)

# get_metadata_details gives the tree but no layout, and get_form_layout_snapshot has no bounds in native render; the
# .form file of the EDT project (read-only mount) has the properties that make the look of 1C: width and height in
# characters/lines, stretching, the place of the title, availability, colors, pictures.
FORM_DIRS = {"DataProcessor": "DataProcessors", "Document": "Documents", "Catalog": "Catalogs", "Report": "Reports",
             "InformationRegister": "InformationRegisters", "AccumulationRegister": "AccumulationRegisters",
             "AccountingRegister": "AccountingRegisters", "ChartOfCharacteristicTypes": "ChartsOfCharacteristicTypes",
             "ChartOfAccounts": "ChartsOfAccounts", "ExchangePlan": "ExchangePlans", "BusinessProcess": "BusinessProcesses",
             "Task": "Tasks", "Enum": "Enums", "DocumentJournal": "DocumentJournals"}


def form_path(src_root: str, fqn: str) -> str | None:
    """``DataProcessor.X.Forms.Y`` -> ``<src>/DataProcessors/X/Forms/Y/Form.form``; ``CommonForm.Y`` -> ``CommonForms/Y/Form.form``."""
    parts = fqn.split(".")
    if len(parts) == 2 and parts[0] == "CommonForm":
        return os.path.join(src_root, "CommonForms", parts[1], "Form.form")
    if len(parts) >= 4 and parts[2] in ("Forms", "Form") and parts[0] in FORM_DIRS:
        return os.path.join(src_root, FORM_DIRS[parts[0]], parts[1], "Forms", parts[3], "Form.form")
    return None


def _tag(node: Any) -> str:
    return node.tag.split("}")[-1]


def _color(node: Any) -> str | None:
    rgb = {_tag(child): (child.text or "").strip() for child in node}
    if {"red", "green", "blue"} <= set(rgb):
        try:
            return "#%02x%02x%02x" % (int(rgb["red"]), int(rgb["green"]), int(rgb["blue"]))
        except ValueError:
            return None
    text = (node.text or "").strip()
    return f"style:{text.split(':')[-1]}" if text else None


def parse_layout(xml_text: str) -> dict[str, dict[str, Any]]:
    """Name of an element -> its layout, only what differs from the defaults: ``width``/``height`` (characters/lines),
    ``stretch``, ``titleLocation``, ``disabled`` (enabled=false), ``readOnly``, ``hidden`` (visible=false),
    ``representation`` (button: Picture/Text/PictureAndText, group: None/WeakSeparation/…), ``showTitle``, ``picture``,
    ``backColor``/``textColor``/``titleTextColor``/``borderColor``, ``bold``/``fontSize``, ``align``, ``spacing``."""
    root = ET.fromstring(xml_text)
    out: dict[str, dict[str, Any]] = {}
    # the picture and representation of a button come from its form command when the button has none of its own
    commands: dict[str, dict[str, Any]] = {}
    for command in root.findall("{*}formCommands"):
        cname = (command.findtext("{*}name") or "").strip()
        info: dict[str, Any] = {}
        ref = command.find("{*}picture/{*}picture")
        if ref is not None and (ref.text or "").strip():
            info["picture"] = ref.text.strip().split(".")[-1]
        rep = (command.findtext("{*}representation") or "").strip()
        if rep and rep != "Auto":
            info["representation"] = {"TextPicture": "PictureAndText"}.get(rep, rep)
        if cname and info:
            commands[cname] = info

    def walk(parent: Any) -> None:
        for item in parent.findall("{*}items"):
            name_node = item.find("{*}name")
            if name_node is None or not name_node.text:
                continue
            props: dict[str, Any] = {}
            nodes = list(item)
            ext = item.find("{*}extInfo")
            if ext is not None:
                nodes += list(ext)
            for node in nodes:
                key, text = _tag(node), (node.text or "").strip()
                if key in ("width", "height") and text.isdigit() and int(text) > 0:
                    props[key] = int(text)
                elif key == "horizontalStretch" and text == "true":
                    props["stretch"] = True
                elif key == "titleLocation" and text:
                    props["titleLocation"] = text
                elif key == "enabled" and text == "false":
                    props["disabled"] = True
                elif key == "readOnly" and text == "true":
                    props["readOnly"] = True
                elif key == "visible" and text == "false":
                    props["hidden"] = True
                elif key == "representation" and text and text != "Auto":
                    props["representation"] = text
                elif key == "showTitle" and text == "false":
                    props["showTitle"] = False
                elif key == "groupHorizontalAlign" and text:
                    props["align"] = text
                elif key == "verticalSpacing" and text:
                    props["spacing"] = text
                elif key in ("backColor", "textColor", "titleTextColor", "borderColor"):
                    color = _color(node)
                    if color:
                        props[key] = color
                elif key in ("font", "titleFont"):
                    flags = {_tag(child): (child.text or "").strip() for child in node}
                    if flags.get("bold") == "true":
                        props["bold" if key == "font" else "titleBold"] = True
                    size = flags.get("height", "")
                    if size.replace(".", "", 1).isdigit():
                        props["fontSize" if key == "font" else "titleFontSize"] = float(size)
                elif key == "picture":
                    ref = node.find("{*}picture")
                    value = ((ref.text if ref is not None else node.text) or "").strip()
                    if value:
                        props["picture"] = value.split(".")[-1]
            command_name = (item.findtext("{*}commandName") or "").strip()
            if command_name.startswith("Form.Command."):
                for key, value in commands.get(command_name[len("Form.Command."):], {}).items():
                    props.setdefault(key, value)
            out[name_node.text] = props
            walk(item)

    walk(root)
    return out


def apply_layout(items: list[dict[str, Any]], layout: dict[str, dict[str, Any]]) -> int:
    """Puts the layout of the .form into the elements (key ``layout``); returns how many elements got it."""
    count = 0
    for item in items:
        props = layout.get(item.get("name", ""))
        if props:
            item["layout"] = props
            count += 1
        count += apply_layout(item.get("children") or [], layout)
    return count


def read_layout(src_root: str | None, fqn: str) -> dict[str, dict[str, Any]] | None:
    """Layout of a form from the EDT project on disk; None when the project is not mounted or there is no such file."""
    path = form_path(src_root, fqn) if src_root else None
    if not path or not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as handle:
        return parse_layout(handle.read())


def import_form(client: EdtClient, fqn: str, src_root: str | None = None) -> dict[str, Any]:
    """The real form as the base of a mockup: elements (titles resolved), attributes, commands, title of the window."""
    answer = client.details(fqn)
    if "## Items" not in answer:
        raise EdtError(f"Форми {fqn} в EDT немає (ще не створено або хибне ім'я)")
    form = parse_form(answer)
    if not form["items"]:
        raise EdtError(f"Форму {fqn} не знайдено або вона порожня")
    owner_name = owner_fqn(fqn)
    owner = parse_object(client.details(owner_name)) if owner_name else None
    resolve_titles(form["items"], form, owner)
    form["title"] = (owner or {}).get("synonym") or fqn.split(".")[-1]
    form["fqn"] = fqn
    try:
        layout = read_layout(src_root, fqn)
    except (OSError, ValueError, ET.ParseError) as error:
        form["layout_error"] = f"{type(error).__name__}: {error}"[:300]
        layout = None
    form["layout"] = apply_layout(form["items"], layout) if layout else 0
    return form
