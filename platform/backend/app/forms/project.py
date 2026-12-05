"""A form of the EDT project on disk with everything its look needs (Aftertime 1.107.0, AftertimeINFO/Aftertime--ENTERPRICE-EDT#4).

``load_form(src, fqn)`` is the one way the plugins read a form: the ``Form.form``, the titles and the types of the
attributes of its owner (its ``.mdo``), the caption of the window, the presentation length of catalogs and the support
rule. Read only: a form is changed by EDT alone (EDT-MCP).
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

from . import formfile

# the type of an FQN -> the folder of src (only the types that have forms)
FORM_DIRS = {"DataProcessor": "DataProcessors", "Document": "Documents", "Catalog": "Catalogs", "Report": "Reports",
             "InformationRegister": "InformationRegisters", "AccumulationRegister": "AccumulationRegisters",
             "AccountingRegister": "AccountingRegisters", "CalculationRegister": "CalculationRegisters",
             "ChartOfCharacteristicTypes": "ChartsOfCharacteristicTypes", "ChartOfAccounts": "ChartsOfAccounts",
             "ChartOfCalculationTypes": "ChartsOfCalculationTypes", "ExchangePlan": "ExchangePlans",
             "BusinessProcess": "BusinessProcesses", "Task": "Tasks", "Enum": "Enums", "DocumentJournal": "DocumentJournals",
             "FilterCriterion": "FilterCriteria", "SettingsStorage": "SettingsStorages"}
NAME_RE = re.compile(r"^\w+$", re.UNICODE)
SYNONYM_RE = re.compile(r"<synonym>\s*<key>(?P<lang>\w+)</key>\s*<value>(?P<value>.*?)</value>\s*</synonym>", re.S)


class FormNotFound(formfile.FormFileError):
    pass


def read_text(path: Path) -> str:
    with open(path, encoding="utf-8-sig", newline="") as handle:
        return handle.read().replace("\r\n", "\n")


def unescape(text: str) -> str:
    return text.replace("&quot;", '"').replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")


def synonyms(mdo_head: str) -> dict[str, str]:
    """``{lang: value}`` of the object's own synonym (the first block, before its attributes and forms)."""
    found: dict[str, str] = {}
    head = mdo_head.split("<attributes", 1)[0].split("<tabularSections", 1)[0].split("<forms>", 1)[0]
    for match in SYNONYM_RE.finditer(head):
        found.setdefault(match.group("lang"), unescape(match.group("value")))
    return found


def split_fqn(fqn: str) -> tuple[str, str, str | None]:
    """``DataProcessor.X.Forms.Y`` / ``…Form.Y`` -> (DataProcessor, X, Y); ``CommonForm.Y`` -> (CommonForm, Y, None)."""
    parts = str(fqn or "").strip().split(".")
    if len(parts) == 2 and parts[0] == "CommonForm" and NAME_RE.match(parts[1]):
        return parts[0], parts[1], None
    if len(parts) == 4 and parts[2] in ("Forms", "Form") and parts[0] in FORM_DIRS and NAME_RE.match(parts[1]) and NAME_RE.match(parts[3]):
        return parts[0], parts[1], parts[3]
    raise FormNotFound(f"Хибне ім'я форми: {fqn!r} (очікується <Тип>.<Об'єкт>.Forms.<Форма> або CommonForm.<Форма>)")


def form_file(src: Path, fqn: str) -> Path:
    kind, name, form = split_fqn(fqn)
    path = src / "CommonForms" / name / "Form.form" if form is None else src / FORM_DIRS[kind] / name / "Forms" / form / "Form.form"
    if not path.is_file():
        raise FormNotFound(f"Форми {fqn} у проєкті EDT немає (ще не створено або хибне ім'я)")
    return path


def owner_mdo(src: Path, fqn: str) -> Path:
    kind, name, form = split_fqn(fqn)
    return src / "CommonForms" / name / f"{name}.mdo" if form is None else src / FORM_DIRS[kind] / name / f"{name}.mdo"


def load_form(src: Path | str, fqn: str) -> tuple[formfile.FormFile, Path, dict[str, Any]]:
    """The form, its file and ``{path, mtime, mode (own/editable/locked), uuid?}``. Raises ``FormFileError``."""
    src = Path(src)
    file = form_file(src, fqn)
    kind, _name, form_name = split_fqn(fqn)
    mdo = owner_mdo(src, fqn)
    titles: dict[str, dict[str, str]] = {}
    caption: dict[str, str] = {}
    types: dict[str, list[dict[str, Any]]] = {}
    if mdo.is_file():
        owner_text = read_text(mdo)
        caption = synonyms(owner_text[:400_000])
        if kind != "CommonForm":
            titles = formfile.owner_titles(owner_text)
            types = formfile.owner_types(owner_text)
    form = formfile.FormFile(read_text(file), titles, caption, types, formfile.catalog_length_reader(src))
    support = formfile.support_of(src, formfile.support_rules(src), str(mdo), form_name)
    info = {"path": str(file.relative_to(src)).replace("\\", "/"), "mtime": os.path.getmtime(file), **support}
    return form, file, info
