"""A managed form from its ``Form.form`` on disk - the reader of the core shared by the plugins (Aftertime 1.107.0).

Moved from the plugin «EDT (веб)» 0.5.0 (AftertimeINFO/Aftertime--ENTERPRICE-EDT#3, #4 item 5): the plugin «Макети
інтерфейсу» and «EDT (веб)» read and draw a form with the same code. Everything is read from the files of the EDT project,
as EDT itself does: the tree of the elements, the attributes, the commands, the parameters, the events and the values of
the properties. The property panel follows EDT: the sections and the order of the properties come from the descriptors of
EDT, the defaults and the enum values from its form model, the labels from its localisation
(``form_schema.json``, made by ``tools/extract_edt_assets.py`` of the plugin «EDT (веб)» from the local EDT - the property of
1C, never in git: ``schema_file()`` finds it). Without it the tree, the look and the layout are the same, only the property
panel shows the stored values as they are.
"""

from __future__ import annotations

import json
import math
import os
import re
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable

XSI = "{http://www.w3.org/2001/XMLSchema-instance}type"
# 1.107.0: the schema is not in the core (property of 1C): AFTERTIME_EDT_FORM_SCHEMA, else the one the plugin «EDT (веб)»
# made in its folder (``<plugins>/<plugin>/backend/edt_assets/form_schema.json``)
SCHEMA_NAME = "form_schema.json"

# the tree of EDT does not show these companions of an element (EDT hides them by a filter)
COMPANIONS = {"extendedTooltip", "contextMenu", "autoCommandBar", "searchStringAddition", "viewStatusAddition",
              "searchControlAddition", "selectedItemsActionsPanel", "rowActionsPanel"}
# what the item element of the .form is -> the kind of the descriptor of the property panel
KINDS = {"FormField": "field", "Button": "button", "FormGroup": "group", "Decoration": "decoration", "Table": "table",
         "AutoCommandBar": "autoCommandBar", "Addition": "item", "ContextMenu": "item"}
# the types of the platform as EDT writes them in a .form -> as the designer shows them (ru)
TYPE_RU = {"String": "Строка", "Number": "Число", "Boolean": "Булево", "Date": "Дата", "ValueTable": "ТаблицаЗначений",
           "ValueTree": "ДеревоЗначений", "ValueList": "СписокЗначений", "DynamicList": "ДинамическийСписок",
           "SpreadsheetDocument": "ТабличныйДокумент", "TextDocument": "ТекстовыйДокумент", "FormattedDocument": "ФорматированныйДокумент",
           "UUID": "УникальныйИдентификатор", "BinaryData": "ДвоичныеДанные", "ValueStorage": "ХранилищеЗначения",
           "Picture": "Картинка", "DataCompositionSettingsComposer": "КомпоновщикНастроекКомпоновкиДанных",
           "StandardPeriod": "СтандартныйПериод", "StandardBeginningDate": "СтандартнаяДатаНачала", "Arbitrary": "Произвольный"}
REF_RU = {"CatalogRef": "СправочникСсылка", "CatalogObject": "СправочникОбъект", "DocumentRef": "ДокументСсылка",
          "DocumentObject": "ДокументОбъект", "EnumRef": "ПеречислениеСсылка", "ChartOfCharacteristicTypesRef": "ПланВидовХарактеристикСсылка",
          "ChartOfAccountsRef": "ПланСчетовСсылка", "ChartOfCalculationTypesRef": "ПланВидовРасчетаСсылка",
          "ExchangePlanRef": "ПланОбменаСсылка", "BusinessProcessRef": "БизнесПроцессСсылка", "TaskRef": "ЗадачаСсылка",
          "InformationRegisterRecordManager": "РегистрСведенийМенеджерЗаписи", "InformationRegisterRecordSet": "РегистрСведенийНаборЗаписей",
          "AccumulationRegisterRecordSet": "РегистрНакопленияНаборЗаписей", "DataProcessorObject": "ОбработкаОбъект",
          "ReportObject": "ОтчетОбъект", "ConstantsSet": "НаборКонстант", "DefinedType": "ОпределяемыйТип"}
