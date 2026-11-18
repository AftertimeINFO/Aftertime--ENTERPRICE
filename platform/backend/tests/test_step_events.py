"""Phases and timeline of a run from its step events (ski_hire/DEV/env_ai_dev#34)."""

from datetime import UTC, datetime, timedelta

from app.services import step_events, test_scenarios

FEATURE = """# language: ru
# encoding: utf-8
@tag
Функционал: Тест
Контекст:
    И я подключаю клиент
Сценарий: Видача
    # ---- Вхід ----
    И я нажимаю на кнопку с именем "ВводКода"
    # ---- Замовлення ----
    И я нажимаю на кнопку с именем "СоздатьЗаказ"
    И я нажимаю на кнопку с именем "Записать"
"""

T0 = datetime(2026, 11, 16, 12, 0, tzinfo=UTC)


def scenario_with_phases():
    scenario = test_scenarios.parse(FEATURE)
    scenario["blocks"][0]["phase"] = "login"
    scenario["blocks"][1]["phase"] = "order"
    return scenario


def test_rendered_lines_point_to_their_block_step_and_phase():
    scenario = scenario_with_phases()
    lines = test_scenarios.render(scenario, "t", 1).split("\n")
    by_text = {line.strip(): number for number, line in enumerate(lines, start=1)}
    assert step_events.locate(scenario, by_text['И я нажимаю на кнопку с именем "ВводКода"']) == (0, 1, "login")
    assert step_events.locate(scenario, by_text['И я нажимаю на кнопку с именем "Записать"']) == (1, 2, "order")
    # a Контекст step is a header line: no block
    assert step_events.locate(scenario, by_text["И я подключаю клиент"])[0] == -1
    assert step_events.locate(scenario, 999) == (None, None, None)


def _event(seconds, phase, status):
    return {"at": T0 + timedelta(seconds=seconds), "phase": phase, "status": status}


PHASES = [{"phase": "login", "element": "login_task"}, {"phase": "order", "element": "order_task"},
          {"phase": "issue", "element": "issue_task"}]


def test_phase_is_active_from_its_first_step_and_done_when_the_next_one_starts():
    states, timeline = step_events.derive(PHASES, [_event(0, "login", "started"), _event(5, "login", "passed"),
                                                   _event(60, "order", "started")], None)
    assert [item["state"] for item in states] == ["passed", "active", "pending"]
    assert states[0]["element"] == "login_task" and states[0]["inferred"] is False
    assert {"t": T0.isoformat(), "phase": "login", "state": "active"} in timeline
    # login is done when order begins, not when the bridge learns of the case end
    assert {"t": (T0 + timedelta(seconds=60)).isoformat(), "phase": "login", "state": "passed"} in timeline


def test_failed_step_fails_its_phase_and_later_phases_are_not_reached():
    states, timeline = step_events.derive(PHASES, [_event(0, "login", "started"), _event(1, "login", "passed"),
                                                   _event(10, "order", "started"), _event(20, "order", "failed")], "failed")
    assert [item["state"] for item in states] == ["passed", "failed", "not-reached"]
    assert {"t": (T0 + timedelta(seconds=20)).isoformat(), "phase": "order", "state": "failed"} in timeline


def test_passed_run_passes_phases_without_steps_as_inferred():
    states, _ = step_events.derive(PHASES, [_event(0, "login", "started"), _event(1, "login", "passed")], "passed")
    assert [item["state"] for item in states] == ["passed", "passed", "passed"]
    assert states[2]["inferred"] is True and states[0]["inferred"] is False


def test_merge_timeline_replaces_phase_entries_and_keeps_the_rest():
    current = [{"t": "2026-11-16T11:59:00+00:00", "status": "running"},
               {"t": "2026-11-16T12:30:00+00:00", "phase": "login", "state": "passed"}]
    derived = [{"t": "2026-11-16T12:00:00+00:00", "phase": "login", "state": "active"}]
    assert step_events.merge_timeline(current, derived) == [current[0], derived[0]]


def test_status_names_of_vanessa_are_normalized():
    assert step_events.normalize_status("start", "Started") == "started"
    assert step_events.normalize_status("end", "Success") == "passed"
    assert step_events.normalize_status("end", "Failed") == "failed"
    assert step_events.normalize_status("end", "Broken") == "broken"
    assert step_events.normalize_status("end", "Pending") == "failed"


def test_split_by_phases_keeps_the_lines_and_ends_each_phase_on_its_proof():
    scenario = test_scenarios.parse(FEATURE)
    before = test_scenarios.render(scenario, "t", 1)
    blocks, missing = test_scenarios.split_by_phases(
        scenario, ["login", "order", "issue"], {"login": "ВводКода", "order": "СоздатьЗаказ", "issue": "Выдать"})
    assert [(block["phase"], len(block["steps"])) for block in blocks] == [("login", 2), ("order", 3)]
    # the trailing lines after the last proof stay with the last phase; a phase without a proof gets no block
    assert missing == ["issue"]
    assert test_scenarios.render({**scenario, "blocks": blocks}, "t", 1) == before
    assert test_scenarios.layout(blocks) != test_scenarios.layout(scenario["blocks"])


