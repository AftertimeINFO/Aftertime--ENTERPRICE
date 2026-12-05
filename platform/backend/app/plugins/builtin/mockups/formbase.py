"""The real form as the base of a mockup (mockups 0.7.0, Aftertime 1.107.0; AftertimeINFO/Aftertime--ENTERPRICE-EDT#4 item 5).

The form is read from its ``Form.form`` by the reader of the core (``app.forms``), the same one the plugin «EDT (веб)»
uses - no EDT-MCP. Its tree becomes the elements of a mockup in the terms of the specification (``kind`` group|pages|…,
``grouping``, ``field``, ``decoration``, ``dataPath``, ``command``) and keeps ``type`` (the kind of EDT) and ``layout`` in the
words of the ``.form`` (``width``, ``horizontalStretch``, ``group``, ``dataChars``…): the form of a mockup is drawn by the
same layouter as the form editor of «EDT (веб)» (``frontend/src/forms``).

``normalize_layout`` turns the layout of the bases imported before 0.7.0 (``stretch``, ``disabled``, ``hidden``, ``align``,
``spacing``, a picture without its prefix) into these words, so old mockups keep working without a new import.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.forms import FormFileError, load_form

GROUP_KINDS = {"UsualGroup": "group", "Pages": "pages", "Page": "page", "Popup": "popup", "ButtonGroup": "buttonGroup",
               "CommandBar": "commandBar", "ColumnGroup": "columnGroup"}
GROUPING = {"Vertical": "vertical", "Horizontal": "horizontal", "AlwaysHorizontal": "alwaysHorizontal", "HorizontalIfPossible": "horizontal"}
FIELDS = {"InputField": "input", "LabelField": "label", "CheckBoxField": "checkbox", "RadioButtonField": "radio",
          "PictureField": "picture", "HTMLDocumentField": "html", "SpreadSheetDocumentField": "spreadsheet",
          "TextDocumentField": "text", "CalendarField": "calendar", "ProgressBarField": "progress", "TrackBarField": "track",
          "FormattedDocumentField": "formatted", "PlannerField": "planner", "PeriodField": "period", "ChartField": "chart",
          "GraphicalSchemaField": "schema", "DendrogramField": "dendrogram", "GanttChartField": "gantt", "GeographicalSchemaField": "geo"}


class FormImportError(Exception):
    pass


def text_of(titles: dict[str, str] | None, lang: str = "uk") -> str:
    titles = titles or {}
    return titles.get(lang) or titles.get("ru") or next(iter(titles.values()), "")


def command_of(raw: str) -> str:
    """``Form.Command.X`` -> ``X`` (the name the specification uses), ``Form.StandardCommand.Close`` -> ``Form.Standard.Close``."""
    if raw.startswith("Form.Command."):
        return raw[len("Form.Command."):]
    if raw.startswith("Form.StandardCommand."):
        return "Form.Standard." + raw.split(".")[-1]
    return raw


def element(node: dict[str, Any], lang: str = "uk") -> dict[str, Any]:
    """A node of ``FormFile.tree()`` -> an element of a mockup."""
    kind, sub = node.get("kind"), node.get("type") or ""
    out: dict[str, Any] = {"name": node.get("name") or ""}
    if kind == "autoCommandBar":
        out["kind"], sub = "commandBar", "AutoCommandBar"
    elif kind == "group":
        out["kind"] = GROUP_KINDS.get(sub, "group")
    elif kind == "field":
        out["kind"], out["field"] = "field", FIELDS.get(sub, "input")
    elif kind == "decoration":
        out["kind"], out["decoration"] = "decoration", "picture" if sub == "Picture" else "label"
    elif kind in ("button", "table"):
        out["kind"] = kind
    else:
        out["kind"] = "unknown"
    if sub:
        out["type"] = sub
    title = text_of(node.get("title"), lang)
    if title:
        out["title"] = title
    if node.get("title"):
        out["titles"] = dict(node["title"])
    if node.get("visible") is False:
        out["visible"] = False
    if node.get("dataPath"):
        out["dataPath"] = node["dataPath"]
    if node.get("command"):
        out["command"] = command_of(node["command"])
    layout = dict(node.get("layout") or {})
    if out["kind"] in ("group", "page"):
        out["grouping"] = GROUPING.get(str(layout.get("group") or ""), "horizontal")
    if layout:
        out["layout"] = layout
    children = [element(child, lang) for child in node.get("children") or []]
    if children:
        out["children"] = children
    return out


def import_form(src_root: str | Path | None, fqn: str, lang: str = "uk") -> dict[str, Any]:
    """The real form from the EDT project on disk: elements, attributes, commands, the title and the layout of the window."""
    if not src_root or not Path(src_root).is_dir():
        raise FormImportError(f"Проєкт EDT не підключено до API ({src_root or 'edt_src_dir'}): форму {fqn} нема звідки читати")
    try:
        form, _file, info = load_form(src_root, fqn)
        tree = form.tree()
        attributes = form.attributes()
        commands = form.commands()
    except FormFileError as error:
        raise FormImportError(str(error)) from None
    items = [element(node, lang) for node in tree.get("children") or []]
    if not items:
        raise FormImportError(f"Форма {fqn} порожня")
    return {
        "fqn": fqn,
        "title": text_of(tree.get("title"), lang) or fqn.split(".")[-1],
        "items": items,
        "form_layout": tree.get("layout") or {},
        "attributes": [{"name": item["name"], "synonym": text_of(item.get("title"), lang), "type": ", ".join(item.get("types") or []),
                        "main": item.get("main", False)} for item in attributes],
        "commands": [{"name": item["name"], "title": text_of(item.get("title"), lang), "action": item.get("action", "")} for item in commands],
        "path": info.get("path"),
        "reader": "file",  # 0.7.0: read by app.forms (before - EDT-MCP + layout of the .form)
    }


# the layout words of the bases before 0.7.0 -> the words of the .form
def normalize_layout(layout: Any) -> Any:
    if not isinstance(layout, dict):
        return layout
    out = dict(layout)
    if "stretch" in out:
        out.setdefault("horizontalStretch", bool(out.pop("stretch")))
    if out.pop("disabled", None):
        out.setdefault("enabled", "false")
    if "align" in out:
        out.setdefault("groupHorizontalAlign", out.pop("align"))
    if "spacing" in out:
        out.setdefault("verticalSpacing", out.pop("spacing"))
    if out.get("showTitle") is False:
        out["showTitle"] = "false"
    if out.get("readOnly") is True:
        out["readOnly"] = "true"
    picture = out.get("picture")
    if isinstance(picture, str) and picture and "." not in picture:
        out["picture"] = f"CommonPicture.{picture}"
    out.pop("hidden", None)  # visibility of an element is its ``visible``
    return out


def normalize_items(items: list[dict[str, Any]]) -> None:
    for item in items:
        if "layout" in item:
            if isinstance(item["layout"], dict) and item["layout"].get("hidden") and "visible" not in item:
                item["visible"] = False
            item["layout"] = normalize_layout(item["layout"])
        normalize_items(item.get("children") or [])
