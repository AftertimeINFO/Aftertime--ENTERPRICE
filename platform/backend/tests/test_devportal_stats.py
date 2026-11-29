"""Statistics of the devportal plugin (Aftertime 1.10.0): stage track, team and people numbers."""

from datetime import date

from app.plugins.builtin.devportal.stats import compute, stage_track, week_of, weeks


def move(at, source, to):
    return {"field": "STAGE", "createdDate": at, "value": {"from": source, "to": to}}


def test_weeks_and_stage_track():
    assert week_of(date(2026, 11, 28)) == "2026-11-23"
    assert weeks(date(2026, 11, 20), date(2026, 11, 28)) == ["2026-11-16", "2026-11-23"]
    track = stage_track([
        move("2026-11-25T23:33:45+02:00", "Нові", "Розробка"),
        move("2026-11-26T02:43:26+02:00", "Розробка", "Вирішені"),
        move("2026-11-26T13:09:06+02:00", "Вирішені", "Розробка"),
        move("2026-11-26T13:36:44+02:00", "Розробка", "Тестування"),
        move("2026-11-26T14:58:48+02:00", "Тестування", "Розробка"),
        move("2026-11-26T15:58:48+02:00", "Розробка", "Вирішені"),
    ])
    assert track["returns"] == ["2026-11-26", "2026-11-26"]
    assert round(track["hours"]["Розробка"], 2) == round(3.161 + 0.461 + 1.0, 2)
    assert "Вирішені" in track["hours"] and round(track["hours"]["Тестування"], 2) == 1.37


def test_team_and_people():
    tasks = [
        {"id": "1", "title": "[CHANGE] A", "realStatus": "5", "responsibleId": "249", "createdDate": "2026-11-20T10:00:00+02:00",
         "closedDate": "2026-11-24T10:00:00+02:00", "deadline": "2026-11-23T10:00:00+02:00"},
        {"id": "2", "title": "[INCIDENT] B", "realStatus": "4", "responsibleId": "249", "createdDate": "2026-11-25T10:00:00+02:00",
         "closedDate": "2026-11-26T10:00:00+02:00"},
        {"id": "3", "title": "C", "realStatus": "2", "responsibleId": "249", "createdDate": "2026-11-01T10:00:00+02:00",
         "_stage": "Розробка", "_overdue": True},
        {"id": "4", "title": "[CHANGE] чужа", "realStatus": "5", "responsibleId": "169", "createdDate": "2026-11-20T10:00:00+02:00",
         "closedDate": "2026-11-21T10:00:00+02:00"},
        {"id": "5", "title": "[CHANGE] відхилена", "realStatus": "7", "responsibleId": "249", "createdDate": "2026-11-20T10:00:00+02:00",
         "closedDate": "2026-11-21T10:00:00+02:00"},
    ]
    histories = {1: [move("2026-11-22T10:00:00+02:00", "Нові", "Розробка"), move("2026-11-23T10:00:00+02:00", "Тестування", "Розробка")]}
    entries = [
        {"TASK_ID": "1", "USER_ID": "249", "SECONDS": "3600", "CREATED_DATE": "2026-11-24T09:00:00+02:00"},
        {"TASK_ID": "4", "USER_ID": "249", "SECONDS": "18000", "CREATED_DATE": "2026-11-21T09:00:00+02:00"},
        {"TASK_ID": "1", "USER_ID": "413", "SECONDS": "600", "CREATED_DATE": "2026-11-24T09:00:00+02:00"},
    ]
    runs = [{"status": "passed", "created_at": "2026-11-24T10:00:00+00:00", "version": "1.90.0.0"},
            {"status": "failed", "created_at": "2026-11-25T10:00:00+00:00", "version": "1.90.0.0"},
            {"status": "passed", "created_at": "2026-11-26T10:00:00+00:00", "version": "1.90.1.0"}]
    result = compute(tasks, histories, entries, runs, {249}, date(2026, 11, 16), date(2026, 11, 28))
    team = result["team"]
    assert team["closed"] == 2 and team["open_now"] == 1          # another person's task and a declined one excluded
    assert team["throughput"]["change"]["2026-11-23"] == 1 and team["throughput"]["incident"]["2026-11-23"] == 1
    assert team["lead_days_by_type"]["change"] == 4.0 and team["incident_restore_days"] == 1.0
    assert team["incident_per_change"] == 1.0 and team["late_closed_share"] == 0.5
    assert team["returns"] == 1 and team["closed_with_return_share"] == 0.5
    assert team["wip_by_stage"] == {"Розробка": 1}
    assert team["e2e_runs"]["2026-11-23"] == {"passed": 2, "failed": 1, "other": 0} and team["dev_versions"] == 2
    person = result["people"][0]
    assert person["hours"] == 6.0 and person["bulk_hours"] == 5.0   # time in another's task counts for the person
    assert person["hours_by_type"]["change"] == 6.0 and person["closed"] == 2 and person["overdue_open"] == 1
