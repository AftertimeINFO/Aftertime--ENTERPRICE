"""Mockups v2 (mockups 0.2.0, Aftertime 1.23.0): real forms from EDT, changes over them, the check of the implementation.

The EDT answers are real (``fixtures/mockups/*.md``, saved from EDT-MCP ``get_metadata_details`` of CORE_DEV); the API
tests replace EDT by those fixtures. Tables of the records are created inside a rolled back transaction.
"""

import copy
import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import plugins
from app.db import engine, get_db
from app.models import CenterSnapshot
from app.plugins.builtin.mockups import backend as mockups
from app.plugins.builtin.mockups import edt, formbase, spec
from app.plugins.records import PluginRecord, PluginRecordVersion

FIX = Path(__file__).parent / "fixtures" / "mockups"
RMOP = "DataProcessor.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения.Forms.ФормаВыдачиВПрокат"
EXAMPLE = (Path(mockups.__file__).parent / "examples" / "task-26089.yaml").read_text(encoding="utf-8")
PERSON = {"X-Aftertime-Actor": "person"}
AGENT = {"X-Aftertime-Actor": "agent"}


def real(name: str, owner: str | None) -> dict:
    form = edt.parse_form((FIX / f"{name}.md").read_text(encoding="utf-8"))
    obj = edt.parse_object((FIX / f"{owner}.md").read_text(encoding="utf-8")) if owner else None
    edt.resolve_titles(form["items"], form, obj)
    form["title"] = (obj or {}).get("synonym") or ""
    return form


SRC = FIX / "src"  # 0.7.0: Form.form and the .mdo of the owner of the РМОП (CORE_DEV, commit 0f0cc590)


def real_file(fqn: str = RMOP) -> dict:
    """0.7.0: the base as the import reads it now - from Form.form by the reader of the core (app.forms)."""
    return formbase.import_form(str(SRC), fqn)


def find(items, name):
    for item in items:
        if item.get("name") == name:
            return item
        inner = find(item.get("children") or [], name)
        if inner:
            return inner
    return None


def test_real_form_from_edt_answer():
    vozvrat = real("vozvrat-form", "vozvrat-object")
    assert vozvrat["title"] == "Повернення застави"
    bar = find(vozvrat["items"], "ФормаКоманднаяПанель")
    assert bar["kind"] == "commandBar" and bar["visible"] is False
    assert find(vozvrat["items"], "ФормаПровестиИЗакрыть") == {"name": "ФормаПровестиИЗакрыть", "kind": "button",
                                                               "command": "Form.Standard.PostAndClose", "title": "Провести і закрити"}
    assert find(vozvrat["items"], "Лево")["grouping"] == "vertical" and find(vozvrat["items"], "Шапка")["grouping"] == "horizontal"
    assert find(vozvrat["items"], "Номер")["title"] == "Номер"                 # standard attribute
    assert find(vozvrat["items"], "Дата")["title"] == "від"                    # own title of the element
    assert find(vozvrat["items"], "ЯчейкаХранения")["title"] == "Комірка зберігання"  # synonym of the attribute
    assert find(vozvrat["items"], "ГруппаСтраницы")["kind"] == "pages" and find(vozvrat["items"], "ЗалогНаличный")["kind"] == "page"
    assert {"name": "Заполнить", "title": "Заповнити", "action": "Заполнить"} in vozvrat["commands"]
    rmop = real("rmop-form", "rmop-object")
    assert find(rmop["items"], "ГруппаПанелей")["grouping"] == "alwaysHorizontal"
    assert find(rmop["items"], "ВыдачаВПрокат")["title"] == "Видача у прокат"   # title of the command
    assert find(rmop["items"], "Телефон_Стол1")["kind"] == "decoration"
    assert len(spec.expected_names(rmop["items"])) > 120


def test_yaml_12_booleans_keep_on_as_a_key():
    data, problems = spec.load("on: {click: yes}\nflag: true\nmode: off\n")
    assert problems == [] and data == {"on": {"click": "yes"}, "flag": True, "mode": "off"}
    assert spec.load("forms: [")[1][0].startswith("YAML (рядок")