STANDARD_COMMANDS = {"Close": "Закрыть", "Write": "Записать", "WriteAndClose": "Записать и закрыть", "Post": "Провести",
                     "PostAndClose": "Провести и закрыть", "Help": "Справка", "Create": "Создать", "Copy": "Скопировать",
                     "Delete": "Удалить", "Change": "Изменить", "Find": "Найти", "Refresh": "Обновить", "Choose": "Выбрать",
                     "OK": "OK", "Cancel": "Отмена", "Open": "Открыть", "Reread": "Перечитать", "UndoPosting": "Отмена проведения",
                     "Generate": "Сформировать", "SetDeletionMark": "Пометить на удаление", "ListSettings": "Настроить список...",
                     "OutputList": "Вывести список...", "CustomizeForm": "Изменить форму...", "Add": "Добавить", "MoveUp": "Переместить вверх",
                     "MoveDown": "Переместить вниз", "Yes": "Да", "No": "Нет", "Abort": "Прервать", "Retry": "Повторить", "Ignore": "Пропустить"}


# the standard attributes of the objects (Объект.Description…) - the designer shows them by their own names
STANDARD_ATTRIBUTES = {"Description": {"ru": "Наименование", "uk": "Найменування"}, "Code": {"ru": "Код", "uk": "Код"},
                       "Parent": {"ru": "Родитель", "uk": "Батько"}, "Owner": {"ru": "Владелец", "uk": "Власник"},
                       "Date": {"ru": "Дата", "uk": "Дата"}, "Number": {"ru": "Номер", "uk": "Номер"},
                       "DeletionMark": {"ru": "Пометка удаления", "uk": "Позначка вилучення"}, "Ref": {"ru": "Ссылка", "uk": "Посилання"},
                       "Posted": {"ru": "Проведен", "uk": "Проведений"}, "Predefined": {"ru": "Предопределенный", "uk": "Наперед визначений"},
                       "IsFolder": {"ru": "Это группа", "uk": "Це група"}, "Period": {"ru": "Период", "uk": "Період"},
                       "Recorder": {"ru": "Регистратор", "uk": "Реєстратор"}, "Active": {"ru": "Активность", "uk": "Активність"},
                       "LineNumber": {"ru": "Номер строки", "uk": "Номер рядка"}, "Started": {"ru": "Стартован", "uk": "Стартований"},
                       "Completed": {"ru": "Завершен", "uk": "Завершений"}, "Executed": {"ru": "Выполнена", "uk": "Виконана"}}


class FormFileError(Exception):
    pass


def tag(node: ET.Element) -> str:
    return node.tag.split("}")[-1]


def xsi(node: ET.Element | None) -> str:
    return ((node.get(XSI) or "") if node is not None else "").split(":")[-1]


def schema_file() -> Path | None:
    own = os.environ.get("AFTERTIME_EDT_FORM_SCHEMA", "").strip()
    if own:
        return Path(own) if Path(own).is_file() else None
    plugins = Path(os.environ.get("AFTERTIME_PLUGINS_DIR", "/plugins"))
    try:
        found = sorted(plugins.glob(f"*/backend/edt_assets/{SCHEMA_NAME}"))
    except OSError:
        found = []
    return found[0] if found else None


