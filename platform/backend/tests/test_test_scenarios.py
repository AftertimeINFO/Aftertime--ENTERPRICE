"""Vanessa scenarios kept in Aftertime (env_ai_dev#28)."""

import uuid

import pytest

from app.services import test_scenarios as ts

FEATURE = """# language: ru
# encoding: utf-8
# ЗГЕНЕРОВАНО new-ski-chain-features.ps1 із data\\chain-defs.json — не редагувати вручну.
@SKI_CHAIN_X
Функционал: Ланцюжок

Контекст:
    И я подключаю профиль TestClient "SKI_E2E_Cashier"

Сценарий: Ланцюжок
    # ---- початок дня: касир відкриває зміну ----
    И я нажимаю на кнопку с именем "Открыть"
    И я нажимаю на кнопку с именем "ЗаказатьСнаряжение"
    И я выполняю команду системы 'verify-ski-chain.ps1 -Phase order' и сохраняю результат в переменную 'ПеревіркаЗамовлення'
    И Я запоминаю значение выражения 'СокрЛП(Контекст.ПеревіркаЗамовлення)' в переменную "ПеревіркаЗамовлення"
    Тогда переменная "ПеревіркаЗамовлення" имеет значение "SKI_CHAIN_ORDER_VERIFIED"
    И я выполняю команду системы 'assert-ski-stock.ps1' и сохраняю результат в переменную 'ПеревіркаЗалишків'
    Тогда переменная "ПеревіркаЗалишків" имеет значение "SKI_STOCK_VERIFIED"
    И я нажимаю на кнопку с именем "ВыдачаВПрокат"
    Тогда переменная "ПеревіркаВидачі" имеет значение "SKI_CHAIN_ISSUE_VERIFIED"
    И я нажимаю на кнопку с именем "ЗакрытьНакладную1"
    # ---- катання: час зсувається ----
    И я жду 1 секунд
"""


def test_feature_splits_into_phase_blocks_and_renders_back():
    scenario = ts.parse(FEATURE)
    assert [block["phase"] for block in scenario["blocks"]] == ["order", "issue", None, None]
    assert scenario["blocks"][0]["title"] == "початок дня: касир відкриває зміну"
    assert scenario["blocks"][1]["title"] == "Видача" and scenario["blocks"][3]["title"] == "катання: час зсувається"
    # the checks after the order phase stay with it; the next action opens the issue block
    assert scenario["blocks"][0]["steps"][-1].endswith('"SKI_STOCK_VERIFIED"')
    text = ts.render(scenario, "chain-x", 3)
    assert ts.without_source(text) == ts.without_source(FEATURE)
    assert text.split("\n")[2].startswith(ts.SOURCE_PREFIX + ", тест chain-x, версія 3")
    # a feature generated from Aftertime parses to the same content (its source line is not part of it)
    assert ts.digest(ts.parse(text)) == ts.digest(scenario)


def test_invalid_scenarios_are_refused():
    with pytest.raises(ts.ScenarioError):
        ts.parse("Функционал: без сценарію\n")
    with pytest.raises(ts.ScenarioError):
        ts.validate({"scenario": "Сценарий: x", "blocks": [{"steps": ["два\nрядки"]}]})


def test_scenario_versions_through_the_api(tmp_path, monkeypatch):
    from fastapi import HTTPException

    from app.api import test_scenarios as api
    from app.db import SessionLocal
    from app.models import LabTest, LabTestScenario

    (tmp_path / "vanessa" / "features").mkdir(parents=True)
    test_id = f"t-scn-{uuid.uuid4().hex[:6]}"
    (tmp_path / "vanessa" / "features" / "43_Ланцюжок_x.feature").write_text(FEATURE, encoding="utf-8")
    monkeypatch.setattr(api, "stand_dir", lambda: tmp_path)
    with SessionLocal() as db:
        db.add(LabTest(id=test_id, title="x", suites=[{"id": "s", "title": "s"}], feature="43_Ланцюжок_x.feature"))
        db.commit()
        try:
            assert api.import_one(test_id, db)["status"] == "imported"
            assert api.import_one(test_id, db)["status"] == "unchanged"  # same content: no new version
            view = api.get_scenario(test_id, db)
            assert view["version"] == 1 and view["source"] == "stand"
            blocks = view["blocks"]
            blocks[3]["steps"].append("    И я жду 2 секунд")
            saved = api.put_scenario(test_id, {"base_version": 1, "blocks": blocks, "note": "довше катання"}, db)
            assert saved["version"] == 2 and saved["created"] and saved["source"] == "aftertime"
            with pytest.raises(HTTPException) as stale:
                api.put_scenario(test_id, {"base_version": 1, "blocks": blocks}, db)
            assert stale.value.status_code == 409
            feature = api.get_feature(test_id, db)
            assert feature.headers["X-Scenario-Version"] == "2" and "И я жду 2 секунд" in feature.body.decode("utf-8")
            assert any(item["test_id"] == test_id and item["version"] == 2 for item in api.list_scenarios(db))
        finally:
            db.query(LabTestScenario).filter(LabTestScenario.test_id == test_id).delete()
            db.query(LabTest).filter(LabTest.id == test_id).delete()
            db.commit()