def test_example_26089_compiles_over_the_real_rmop():
    compiled = spec.compile_spec(EXAMPLE, {RMOP: real_file()})
    assert compiled["problems"] == []
    rmop, sklad = compiled["forms"]
    added = find(rmop["children"], "КомандаСклад")
    assert added["_mark"] == "added" and added["on"]["click"][1] == {"open": "sklad"}
    group = find(rmop["children"], "Кнопки")
    assert [item["name"] for item in group["children"]].index("КомандаСклад") == [item["name"] for item in group["children"]].index("КомандаДашборд") + 1
    assert find(rmop["children"], "Контрагент_Стол1")["value"] == "Іваненко Іван"      # mock layer, no change mark
    assert find(rmop["children"], "Контрагент_Стол1")["_mark"] == "base"
    assert sklad["source"] is None and all(item["mark"] == "added" for item in spec.expected_names(sklad["children"]).values())
    assert len(compiled["spec"]["scenarios"]) == 11


def test_changes_report_real_name_collisions_and_unknown_targets():
    base = real_file()
    text = """forms:
  - id: f
    source: X
    changes:
      - add: {name: Склад_Стол1, kind: button, title: Склад}
        to: Активация1
      - modify: НемаТакого
        set: {title: x}
      - add: {name: Нове, kind: button}
        to: НемаГрупи
      - remove: Команда_Переклейка
      - modify: ВыбратьЗаказ
        set: {title: Вибрати замовлення}
"""
    compiled = spec.compile_spec(text, {"X": base})
    problems = compiled["problems"]
    assert any("«Склад_Стол1» уже є у формі" in item for item in problems)   # the real field «Склад стол1» (warehouse of table 1)
    assert any("«НемаТакого» немає" in item for item in problems)
    assert any("«НемаГрупи» немає" in item for item in problems)
    form = compiled["forms"][0]
    assert find(form["children"], "Команда_Переклейка")["_mark"] == "removed"
    changed = find(form["children"], "ВыбратьЗаказ")
    assert changed["_mark"] == "modified" and changed["_was"] == {"title": "Обрати замовлення"}


def test_verify_the_implementation():
    base = real_file()
    compiled = spec.compile_spec(EXAMPLE, {RMOP: base})
    expected = compiled["forms"][0]
    before = spec.verify(expected, base)                     # nothing implemented yet
    assert not before["ok"] and before["failed"] == 4
    assert {row["name"] for row in before["rows"] if not row["ok"]} == {"КомандаСклад", "ОткрытьСклад_Стол1", "ОткрытьСклад_Стол2", "ОткрытьСклад_Стол3"}
    done = copy.deepcopy(base)                               # the implementation as it would come back from EDT
    for name, group in [("КомандаСклад", "Кнопки"), ("ОткрытьСклад_Стол1", "Активация1"), ("ОткрытьСклад_Стол2", "Активировать2"), ("ОткрытьСклад_Стол3", "Активировать3")]:
        find(done["items"], group).setdefault("children", []).append({"name": name, "kind": "button", "title": "Склад"})
    assert spec.verify(expected, done)["ok"] is True
    find(done["items"], "КомандаСклад")["title"] = "Залишки"
    wrong = spec.verify(expected, done)
    assert not wrong["ok"] and "заголовок «Залишки», а в макеті «Склад»" in next(row for row in wrong["rows"] if row["name"] == "КомандаСклад")["problems"][0]


def test_plan_and_outline_for_the_agent():
    parsed, _ = spec.load(EXAMPLE)
    steps = spec.plan(parsed["forms"][0])
    assert steps[0].startswith("Додати button «КомандаСклад» (Склад) у групу «Кнопки» після «КомандаДашборд», команда КомандаСклад")
    assert spec.plan(parsed["forms"][1])[0].startswith("Нова форма")
    compiled = spec.compile_spec(EXAMPLE, {RMOP: real_file()})
    lines = spec.outline(compiled["forms"][0]["children"])
    assert any("КомандаСклад (button, команда КомандаСклад) «Склад» [+ нове]" in line for line in lines)


