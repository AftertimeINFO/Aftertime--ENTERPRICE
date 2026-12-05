"""The reader of a form of 1C from its Form.form (app.forms, Aftertime 1.107.0; moved with its tests from the plugin «EDT
(веб)» 0.5.0, AftertimeINFO/Aftertime--ENTERPRICE-EDT#4 item 5). Pure: no database, no EDT."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.forms import formfile, load_form
from app.forms.project import FormNotFound, split_fqn

MDO = """<?xml version="1.0" encoding="UTF-8"?>
<mdclass:Catalog xmlns:mdclass="http://g5.1c.ru/v8/dt/metadata/mdclass" uuid="x">
  <name>Склады</name>
  <synonym>
    <key>ru</key>
    <value>Склады и магазины</value>
  </synonym>
  <synonym>
    <key>uk</key>
    <value>Склади &amp; магазини</value>
  </synonym>
  <attributes uuid="y">
    <name>Работает</name>
    <synonym>
      <key>uk</key>
      <value>Працює</value>
    </synonym>
  </attributes>
</mdclass:Catalog>
"""


FORM = """<?xml version="1.0" encoding="UTF-8"?>
<form:Form xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:form="http://g5.1c.ru/v8/dt/form">
  <items xsi:type="form:FormGroup">
    <name>Шапка</name><id>5</id><visible>true</visible>
    <items xsi:type="form:FormField">
      <name>Работает</name><id>1</id><visible>true</visible>
      <dataPath xsi:type="form:DataPath"><segments>Объект.Работает</segments></dataPath>
      <type>CheckBoxField</type>
      <extInfo xsi:type="form:CheckBoxFieldExtInfo"/>
    </items>
    <type>UsualGroup</type>
    <extInfo xsi:type="form:UsualGroupExtInfo"><group>Vertical</group></extInfo>
  </items>
  <items xsi:type="form:Button">
    <name>Выбрать</name><id>4</id><visible>true</visible>
    <type>Hyperlink</type><commandName>Form.Command.Выбрать</commandName>
  </items>
  <autoCommandBar><name>ФормаКоманднаяПанель</name><id>-1</id></autoCommandBar>
  <handlers><event>OnOpen</event><name>ПриОткрытии</name></handlers>
  <attributes><name>Объект</name><id>1</id><valueType><types>CatalogObject.Склады</types></valueType><main>true</main></attributes>
  <formCommands><name>Выбрать</name><title><key>ru</key><value>Выбрать</value></title><id>1</id>
    <action xsi:type="form:FormCommandHandlerContainer"><handler><name>ВыбратьОбработка</name></handler></action></formCommands>
  <group>Vertical</group>
