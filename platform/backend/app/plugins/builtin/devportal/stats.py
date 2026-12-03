"""Statistics of development (devportal 0.2.0, Aftertime 1.10.0): team (DORA-like, from Bitrix24 and E2E runs) and
each person (hours, closed tasks, lead time, returns). Pure functions: the data comes in, numbers go out.

Per-person numbers are for self-review and planning, not for ranking (SPACE): the view says so.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from statistics import median
from typing import Any, Iterable

from app.plugins.builtin.devportal.backend import BULK_ENTRY_SECONDS, CLOSED, TYPE_COLORS, TYPE_TITLES, _int, classify

DONE = {4, 5}                       # completed (and «awaiting control»): a declined task (7) is not throughput
WORK_STAGES = ("Розробка",)         # where the work goes on
CHECK_STAGES = ("Тестування", "Вирішені")
RETURN_TO = ("Розробка",)


def _dt(value: Any) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value)) if value else None
    except ValueError:
        return None


def week_of(day: date) -> str:
    """Monday of the ISO week, as the key of a weekly bucket."""
    return (day - timedelta(days=day.weekday())).isoformat()


def weeks(since: date, until: date) -> list[str]:
    keys, cursor = [], since - timedelta(days=since.weekday())
    while cursor <= until:
        keys.append(cursor.isoformat())
        cursor += timedelta(days=7)
    return keys


def _median(values: Iterable[float]) -> float | None:
    items = [value for value in values if value is not None]
    return round(median(items), 1) if items else None


def stage_track(history: list[dict[str, Any]]) -> dict[str, Any]:
    """Stage changes of one task: time in each stage (hours) and returns from checking back to development."""
    moves = sorted((item for item in history if (item.get("field") or "").upper() == "STAGE"),
                   key=lambda item: str(item.get("createdDate") or ""))
    hours: dict[str, float] = defaultdict(float)
    returns: list[str] = []
    for current, following in zip(moves, moves[1:] + [None]):
        to = str((current.get("value") or {}).get("to") or "")
        start = _dt(current.get("createdDate"))
        end = _dt(following.get("createdDate")) if following else None
        if start and end and to:
            hours[to] += (end - start).total_seconds() / 3600
        source = str((current.get("value") or {}).get("from") or "")
        if source in CHECK_STAGES and to in RETURN_TO and start:
            returns.append(start.date().isoformat())
    return {"hours": dict(hours), "returns": returns}


def compute(tasks: list[dict[str, Any]], histories: dict[int, list[dict[str, Any]]], entries: list[dict[str, Any]],
            runs: list[dict[str, Any]], users: set[int], since: date, until: date) -> dict[str, Any]:
    """``tasks`` - Bitrix24 tasks of the people (open and changed in the period), ``entries`` - their time entries,
    ``runs`` - E2E runs of Aftertime ({status, created_at, finished_at, version}), ``users`` - the people counted."""
    week_keys = weeks(since, until)
    in_period = lambda moment: moment is not None and since <= moment.date() <= until  # noqa: E731
    by_id = {_int(task.get("id")): task for task in tasks}
    every_task, tasks = tasks, [task for task in tasks if _int(task.get("responsibleId")) in users]  # team: their own

    closed = [task for task in tasks if _int(task.get("realStatus") or task.get("status")) in DONE
              and in_period(_dt(task.get("closedDate")))]
    opened = [task for task in tasks if in_period(_dt(task.get("createdDate")))]
    open_now = [task for task in tasks if _int(task.get("realStatus") or task.get("status")) not in CLOSED]

    def lead_days(task: dict[str, Any]) -> float | None:
        created, done = _dt(task.get("createdDate")), _dt(task.get("closedDate"))
        return (done - created).total_seconds() / 86400 if created and done else None

    throughput = {key: {week: 0 for week in week_keys} for key in TYPE_TITLES}
    for task in closed:
        throughput[classify(task.get("title") or "")][week_of(_dt(task["closedDate"]).date())] += 1
    lead_by_type = {key: _median(lead_days(task) for task in closed if classify(task.get("title") or "") == key)
                    for key in TYPE_TITLES}
    tracks = {task_id: stage_track(history) for task_id, history in histories.items()}
    returns_in_period = {task_id: [day for day in track["returns"] if since.isoformat() <= day <= until.isoformat()]
                         for task_id, track in tracks.items()}
    closed_with_return = [task for task in closed if tracks.get(_int(task["id"]), {}).get("returns")]
    stage_hours: dict[str, list[float]] = defaultdict(list)
    for task in closed:
        for stage, value in (tracks.get(_int(task["id"])) or {}).get("hours", {}).items():
            stage_hours[stage].append(value)
    late = [task for task in closed if task.get("deadline") and _dt(task.get("closedDate")) and _dt(task["deadline"])
            and _dt(task["closedDate"]) > _dt(task["deadline"])]
    incidents_opened = [task for task in opened if classify(task.get("title") or "") == "incident"]
    changes_closed = [task for task in closed if classify(task.get("title") or "") == "change"]

    wip: dict[str, int] = defaultdict(int)
    for task in open_now:
        wip[str(task.get("_stage") or "без стадії")] += 1

    # E2E runs: per week by result, and how often a new DEV version was tested (delivery to the test stand)
    run_weeks = {week: {"passed": 0, "failed": 0, "other": 0} for week in week_keys}
    versions: dict[str, str] = {}
    for run in runs:
        moment = _dt(run.get("created_at"))
        if not in_period(moment):
            continue
        status = str(run.get("status") or "")
        bucket = "passed" if status in ("passed", "completed", "success") else "failed" if status in ("failed", "broken", "error") else "other"
        run_weeks[week_of(moment.date())][bucket] += 1
        version = str(run.get("version") or "")
        if version and (version not in versions or moment.isoformat() < versions[version]):
            versions[version] = moment.isoformat()
    version_weeks = {week: 0 for week in week_keys}
    for first_seen in versions.values():
        version_weeks[week_of(datetime.fromisoformat(first_seen).date())] += 1

    # people: hours by week and type, closed tasks, lead time, returns
    people: dict[int, dict[str, Any]] = {}
    for user in sorted(users):
        people[user] = {"user_id": user, "name": "", "hours_by_week": {week: 0.0 for week in week_keys},
                        "hours_by_type": {key: 0.0 for key in TYPE_TITLES}, "hours": 0.0, "bulk_hours": 0.0,
                        "closed": 0, "closed_by_type": {key: 0 for key in TYPE_TITLES}, "lead_days": None,
                        "returns": 0, "open": 0, "overdue_open": 0, "late_closed": 0}
    for entry in entries:
        user = _int(entry.get("USER_ID"))
        moment = _dt(entry.get("CREATED_DATE"))
        if user not in people or not in_period(moment):
            continue
        hours = _int(entry.get("SECONDS")) / 3600
        task = by_id.get(_int(entry.get("TASK_ID"))) or {}
        person = people[user]
        person["hours"] += hours
        person["hours_by_week"][week_of(moment.date())] += hours
        person["hours_by_type"][classify(task.get("title") or "")] += hours
        if _int(entry.get("SECONDS")) > BULK_ENTRY_SECONDS:
            person["bulk_hours"] += hours
    for user, person in people.items():
        mine = lambda items: [task for task in items if _int(task.get("responsibleId")) == user]  # noqa: E731
        my_closed = mine(closed)
        person["closed"] = len(my_closed)
        for task in my_closed:
            person["closed_by_type"][classify(task.get("title") or "")] += 1
        person["lead_days"] = _median(lead_days(task) for task in my_closed)
        person["returns"] = sum(len(returns_in_period.get(_int(task["id"]), [])) for task in mine(every_task))
        person["open"] = len(mine(open_now))
        person["overdue_open"] = sum(1 for task in mine(open_now) if task.get("_overdue"))
        person["late_closed"] = len(mine(late))
        names = [task.get("responsible", {}).get("name") for task in mine(tasks) if isinstance(task.get("responsible"), dict)]
        person["name"] = next((name for name in names if name), "")
        for key in ("hours", "bulk_hours"):
            person[key] = round(person[key], 2)
        person["hours_by_week"] = {week: round(value, 2) for week, value in person["hours_by_week"].items()}
        person["hours_by_type"] = {key: round(value, 2) for key, value in person["hours_by_type"].items()}

    return {
        "since": since.isoformat(), "until": until.isoformat(), "weeks": week_keys, "types": dict(TYPE_TITLES), "type_colors": dict(TYPE_COLORS),
        "team": {
            "closed": len(closed), "opened": len(opened), "open_now": len(open_now),
            "throughput": throughput,
            "lead_days_by_type": lead_by_type,
            "lead_days": _median(lead_days(task) for task in closed),
            "incident_restore_days": lead_by_type.get("incident"),
            "incidents_opened": len(incidents_opened), "changes_closed": len(changes_closed),
            "incident_per_change": round(len(incidents_opened) / len(changes_closed), 2) if changes_closed else None,
            "returns": sum(len(days) for days in returns_in_period.values()),
            "closed_with_return_share": round(len(closed_with_return) / len(closed), 2) if closed else None,
            "late_closed_share": round(len(late) / len(closed), 2) if closed else None,
            "stage_hours_median": {stage: _median(values) for stage, values in sorted(stage_hours.items())},
            "wip_by_stage": dict(sorted(wip.items())),
            "e2e_runs": run_weeks, "dev_versions_tested": version_weeks, "dev_versions": len(versions),
        },
        "people": list(people.values()),
    }