@pytest.fixture()
def db():
    connection = engine.connect()
    transaction = connection.begin()
    PluginRecord.__table__.create(connection, checkfirst=True)
    PluginRecordVersion.__table__.create(connection, checkfirst=True)
    session = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def client(db, monkeypatch):
    app = FastAPI()
    plugins.install(app, "1.23.0")
    app.dependency_overrides[get_db] = lambda: db
    row = db.get(CenterSnapshot, "plugin-mockups")
    # 0.7.0: the import reads Form.form of the EDT project on disk (here - the fixture), no EDT-MCP
    data = {"enabled": True, "settings": {"ui_base": "http://ui", "edt_src_dir": str(SRC)}}
    if row is None:
        db.add(CenterSnapshot(id="plugin-mockups", data=data))
    else:
        row.data = data
    db.commit()
    state = {"real": real_file()}
    test_client = TestClient(app)
    test_client.state = state
    return test_client


def test_api_flow_example_import_compile_tests_verify(client):
    base = "/api/v1/plugins/mockups"
    example = client.get(f"{base}/examples/task-26089").json()
    made = client.post(f"{base}/forms", json=example, headers=AGENT).json()
    key = made["key"]
    assert made["format"] == 2 and made["task_id"] == 26089
    assert any("ще не імпортовано" in item for item in client.post(f"{base}/forms/{key}/compile", json={}).json()["problems"])
    assert client.post(f"{base}/forms/{key}/import", json={"fqn": "Document.Нема.Forms.Ф"}, headers=PERSON).status_code == 502
    imported = client.post(f"{base}/forms/{key}/import", json={"fqn": RMOP}, headers=PERSON).json()
    assert imported["bases"][RMOP]["elements"] > 120
    compiled = client.post(f"{base}/forms/{key}/compile", json={}).json()
    assert compiled["problems"] == [] and [form["id"] for form in compiled["forms"]] == ["rmop", "sklad"]
    draft = client.post(f"{base}/forms/{key}/compile", json={"spec": "forms: [{id: x}]"}).json()     # unsaved text
    assert any("потрібен source" in item for item in draft["problems"])
    tested = client.post(f"{base}/forms/{key}/tests", json={"results": [{"name": "a", "ok": True, "steps": 3}, {"name": "b", "ok": False, "error": "крок 2"}]}, headers=PERSON).json()
    assert tested["tests"]["passed"] == 1 and tested["tests"]["total"] == 2
    verified = client.post(f"{base}/forms/{key}/verify", headers=AGENT).json()["verification"]
    rmop = next(form for form in verified["forms"] if form["id"] == "rmop")
    assert rmop["report"]["failed"] == 4 and verified["ok"] is False
    sklad = next(form for form in verified["forms"] if form["id"] == "sklad")
    assert "немає" in sklad["error"]                      # the new form is not implemented yet
    md = client.get(f"{base}/forms/{key}/agent.md").text
    assert "### Що реалізувати" in md and "КомандаСклад" in md and "## Перевірка реалізації" in md and "сценарії" not in md.split("## Специфікація")[0][:0]
    assert "## Останній прогін сценаріїв" in md
    feature = client.get(f"{base}/forms/{key}/feature").text
    assert feature.startswith("# language: ru") and "Сценарий: 4. Конфлікт залишку" in feature and "я нажимаю на кнопку с именем 'КомандаСклад'" in feature
    assert client.post(f"{base}/forms/{key}/status", json={"status": "approved"}, headers=AGENT).status_code == 403


def test_agent_prompt_v2(client, db):
    from app.plugins import hooks

    paragraphs = hooks.agent_prompt(db, {"task_id": 777001}, {"contour": "dev", "access": "write"})
    assert "POST http://127.0.0.1:8000/api/v1/plugins/mockups/forms/<key>/import" in paragraphs[0]
    assert "compile" in paragraphs[0] and "scenarios" in paragraphs[0]


def test_language_has_spec_and_sketch(client):
    text = client.get("/api/v1/plugins/mockups/language").text
    assert text.startswith("# Макет інтерфейсу v2") and "# Мова макетів форм" in text