@lru_cache(maxsize=1)
def schema() -> dict[str, Any]:
    file = schema_file()
    if not file:
        return {}
    try:
        with open(file, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def ancestors(cls: str) -> list[str]:
    """The class and all its parents (breadth first) in the form model of EDT."""
    classes = schema().get("classes") or {}
    out: list[str] = []
    queue = [cls]
    while queue:
        name = queue.pop(0)
        if name in out or not name:
            continue
        out.append(name)
        queue.extend((classes.get(name) or {}).get("parents") or [])
    return out


def feature_of(cls: str, name: str) -> tuple[str, dict[str, Any]] | None:
    classes = schema().get("classes") or {}
    for owner in ancestors(cls):
        feature = ((classes.get(owner) or {}).get("features") or {}).get(name)
        if feature:
            return owner, feature
    return None


def label(owner_classes: list[str], name: str, lang: str = "en") -> str:
    labels = (schema().get("labels") or {}).get(lang) or {}
    for owner in owner_classes:
        if f"{owner}|{name}" in labels:
            return labels[f"{owner}|{name}"]
    return re.sub(r"(?<!^)([A-Z])", r" \1", name).capitalize()


def enum_label(enum: str, literal: str, lang: str = "en") -> str:
    return ((schema().get("labels") or {}).get(lang) or {}).get(f"{enum}|{literal}") or literal


# ------------------------------------------------------------------------------------------------- values


def localized(node: ET.Element, name: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for entry in node.findall(f"{{*}}{name}"):
        key, value = entry.findtext("{*}key"), entry.findtext("{*}value")
        if key:
            out[key] = value or ""
    return out


def data_path(node: ET.Element | None) -> str:
    if node is None:
        return ""
    return ".".join((segment.text or "") for segment in node.findall("{*}segments")) or (node.text or "").strip()


def type_ru(value: str) -> str:
    value = value.split(":")[-1]
    head, _, rest = value.partition(".")
    if rest and head in REF_RU:
        return f"{REF_RU[head]}.{rest}"
    return TYPE_RU.get(value, value)


def value_types(node: ET.Element | None) -> list[str]:
    if node is None:
        return []
    return [type_ru(item.text or "") for item in node.findall("{*}types") if (item.text or "").strip()]


def summary(node: ET.Element) -> str:
    """A complex value (color, font, picture, adjustable flag, data path…) as one line, like EDT shows it."""
    children = list(node)
    if not children:
        return (node.text or "").strip()
    name = tag(node)
    if any(tag(child) == "segments" for child in children):
        return data_path(node)
    if any(tag(child) == "key" for child in children):
        return (node.findtext("{*}value") or "")
    if any(tag(child) == "common" for child in children):
        return node.findtext("{*}common") or ""
    parts = {tag(child): (child.text or "").strip() for child in children}
    if {"red", "green", "blue"} <= set(parts):
        return f"rgb({parts['red']},{parts['green']},{parts['blue']})"
    if "types" in parts:
        return ", ".join(value_types(node))
    if name in ("picture", "headerPicture", "footerPicture", "backPicture", "rowsPicture"):
        ref = node.find("{*}picture")
        return (ref.text or "").strip() if ref is not None else "…"
    flat = [f"{key}={value}" for key, value in parts.items() if value]
    return ", ".join(flat)[:160] or "…"


def raw_value(container: ET.Element | None, name: str, feature: dict[str, Any] | None) -> Any:
    """The stored value of a feature of an element (None - not stored, the default of EDT applies)."""
    if container is None:
        return None
    nodes = container.findall(f"{{*}}{name}")
    if not nodes:
        return None
    if feature and feature.get("type") == "LocalStringMapEntry":
        return localized(container, name)
    if feature and feature.get("many"):
        return ", ".join(summary(node) for node in nodes)
    return summary(nodes[0])


def editor(owner: str, name: str, feature: dict[str, Any], value: Any) -> dict[str, Any]:
    """How the property panel edits a feature: bool / tristate / int / enum / localized / string / readonly."""
    kind = feature.get("type", "")
    enums = schema().get("enums") or {}
    if kind == "LocalStringMapEntry":
        return {"editor": "localized", "value": value or {}}
    if feature.get("contains") or feature.get("refers") or feature.get("many"):
        return {"editor": "readonly", "value": value if value is not None else ""}
    if kind == "boolean":
        default = feature.get("default", "false") == "true"
        return {"editor": "bool", "value": (value == "true") if value is not None else default}
    if kind == "Boolean":
        return {"editor": "tristate", "value": None if value is None else value == "true"}
    if kind in ("int", "Integer", "long", "BigDecimal", "double", "float"):
        return {"editor": "int", "value": int(value) if isinstance(value, str) and re.fullmatch(r"-?\d+", value) else
                (value if value is not None else int(feature.get("default") or 0))}
    if kind in enums:
        literals = enums[kind]
        current = value if value is not None else (feature.get("default") or (literals[0] if literals else ""))
        return {"editor": "enum", "value": current,
                "options": [{"value": literal, "label": enum_label(kind, literal)} for literal in literals]}
    if kind in ("String", "EString"):
        return {"editor": "string", "value": value if value is not None else (feature.get("default") or "")}
    return {"editor": "readonly", "value": value if value is not None else ""}


def panel(kind: str, cls: str, node: ET.Element, ext: ET.Element | None, ext_cls: str) -> list[dict[str, Any]]:
    """The property panel of EDT for an element: sections, properties in their order, values from the file."""
    descriptors = (schema().get("descriptors") or {}).get(kind) or []
    own = set(ancestors(cls))
    own_ext = set(ancestors(ext_cls)) if ext_cls else set()
    sections = []
    for section in descriptors:
        if section["id"] == "EVENTS":
            continue
        props = []
        for item in section["features"]:
            source, classes, holder = (ext, own_ext, "ext") if item["ext"] else (node, own, "item")
            if item["owner"] not in classes or source is None and holder == "ext":
                continue
            found = feature_of(item["owner"], item["name"])
            if not found:
                continue
            owner, feature = found
            value = raw_value(source, item["name"], feature)
            entry = {"name": item["name"], "label": label(ancestors(ext_cls if item["ext"] else cls), item["name"]),
                     "label_ru": label(ancestors(ext_cls if item["ext"] else cls), item["name"], "ru"),
                     "ext": item["ext"], "stored": value is not None, "type": feature.get("type")}
            entry.update(editor(owner, item["name"], feature, value))
            props.append(entry)
        if props:
            sections.append({"id": section["id"], "title": section["title"], "properties": props})
    if not sections:  # no schema: the stored values, as they are
        props = [{"name": tag(child), "label": tag(child), "editor": "readonly", "value": summary(child), "stored": True}
                 for child in node if tag(child) not in COMPANIONS | {"items", "extInfo", "handlers"}]
        sections = [{"id": "GENERAL", "title": "General", "properties": props}]
    return sections


def handlers(node: ET.Element | None) -> list[dict[str, str]]:
    if node is None:
        return []
    out = [{"event": item.findtext("{*}event") or "", "handler": item.findtext("{*}name") or ""} for item in node.findall("{*}handlers")]
    ext = node.find("{*}extInfo")
    if ext is not None:
        out += [{"event": item.findtext("{*}event") or "", "handler": item.findtext("{*}name") or ""} for item in ext.findall("{*}handlers")]
    return out


# ------------------------------------------------------------------------------------------------- the form


class FormFile:
    """A parsed ``Form.form``: the tree, attributes, commands, parameters; the panel of any element by its id."""

    def __init__(self, text: str, owner_titles: dict[str, dict[str, str]] | None = None, caption: dict[str, str] | None = None,
                 owner_types: dict[str, list[dict[str, Any]]] | None = None, catalog_length: Callable[[str], int | None] | None = None):
        self.caption = caption or {}
        self.owner_types = owner_types or {}
        self.catalog_length = catalog_length
        try:
            self.root = ET.fromstring(text)
        except ET.ParseError as error:
            raise FormFileError(f"Form.form не читається: {error}") from None
        self.owner_titles = owner_titles or {}
        self.nodes: dict[str, tuple[str, ET.Element]] = {}  # key -> (kind, node)
        self.command_titles = {(command.findtext("{*}name") or ""): localized(command, "title")
                               for command in self.root.findall("{*}formCommands")}
        self.attribute_titles = {(attr.findtext("{*}name") or ""): localized(attr, "title") for attr in self.root.findall("{*}attributes")}
        # 0.3.2: the types of the form attributes (and of their columns) for the length of the data of a field
        self.attribute_types: dict[str, list[dict[str, Any]]] = {}
        for attr in self.root.findall("{*}attributes"):
            name = attr.findtext("{*}name") or ""
            self.attribute_types[name] = type_infos(attr.find("{*}valueType"))
            for column in attr.findall("{*}columns"):
                self.attribute_types[f"{name}.{column.findtext('{*}name') or ''}"] = type_infos(column.find("{*}valueType"))
        # 0.3.1: a button without its own picture shows the picture of its command, in the representation of the command
        self.command_look: dict[str, dict[str, str]] = {}
        for command in self.root.findall("{*}formCommands"):
            look: dict[str, str] = {}
            ref = command.find("{*}picture/{*}picture")
            if ref is not None and (ref.text or "").strip():
                look["picture"] = ref.text.strip()
            rep = (command.findtext("{*}representation") or "").strip()
            if rep:
                look["representation"] = {"TextPicture": "PictureAndText"}.get(rep, rep)
            self.command_look[command.findtext("{*}name") or ""] = look

    # -- titles as the designer shows them (own title, else the attribute's / the command's)
    def title_of(self, node: ET.Element, kind: str) -> dict[str, str]:
        own = localized(node, "title")
        if own:
            return own
        path = data_path(node.find("{*}dataPath"))
        if path:
            if path in self.attribute_titles and self.attribute_titles[path]:
                return self.attribute_titles[path]
            if path in self.owner_titles:
                return dict(self.owner_titles[path])
            last = path.split(".")[-1]
            return dict(STANDARD_ATTRIBUTES.get(last) or {"ru": last})
        command = (node.findtext("{*}commandName") or "").strip()
        if command.startswith("Form.Command."):
            return self.command_titles.get(command[len("Form.Command."):]) or {"ru": command.split(".")[-1]}
        if command.startswith("Form.StandardCommand."):
            name = command.split(".")[-1]
            return {"ru": STANDARD_COMMANDS.get(name, name)}
        if command:
            return {"ru": command.split(".")[-1]}
        return {}

    def element(self, node: ET.Element, cls: str) -> dict[str, Any]:
        kind = KINDS.get(cls, "item")
        ext = node.find("{*}extInfo")
        subtype = (node.findtext("{*}type") or "").strip()
        if cls == "FormGroup" and not subtype:
            subtype = {"UsualGroupExtInfo": "UsualGroup", "PagesGroupExtInfo": "Pages", "PageGroupExtInfo": "Page",
                       "PopupGroupExtInfo": "Popup", "ButtonGroupExtInfo": "ButtonGroup", "ColumnGroupExtInfo": "ColumnGroup",
                       "CommandBarExtInfo": "CommandBar"}.get(xsi(ext), "UsualGroup")
        if cls == "FormField" and not subtype:
            subtype = "InputField"
        key = f"{kind}:{node.findtext('{*}name') or ''}"
        self.nodes[key] = (kind, node)
        out: dict[str, Any] = {"key": key, "kind": kind, "cls": cls, "name": node.findtext("{*}name") or "",
                               "id": node.findtext("{*}id") or "", "type": subtype, "title": self.title_of(node, kind),
                               # 0.3.1: EDT writes only true - a missing <visible> is an invisible element (a command bar has none)
                               "visible": cls == "AutoCommandBar" or node.findtext("{*}visible") == "true",
                               "dataPath": data_path(node.find("{*}dataPath")), "command": (node.findtext("{*}commandName") or "").strip()}
        layout = self.layout(node, ext)
        if cls == "FormField" and subtype == "InputField":
            # 0.3.2: the length of the data, the buttons and the default stretch of the field (layouter of EDT)
            path = out["dataPath"]
            types = self.attribute_types.get(path) or self.owner_types.get(path) or []
            info = data_length(types, self.catalog_length) if types else {"chars": 15, "reserve": 2, "stretch": True}
            buttons = sum(1 for flag in ("choiceListButton", "dropListButton", "choiceButton", "clearButton", "spinButton", "openButton")
                          if ext is not None and ext.findtext(f"{{*}}{flag}") == "true")
            layout.update(dataChars=info["chars"], fieldButtons=max(buttons, info["reserve"]), defStretch=info["stretch"])
        if cls == "Button" and out["command"].startswith("Form.Command."):
            look = self.command_look.get(out["command"][len("Form.Command."):]) or {}
            if look.get("picture") and not layout.get("picture"):
                layout["picture"] = look["picture"]
                if layout.get("representation", "Auto") == "Auto" and look.get("representation"):
                    layout["representation"] = look["representation"]
        if layout:
            out["layout"] = layout
        children = [self.element(child, xsi(child)) for child in node.findall("{*}items")]
        if cls == "Table":
            bar = node.find("{*}autoCommandBar")
            if bar is not None:
                children.insert(0, self.element(bar, "AutoCommandBar"))
        if children:
            out["children"] = children
        return out

    @staticmethod
    def layout(node: ET.Element, ext: ET.Element | None) -> dict[str, Any]:
        """What the preview needs: sizes, stretch, title place, grouping, representation, colors, enabled."""
        out: dict[str, Any] = {}
        for source in (node, ext):
            if source is None:
                continue
            for child in source:
                name, text = tag(child), (child.text or "").strip()
                if name in ("width", "height", "maxWidth") and text.isdigit() and int(text) > 0:
                    out[name] = int(text)
                elif name in ("horizontalStretch", "verticalStretch") and text in ("true", "false"):
                    out[name] = text == "true"
                elif name in ("titleLocation", "group", "representation", "pagesRepresentation", "horizontalAlign",
                              "groupHorizontalAlign", "behavior", "type", "showTitle", "united", "checkBoxType",
                              "radioButtonsType", "readOnly", "enabled", "multiLine", "passwordMode", "choiceButton",
                              "dropListButton", "clearButton", "openButton", "spinButton", "hyperlink", "header", "footer",
                              "collapsed", "defaultButton", "columnsCount", "throughAlign", "commandBarLocation", "showLeftMargin",
                              "horizontalSpacing", "verticalSpacing", "childItemsTitleLocation", "heightInTableRows", "autoMaxWidth",
                              "shape", "pictureLocation", "titleHeight", "skipOnInput", "showInHeader", "verticalAlign",
                              "groupVerticalAlign") and text:
                    out[name] = text
                elif name in ("backColor", "textColor", "titleTextColor", "borderColor"):
                    parts = {tag(item): (item.text or "").strip() for item in child}
                    if {"red", "green", "blue"} <= set(parts):
                        out[name] = "#%02x%02x%02x" % (int(parts["red"]), int(parts["green"]), int(parts["blue"]))
                elif name in ("font", "titleFont"):
                    parts = {tag(item): (item.text or "").strip() for item in child}
                    if parts.get("bold") == "true":
                        out["bold" if name == "font" else "titleBold"] = True
                    if re.fullmatch(r"\d+(\.\d+)?", parts.get("height", "")):
                        out["fontSize" if name == "font" else "titleFontSize"] = float(parts["height"])
                elif name == "picture":
                    ref = child.find("{*}picture")
                    if ref is not None and (ref.text or "").strip():
                        out["picture"] = ref.text.strip()  # 0.3.1: CommonPicture.<Name> / StdPicture.<Name>
        return out

    def tree(self) -> dict[str, Any]:
        root = self.root
        self.nodes["form:"] = ("form", root)
        items = []
        bar = root.find("{*}autoCommandBar")
        if bar is not None:
            items.append(self.element(bar, "AutoCommandBar"))
        items += [self.element(node, xsi(node)) for node in root.findall("{*}items")]
        # the window title: its own one, else (autoTitle) the presentation of the owner object
        return {"key": "form:", "kind": "form", "name": "Форма", "title": localized(root, "title") or dict(self.caption), "children": items,
                "layout": self.layout(root, None)}

    def attributes(self) -> list[dict[str, Any]]:
        not_default = {data_path(path) for path in self.root.iter() if tag(path) == "notDefaultUseAlwaysAttributes"}

        def one(node: ET.Element, parent: str = "") -> dict[str, Any]:
            name = node.findtext("{*}name") or ""
            key = f"attribute:{parent}{name}"
            self.nodes[key] = ("attribute", node)
            out = {"key": key, "name": name, "title": localized(node, "title"), "types": value_types(node.find("{*}valueType")),
                   "main": node.findtext("{*}main") == "true", "saved": node.findtext("{*}savedData") == "true",
                   "useAlways": f"{parent}{name}" in not_default}
            columns = [one(column, f"{name}.") for column in node.findall("{*}columns")]
            if columns:
                out["children"] = columns
            return out
        return [one(node) for node in self.root.findall("{*}attributes")]

    def commands(self) -> list[dict[str, Any]]:
        out = []
        for node in self.root.findall("{*}formCommands"):
            name = node.findtext("{*}name") or ""
            self.nodes[f"command:{name}"] = ("command", node)
            handler = node.find("{*}action/{*}handler")
            out.append({"key": f"command:{name}", "name": name, "title": localized(node, "title"),
                        "action": (handler.findtext("{*}name") if handler is not None else "") or ""})
        return out

    def parameters(self) -> list[dict[str, Any]]:
        out = []
        for node in self.root.findall("{*}parameters"):
            name = node.findtext("{*}name") or ""
            self.nodes[f"parameter:{name}"] = ("parameter", node)
            out.append({"key": f"parameter:{name}", "name": name, "types": value_types(node.find("{*}valueType")),
                        "key_parameter": node.findtext("{*}keyParameter") == "true"})
        return out

    def describe(self) -> dict[str, Any]:
        return {"tree": self.tree(), "attributes": self.attributes(), "commands": self.commands(),
                "parameters": self.parameters(), "events": handlers(self.root)}

    def properties(self, key: str) -> dict[str, Any]:
        if not self.nodes:
            self.describe()
        found = self.nodes.get(key)
        if not found:
            raise FormFileError(f"Елемента {key} у формі немає")
        kind, node = found
        cls = {"form": "Form", "attribute": "FormAttribute", "command": "FormCommand", "parameter": "FormParameter"}.get(kind) or xsi(node) or {
            "autoCommandBar": "AutoCommandBar"}.get(kind, "FormItem")
        if kind == "autoCommandBar":
            cls = "AutoCommandBar"
        ext = node.find("{*}extInfo")
        return {"key": key, "kind": kind, "cls": cls, "name": node.findtext("{*}name") or "", "ext": xsi(ext),
                "sections": panel(kind, cls, node, ext, xsi(ext)), "events": handlers(node)}


# ------------------------------------------------------------------------------------------------- data length (0.3.2)
# The rules of the layouter of EDT (com._1c.g5.v8.dt.form.layout, LogFormAdditionalInfoProvider.getPropertyDefaultInfo,
# LogFormElementsDefFilter.checkElementSecondPhase): the length of the data of an input field in characters, the count
# of its buttons and whether it stretches by default. The preview turns them into pixels (InputFieldCalculationStrategy).


def type_infos(type_node: ET.Element | None) -> list[dict[str, Any]]:
    """The types of a ``valueType`` / ``type`` node with their qualifiers."""
    if type_node is None:
        return []
    def num(path: str) -> int:
        text = (type_node.findtext(path) or "").strip()
        return int(text) if text.isdigit() else 0
    out = []
    for item in type_node.findall("{*}types"):
        out.append({"type": (item.text or "").strip().split(":")[-1], "length": num("{*}stringQualifiers/{*}length"),
                    "precision": num("{*}numberQualifiers/{*}precision"), "scale": num("{*}numberQualifiers/{*}scale"),
                    "nonNegative": type_node.findtext("{*}numberQualifiers/{*}nonNegative") == "true",
                    "fractions": (type_node.findtext("{*}dateQualifiers/{*}dateFractions") or "Date").strip()})
    return out


def number_chars(precision: int, scale: int, non_negative: bool) -> int:
    if not precision:
        return 15
    chars = precision + (1 if scale else 0) + (1 if scale and precision == scale else 0) + (0 if non_negative else 1)
    groups = (precision - scale) // 3
    if (precision - scale) % 3 == 0 and groups > 0:
        groups -= 1
    chars += groups
    return math.ceil(chars * (5.4 if chars >= 6 else 5.5) / 8)


def data_length(types: list[dict[str, Any]], catalog_length: Callable[[str], int | None] | None = None) -> dict[str, Any]:
    """{chars, reserve (the buttons the field keeps room for), stretch (default horizontal stretch)}."""
    if len(types) != 1:
        return {"chars": 15, "reserve": 2, "stretch": True}
    item = types[0]
    kind = item["type"]
    if kind == "String":
        length = item["length"]
        return {"chars": min(length or 15, 50), "reserve": 1, "stretch": not (1 <= length <= 10)}
    if kind == "Number":
        return {"chars": min(number_chars(item["precision"], item["scale"], item["nonNegative"]), 50), "reserve": 1, "stretch": False}
    if kind == "Date":
        return {"chars": {"Date": 7, "Time": 6}.get(item["fractions"], 15), "reserve": 2, "stretch": False}
    if kind == "Boolean":
        return {"chars": 3, "reserve": 2, "stretch": False}
    chars = 15
    if kind.startswith("CatalogRef.") and catalog_length:
        found = catalog_length(kind.split(".", 1)[1])
        if found:
            chars = min(found, 15)
    return {"chars": chars, "reserve": 2, "stretch": True}


def catalog_length_reader(src: Path) -> Callable[[str], int | None]:
    """The presentation length of a catalog: its description length (code length when the code is a number)."""
    cache: dict[str, int | None] = {}

    def read(name: str) -> int | None:
        if name not in cache:
            value = None
            try:
                with open(src / "Catalogs" / name / f"{name}.mdo", encoding="utf-8-sig") as handle:
                    text = handle.read(300_000)
                code_type = re.search(r"<codeType>(\w+)</codeType>", text)
                field = "descriptionLength" if not code_type or code_type.group(1) == "String" else "codeLength"
                match = re.search(rf"<{field}>(\d+)</{field}>", text)
                value = int(match.group(1)) if match else None
            except OSError:
                value = None
            cache[name] = value
        return cache[name]
    return read


def owner_types(mdo_text: str) -> dict[str, list[dict[str, Any]]]:
    """``Объект.<attribute>`` (and tabular sections, register fields) -> the types of the owner's attribute."""
    out: dict[str, list[dict[str, Any]]] = {}
    try:
        root = ET.fromstring(mdo_text)
    except ET.ParseError:
        return out
    for attr in root.findall("{*}attributes"):
        out[f"Объект.{attr.findtext('{*}name')}"] = out[f"Запись.{attr.findtext('{*}name')}"] = type_infos(attr.find("{*}type"))
    for section in root.findall("{*}tabularSections"):
        name = section.findtext("{*}name")
        for attr in section.findall("{*}attributes"):
            out[f"Объект.{name}.{attr.findtext('{*}name')}"] = type_infos(attr.find("{*}type"))
    for kind in ("dimensions", "resources"):
        for attr in root.findall(f"{{*}}{kind}"):
            out[f"Запись.{attr.findtext('{*}name')}"] = type_infos(attr.find("{*}type"))
    return out

# ------------------------------------------------------------------------------------------------- the owner and support


def owner_titles(mdo_text: str) -> dict[str, dict[str, str]]:
    """``Объект.<attribute>`` / ``Объект.<section>.<attribute>`` -> synonym ({lang: text}) of the owner object (its .mdo)."""
    out: dict[str, dict[str, str]] = {}
    try:
        root = ET.fromstring(mdo_text)
    except ET.ParseError:
        return out

    def synonym(node: ET.Element) -> dict[str, str]:
        return localized(node, "synonym")

    for attr in root.findall("{*}attributes"):
        out[f"Объект.{attr.findtext('{*}name')}"] = synonym(attr)
        out[f"Запись.{attr.findtext('{*}name')}"] = synonym(attr)
    for section in root.findall("{*}tabularSections"):
        name = section.findtext("{*}name")
        out[f"Объект.{name}"] = synonym(section)
        for attr in section.findall("{*}attributes"):
            out[f"Объект.{name}.{attr.findtext('{*}name')}"] = synonym(attr)
    for kind in ("dimensions", "resources"):
        for attr in root.findall(f"{{*}}{kind}"):
            out[f"Запись.{attr.findtext('{*}name')}"] = synonym(attr)
    return out


_SUPPORT_CACHE: dict[str, tuple[float, dict[str, str]]] = {}


def support_rules(src: Path) -> dict[str, str]:
    """uuid -> the support rule from ``Configuration.distr``: ``locked`` (on support, not editable) or ``editable``
    (on support, changes allowed). An object that is not there is the configuration's own."""
    file = src / "Configuration" / "Configuration.distr"
    try:
        mtime = os.path.getmtime(file)
    except OSError:
        return {}
    cached = _SUPPORT_CACHE.get(str(file))
    if cached and cached[0] == mtime:
        return cached[1]
    rules: dict[str, str] = {}
    with open(file, encoding="utf-8") as handle:
        for match in re.finditer(r"<items ([^>]*?)/?>", handle.read()):
            attrs = dict(re.findall(r'(\w+)="([^"]*)"', match.group(1)))
            if attrs.get("used") != "true" or not attrs.get("userId"):
                continue
            rules[attrs["userId"]] = "editable" if attrs.get("userMode") == "ChangesAllowed" else "locked"
    _SUPPORT_CACHE[str(file)] = (mtime, rules)
    return rules


def uuid_of(mdo_text: str, form_name: str | None = None) -> str:
    """The uuid of an object (its .mdo root) or of one of its forms (``<forms uuid="…"><name>X``)."""
    if form_name:
        match = re.search(r'<forms uuid="([^"]+)">\s*<name>' + re.escape(form_name) + r"</name>", mdo_text)
        return match.group(1) if match else ""
    match = re.search(r'^<mdclass:\w+[^>]*\buuid="([^"]+)"', mdo_text, re.M)
    return match.group(1) if match else ""


def support_of(src: Path, rules: dict[str, str], owner_mdo: str, form_name: str | None) -> dict[str, Any]:
    """The rule of the form (its own one, else of the owner): ``own`` / ``editable`` / ``locked``."""
    text = ""
    try:
        with open(owner_mdo, encoding="utf-8-sig") as handle:
            text = handle.read()
    except OSError:
        return {"mode": "own"}
    for uuid in (uuid_of(text, form_name) if form_name else "", uuid_of(text)):
        if uuid and uuid in rules:
            return {"mode": rules[uuid], "uuid": uuid}
    return {"mode": "own"}