def test_split_ends_a_phase_on_its_last_proof_before_the_next_phase():
    tail = ("    Тогда SKI_STOCK_VERIFIED\n    И скан ТоварыПоискБаркоду\n    И скан ТоварыПоискБаркоду\n"
            "    И я нажимаю ПечатьНакладной\n    Тогда SKI_E2E_VERIFIED\n")
    feature = FEATURE + tail
    scenario = test_scenarios.parse(feature)
    blocks, missing = test_scenarios.split_by_phases(scenario, ["login", "order", "serials", "issue", "verify"], {
        "login": "ВводКода", "order": "СоздатьЗаказ", "serials": "ТоварыПоискБаркоду", "issue": "ПечатьНакладной",
        "verify": "SKI_E2E_VERIFIED|SKI_STOCK_VERIFIED"})
    phases = [(block["phase"], block["steps"][-1].strip()) for block in blocks]
    # the early stock check is not "verify"; both scans are "serials"
    assert phases[2] == ("serials", "И скан ТоварыПоискБаркоду") and len(blocks[2]["steps"]) == 4
    assert phases[3:] == [("issue", "И я нажимаю ПечатьНакладной"), ("verify", "Тогда SKI_E2E_VERIFIED")]
    assert missing == []


def test_split_by_starts_opens_each_phase_on_its_first_visible_line():
    # env_ai_dev#34: the keypad after the cell button is "serials", closing the note is "issue", checks after it "verify"
    lines = ["    Форма авторизации", "    И ОК", "    И ВыбратьЗаказ", "    # скан", "    И ТоварыПоискБаркоду",
             "    И УказатьЯчейку1", "    И Кнопка9", "    И ПечатьНакладной1", "    И выполняю команду системы a",
             "    И ПечатьНакладной1", "    И ЗакрытьНакладную1", "    И выполняю команду системы b", ""]
    scenario = {"blocks": [{"title": "Кроки", "phase": None, "steps": lines}]}
    blocks, missing = test_scenarios.split_by_starts(scenario, ["login", "order", "serials", "issue", "verify"], {
        "login": "Форма авторизации", "order": "ВыбратьЗаказ", "serials": "ТоварыПоискБаркоду",
        "issue": "ПечатьНакладной", "verify": {"after": "ЗакрытьНакладную", "match": "выполняю команду системы"}})
    assert [(block["phase"], block["steps"][0].strip()) for block in blocks] == [
        ("login", "Форма авторизации"), ("order", "И ВыбратьЗаказ"), ("serials", "# скан"),
        ("issue", "И ПечатьНакладной1"), ("verify", "И выполняю команду системы b")]
    assert blocks[2]["steps"][-1].strip() == "И Кнопка9"
    assert blocks[3]["steps"][-1].strip() == "И ЗакрытьНакладную1"
    assert [line for block in blocks for line in block["steps"]] == lines and missing == []


def test_split_by_starts_reads_step_markers_and_skips_a_phase_the_test_has_not():
    # env_ai_dev#34: chains open phases at "# ---- <step> ----"; desks exists only when the order has several persons
    lines = ["    # ---- початок дня ----", "    И ВыбратьЗаказ", "    Тогда SKI_CHAIN_ORDER_VERIFIED",
             "    И АктивироватьСтол4", "    И ЗакрытьНакладную1", "    # ---- застава ----", "    И ЗалогПринят"]
    scenario = {"blocks": [{"title": "Кроки", "phase": None, "steps": lines}]}
    starts = {"order": r"^\s*# ---- початок дня",
              "desks": {"after": "SKI_CHAIN_ORDER_VERIFIED", "match": "ВыбратьЗаказ", "before": "АктивироватьСтол"},
              "issue": {"after": "SKI_CHAIN_ORDER_VERIFIED", "match": "АктивироватьСтол"},
              "deposit": r"^\s*# ---- застава"}
    blocks, missing = test_scenarios.split_by_starts(scenario, ["order", "desks", "issue", "deposit"], starts)
    assert [(block["phase"], len(block["steps"])) for block in blocks] == [("order", 3), ("issue", 2), ("deposit", 2)]
    assert missing == ["desks"]
    group = lines[:3] + ["    И ВыбратьЗаказ"] + lines[3:]
    blocks, missing = test_scenarios.split_by_starts({"blocks": [{"steps": group}]}, ["order", "desks", "issue", "deposit"], starts)
    assert [(block["phase"], len(block["steps"])) for block in blocks] == [("order", 3), ("desks", 1), ("issue", 2), ("deposit", 2)]