def test_frontend_fixture_is_the_backend_compile():
    """The frontend runtime tests use a compiled copy of the example: it must be what the backend compiles now."""
    path = Path(__file__).parent / "fixtures" / "mockups" / "task-26089.compiled.json"
    compiled = spec.compile_spec(EXAMPLE, {RMOP: real_file()})
    assert json.loads(path.read_text(encoding="utf-8")) == json.loads(json.dumps(compiled, ensure_ascii=False))


LAYOUT_XML = """<?xml version="1.0" encoding="UTF-8"?>
<form:Form xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:form="http://g5.1c.ru/v8/dt/form">
  <items xsi:type="form:FormGroup"><name>Кнопки</name><id>1</id>
    <extInfo xsi:type="form:UsualGroupExtInfo"><group>AlwaysHorizontal</group><representation>WeakSeparation</representation><showTitle>false</showTitle></extInfo>
    <items xsi:type="form:Button"><name>ВыдачаВПрокат</name><id>2</id><enabled>false</enabled>
      <commandName>Form.Command.Выдача</commandName><width>20</width><height>2</height><horizontalStretch>true</horizontalStretch>
      <backColor><red>204</red><green>255</green><blue>204</blue></backColor></items>
    <items xsi:type="form:Button"><name>Настройки</name><id>3</id><commandName>Form.Command.Настройки</commandName></items>
  </items>
  <items xsi:type="form:FormField"><name>СкладВыдачи</name><id>4</id><visible>false</visible><titleLocation>None</titleLocation>
    <extInfo xsi:type="form:InputFieldExtInfo"><horizontalStretch>true</horizontalStretch></extInfo></items>
  <formCommands><name>Настройки</name><id>1</id><picture><picture>CommonPicture.Налаштування</picture></picture><representation>Picture</representation></formCommands>
</form:Form>"""


def test_layout_from_form_file(tmp_path):
    """0.4.0: width/height/stretch/title place/availability/colors from the .form; the picture of a button from its command."""
    layout = edt.parse_layout(LAYOUT_XML)
    assert layout["ВыдачаВПрокат"] == {"disabled": True, "width": 20, "height": 2, "stretch": True, "backColor": "#ccffcc"}
    assert layout["Настройки"] == {"picture": "Налаштування", "representation": "Picture"}
    assert layout["СкладВыдачи"] == {"hidden": True, "titleLocation": "None", "stretch": True}
    assert layout["Кнопки"] == {"representation": "WeakSeparation", "showTitle": False}
    folder = tmp_path / "DataProcessors" / "РМ" / "Forms" / "Ф"
    folder.mkdir(parents=True)
    (folder / "Form.form").write_text(LAYOUT_XML, encoding="utf-8")
    assert edt.read_layout(str(tmp_path), "DataProcessor.РМ.Forms.Ф")["ВыдачаВПрокат"]["height"] == 2
    assert edt.read_layout(str(tmp_path), "DataProcessor.РМ.Forms.Інша") is None and edt.read_layout(None, "x") is None
    items = [{"name": "Кнопки", "children": [{"name": "ВыдачаВПрокат"}, {"name": "Нове"}]}]
    assert edt.apply_layout(items, layout) == 2 and items[0]["children"][0]["layout"]["width"] == 20 and "layout" not in items[0]["children"][1]
    assert edt.form_path("/s", "CommonForm.Ф").replace("\\", "/") == "/s/CommonForms/Ф/Form.form"