</form:Form>
"""


def test_form_from_file() -> None:
    form = formfile.FormFile(FORM, formfile.owner_titles(MDO))
    data = form.describe()
    names = [item["name"] for item in data["tree"]["children"]]
    assert names == ["ФормаКоманднаяПанель", "Шапка", "Выбрать"]
    field = data["tree"]["children"][1]["children"][0]
    assert (field["key"], field["type"], field["title"]) == ("field:Работает", "CheckBoxField", {"uk": "Працює"})
    assert data["tree"]["children"][2]["title"] == {"ru": "Выбрать"} and data["tree"]["children"][2]["type"] == "Hyperlink"
    assert data["attributes"][0]["types"] == ["СправочникОбъект.Склады"] and data["attributes"][0]["main"] is True
    assert data["commands"][0]["action"] == "ВыбратьОбработка" and data["events"] == [{"event": "OnOpen", "handler": "ПриОткрытии"}]
    panel = form.properties("field:Работает")
    if formfile.schema():  # the schema of EDT (edt_assets) is made from the local EDT and is not in git
        props = {prop["name"]: prop for section in panel["sections"] for prop in section["properties"]}
        assert panel["sections"][0]["title"] == "General"
        assert props["visible"]["value"] is True and props["readOnly"]["value"] is False
        assert props["titleLocation"]["editor"] == "enum" and props["titleLocation"]["value"] == "Auto"
        assert props["type"]["value"] == "CheckBoxField"
    with pytest.raises(formfile.FormFileError):
        form.properties("field:Нема")


def test_form_visibility_and_command_picture() -> None:
    """0.3.1: EDT writes only true - no <visible> is an invisible element; a button shows the picture of its command."""
    text = FORM.replace("<name>Выбрать</name><id>4</id><visible>true</visible>", "<name>Выбрать</name><id>4</id>").replace(
        "<formCommands><name>Выбрать</name>",
        "<formCommands><name>Выбрать</name><picture xsi:type=\"core:PictureRef\"><picture>CommonPicture.Печать</picture></picture>"
        "<representation>TextPicture</representation>")
    tree = formfile.FormFile(text).describe()["tree"]
    button = next(item for item in tree["children"] if item["key"] == "button:Выбрать")
    assert button["visible"] is False
    assert button["layout"]["picture"] == "CommonPicture.Печать" and button["layout"]["representation"] == "PictureAndText"
    assert next(item for item in tree["children"] if item["kind"] == "autoCommandBar")["visible"] is True


def test_data_length_rules_of_edt() -> None:
    """0.3.2: the data length of an input field as the layouter of EDT computes it (LogFormAdditionalInfoProvider)."""
    def one(kind: str, **qual: object) -> dict:
        return formfile.data_length([{"type": kind, "length": 0, "precision": 0, "scale": 0, "nonNegative": False, "fractions": "Date", **qual}])
    assert one("Number", precision=3) == {"chars": 3, "reserve": 1, "stretch": False}   # 3 + sign = 4 -> ceil(4 * 5.5 / 8)
    assert formfile.number_chars(15, 2, False) == 15 and formfile.number_chars(10, 0, True) == 9  # 15+1+1+4=21 -> 15; 10+3=13 -> 9 and formfile.number_chars(0, 0, False) == 15
    assert one("String", length=0)["chars"] == 15 and one("String", length=10)["stretch"] is False and one("String", length=200)["chars"] == 50
    assert one("Date")["chars"] == 7 and one("Date", fractions="DateTime")["chars"] == 15 and one("Date", fractions="Time")["chars"] == 6
    assert one("CatalogRef.Склады") == {"chars": 15, "reserve": 2, "stretch": True}
    assert formfile.data_length([{"type": "CatalogRef.Коды"}], lambda name: 9)["chars"] == 9
    assert formfile.data_length([{"type": "String"}, {"type": "Number"}])["chars"] == 15



def test_support_rules(tmp_path: Path) -> None:
    src = tmp_path / "src"
    (src / "Configuration").mkdir(parents=True)
    (src / "Configuration" / "Configuration.distr").write_text(
        '<x><items userId="a" parentId="a" used="true"/><items userId="b" parentId="b" userMode="ChangesAllowed" used="true"/>'
        '<items userId="c" parentId="c" used="false"/></x>', encoding="utf-8")
    rules = formfile.support_rules(src)
    assert rules == {"a": "locked", "b": "editable"}
    mdo = tmp_path / "X.mdo"
    mdo.write_text('<?xml version="1.0"?>\n<mdclass:Catalog xmlns:mdclass="m" uuid="z">\n  <forms uuid="a">\n    <name>Ф</name>\n'
                   '  </forms>\n</mdclass:Catalog>', encoding="utf-8")
    assert formfile.support_of(src, rules, str(mdo), "Ф")["mode"] == "locked"
    assert formfile.support_of(src, rules, str(mdo), None)["mode"] == "own"


def test_load_form_finds_the_form_and_its_owner(tmp_path: Path) -> None:
    src = tmp_path / "src"
    folder = src / "Catalogs" / "Склады"
    (folder / "Forms" / "ФормаЭлемента").mkdir(parents=True)
    (folder / "Склады.mdo").write_text(MDO, encoding="utf-8")
    (folder / "Forms" / "ФормаЭлемента" / "Form.form").write_text(FORM, encoding="utf-8")
    form, file, info = load_form(src, "Catalog.Склады.Forms.ФормаЭлемента")
    assert file.name == "Form.form" and info["mode"] == "own" and info["path"] == "Catalogs/Склады/Forms/ФормаЭлемента/Form.form"
    field = form.describe()["tree"]["children"][1]["children"][0]
    assert field["title"] == {"uk": "Працює"}
    with pytest.raises(FormNotFound):
        load_form(src, "Catalog.Склады.Forms.Нема")
    for bad in ("Catalog.Склады", "Catalog.../Forms.x", "Catalog.Склады.Forms.x/../y", "Unknown.X.Forms.Y"):
        with pytest.raises(FormNotFound):
            split_fqn(bad)
    assert split_fqn("CommonForm.Ф") == ("CommonForm", "Ф", None)


def test_schema_is_found_in_the_folder_of_the_plugin(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """The schema of the property panel is the property of 1C: never in the core, made by the plugin «EDT (веб)»."""
    folder = tmp_path / "aftertime-edt" / "backend" / "edt_assets"
    folder.mkdir(parents=True)
    (folder / "form_schema.json").write_text("{}", encoding="utf-8")
    monkeypatch.delenv("AFTERTIME_EDT_FORM_SCHEMA", raising=False)
    monkeypatch.setenv("AFTERTIME_PLUGINS_DIR", str(tmp_path))
    assert formfile.schema_file() == folder / "form_schema.json"
    monkeypatch.setenv("AFTERTIME_EDT_FORM_SCHEMA", str(tmp_path / "нема.json"))
    assert formfile.schema_file() is None