def test_base_from_form_file_by_the_reader_of_the_core(tmp_path):
    """0.7.0: the base is read from Form.form by app.forms (the reader of «EDT (веб)»): kinds of the spec, layout of the .form."""
    rmop = real_file()
    assert rmop["title"] == "Робоче місце оператора прокату гірськолижного спорядження" and rmop["reader"] == "file"
    assert rmop["form_layout"]["group"] == "Vertical" and rmop["form_layout"]["commandBarLocation"] == "None"
    assert find(rmop["items"], "ГруппаПанелей")["grouping"] == "alwaysHorizontal"
    button = find(rmop["items"], "ВыдачаВПрокат")
    assert button["kind"] == "button" and button["title"] == "Видача у прокат" and button["type"] == "UsualButton"
    assert button["layout"]["width"] == 20 and button["layout"]["horizontalStretch"] is True
    table1 = find(rmop["items"], "Стол1")
    assert table1["kind"] == "group" and table1["grouping"] == "vertical" and table1["layout"]["width"] == 30
    field = find(rmop["items"], "МоментВыдачи_Стол1")
    assert field["kind"] == "field" and field["field"] == "input" and field["visible"] is False
    assert field["layout"]["dataChars"] == 7 and field["layout"]["defStretch"] is False      # a date: 7 characters, no stretch
    assert find(rmop["items"], "Телефон_Стол1")["decoration"] == "label"
    assert len(spec.expected_names(rmop["items"])) > 120
    with pytest.raises(formbase.FormImportError):
        formbase.import_form(str(SRC), "DataProcessor.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения.Forms.Нема")
    with pytest.raises(formbase.FormImportError):
        formbase.import_form(str(SRC), "DataProcessor.../Forms.x")
    with pytest.raises(formbase.FormImportError):
        formbase.import_form(str(tmp_path / "нема"), RMOP)
    folder = tmp_path / "DataProcessors" / "РМ" / "Forms" / "Ф"
    folder.mkdir(parents=True)
    (folder / "Form.form").write_text(LAYOUT_XML, encoding="utf-8")
    small = formbase.import_form(str(tmp_path), "DataProcessor.РМ.Forms.Ф")
    settings = find(small["items"], "Настройки")
    assert settings["command"] == "Настройки" and settings["layout"]["picture"] == "CommonPicture.Налаштування"
    assert settings["layout"]["representation"] == "Picture"
    assert find(small["items"], "ВыдачаВПрокат")["layout"]["enabled"] == "false"


def test_old_base_layout_is_normalized_to_the_words_of_the_form():
    """0.7.0: a base imported before (layout of mockups 0.4) keeps working: stretch/disabled/hidden/align/picture."""
    assert formbase.normalize_layout({"stretch": True, "disabled": True, "align": "Right", "spacing": "Half", "picture": "Х", "width": 3}) == {
        "horizontalStretch": True, "enabled": "false", "groupHorizontalAlign": "Right", "verticalSpacing": "Half",
        "picture": "CommonPicture.Х", "width": 3}
    old = real("rmop-form", "rmop-object")
    find(old["items"], "Кнопки")["layout"] = {"hidden": True}
    compiled = spec.compile_spec("forms: [{id: f, source: X, changes: [{add: {name: Н, kind: button, layout: {stretch: true}}, to: ГруппаПанелей}]}]",
                                 {"X": old})
    form = compiled["forms"][0]
    assert find(form["children"], "Кнопки")["visible"] is False and find(form["children"], "Н")["layout"] == {"horizontalStretch": True}
    assert form["layout"] == {"group": "Vertical"}


def test_new_element_takes_the_size_of_its_neighbours_and_mock_adds_layout():
    """0.4.1: «Склад» added among the 2-line stretched buttons of the РМОП is the same size; the mock layer adds the color
    the code of the form sets; the plan names the EDT properties."""
    base = {"title": "РМОП", "items": [
        {"name": "Активация1", "kind": "group", "grouping": "alwaysHorizontal", "children": [
            {"name": "АктивироватьСтол4", "kind": "button", "layout": {"height": 2, "stretch": True, "disabled": True, "backColor": "#ccffcc"}},
            {"name": "УказатьЯчейку1", "kind": "button", "layout": {"height": 2, "stretch": True}}]},
        {"name": "Стол1", "kind": "group", "layout": {"width": 30}, "children": []}]}
    text = """forms:
  - id: rmop
    source: DataProcessor.X.Forms.Y
    changes:
      - add: {name: ОткрытьСклад_Стол1, kind: button, title: Склад, command: КомандаСкладСтол1}
        to: Активация1
      - add: {name: Свій, kind: button, title: Свій, layout: {height: 1}}
        to: Активация1
    mock:
      Стол1: {layout: {backColor: '#ccffcc'}}
"""
    compiled = spec.compile_spec(text, {"DataProcessor.X.Forms.Y": base})
    assert compiled["problems"] == []
    group = compiled["forms"][0]["children"][0]
    added = next(item for item in group["children"] if item["name"] == "ОткрытьСклад_Стол1")
    assert added["layout"] == {"height": 2, "horizontalStretch": True, "inherited": "АктивироватьСтол4"}  # 0.7.0: words of the .form  # size only, not color/availability
    assert next(item for item in group["children"] if item["name"] == "Свій")["layout"] == {"height": 1}
    assert compiled["forms"][0]["children"][1]["layout"] == {"width": 30, "backColor": "#ccffcc"}
    parsed, _ = spec.load(text)
    steps = spec.plan(parsed["forms"][0], compiled["forms"][0])
    assert "Высота 2, РастягиватьПоГоризонтали = Истина (як «АктивироватьСтол4»)" in steps[0]



def test_session_token_paths_for_mockups():
    """Aftertime 1.68.0: the token of an agent session reaches the mockups (reads, the agent's writes), not archive/restore."""
    from app.auth import permissions

    ok = permissions.session_token_path
    base = "/api/v1/plugins/mockups"
    assert ok("GET", f"{base}/language", "s-1") and ok("GET", f"{base}/forms/m-1/agent.md", "s-1")
    for path in ("/forms", "/forms/m-1/import", "/forms/m-1/compile", "/forms/m-1/tests", "/forms/m-1/verify", "/forms/m-1/status"):
        assert ok("POST", base + path, "s-1"), path
    assert ok("PUT", f"{base}/forms/m-1", "s-1")
    assert not ok("DELETE", f"{base}/forms/m-1", "s-1") and not ok("POST", f"{base}/forms/m-1/restore", "s-1")
    assert not ok("PUT", "/api/v1/plugins/mockups/settings", "s-1") and not ok("POST", "/api/v1/lab/secrets", "s-1")


def test_agent_session_writes_only_mockups_of_its_task(client, monkeypatch):
    """0.6.0: an agent session (token AFTERTIME_SESSION_TOKEN) creates its mockup in its task, changes only those of its
    task, is always «agent» (cannot approve with a «person» header)."""
    base = "/api/v1/plugins/mockups"
    other = client.post(f"{base}/forms", json={"title": "чужий", "task_id": 1, "spec": "forms: []"}, headers=PERSON).json()["key"]
    monkeypatch.setattr(mockups, "session_task", lambda request, db: (True, 777001))
    made = client.post(f"{base}/forms", json={"title": "Угода", "spec": "forms: []"}, headers=PERSON).json()
    assert made["task_id"] == 777001
    assert client.post(f"{base}/forms", json={"title": "x", "task_id": 1}).status_code == 403
    key = made["key"]
    assert client.put(f"{base}/forms/{key}", json={"spec": "forms: [{id: a}]", "task_id": 1}).json()["task_id"] == 777001
    assert client.post(f"{base}/forms/{key}/compile", json={}).status_code == 200
    assert client.post(f"{base}/forms/{key}/status", json={"status": "review"}).json()["status"] == "review"
    assert client.post(f"{base}/forms/{key}/status", json={"status": "approved"}, headers=PERSON).status_code == 403
    for call in (lambda: client.put(f"{base}/forms/{other}", json={"spec": "x"}),
                 lambda: client.post(f"{base}/forms/{other}/compile", json={}),
                 lambda: client.post(f"{base}/forms/{other}/status", json={"status": "review"}),
                 lambda: client.post(f"{base}/forms/{other}/import", json={"fqn": RMOP}),
                 lambda: client.post(f"{base}/forms/{other}/verify")):
        answer = call()
        assert answer.status_code == 403 and "#777001" in answer.json()["detail"]
    assert client.get(f"{base}/forms/{other}").status_code == 200            # reads stay open
    monkeypatch.setattr(mockups, "session_task", lambda request, db: (True, None))
    assert client.post(f"{base}/forms", json={"title": "x"}).status_code == 403   # a session without a task


def test_agent_prompt_names_the_session_token(client, db):
    from app.plugins import hooks

    assert "$AFTERTIME_SESSION_TOKEN" in hooks.agent_prompt(db, {"task_id": 777001}, {"contour": "dev", "access": "write"})[0]
