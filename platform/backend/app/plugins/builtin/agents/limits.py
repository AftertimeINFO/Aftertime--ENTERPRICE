"""Limits and cost of the agents plugin (Aftertime 1.22.0): what the Claude account may still spend, when a hit limit
resets and how much one turn really cost.

* Claude Code reports ``rate_limit_event`` (window ``five_hour`` / ``seven_day`` / ..., status ``allowed`` /
  ``allowed_warning`` / ``rejected``, ``resets_at``, ``utilization``); the runner passes it on as an event ``limit``,
  Aftertime keeps the latest per connection.
* A turn that ran into the limit ends with an error; Aftertime queues «continue» for the session and hands it to a
  runner only after the reset.
* ``total_cost_usd`` of Claude Code grows over the whole conversation (it is restored when a session is resumed), so a
  turn costs the difference to the previous total of the same conversation, not the total itself.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Any

SNAPSHOT_PREFIX = "agents-limit:"
WINDOW_TITLES = {"five_hour": "5 год", "seven_day": "7 днів", "seven_day_opus": "7 днів (Opus)",
                 "seven_day_sonnet": "7 днів (Sonnet)", "overage": "понад план"}
RESUME_PROMPT = ("Ліміт використання відновився. Продовж роботу над задачею з того місця, де зупинився: "
                 "спершу коротко звір, що вже зроблено, далі - наступний крок плану.")
LIMIT_TEXT = re.compile(r"(usage limit|rate limit|rate_limit|limit reached|hit your [\w -]{0,24}limit|429|overloaded_error|too many requests)", re.I)
EPOCH_TEXT = re.compile(r"limit reached\|(\d{10})")
# «You've hit your 5-hour limit · resets 10:40pm (Europe/Kyiv)» (Claude Code, 29.11, session #26089)
RESETS_TEXT = re.compile(r"resets\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?", re.I)
DEFAULT_WAIT = timedelta(minutes=15)


def snapshot_id(connection: str) -> str:
    return (SNAPSHOT_PREFIX + (connection or "default"))[:40]


def merge_limit(data: dict[str, Any] | None, info: dict[str, Any], session_id: str | None, now: datetime) -> dict[str, Any]:
    """The kept limits of a connection with one more ``rate_limit_event`` (by window)."""
    windows = dict((data or {}).get("windows") or {})
    window = str(info.get("type") or info.get("rate_limit_type") or "five_hour")
    # 1.28.0: a rejected window is used up (Claude Code sends no utilization then); otherwise the last known value stays
    used = info.get("utilization")
    if used is None and info.get("status") == "rejected":
        used = 1.0
    elif used is None and (windows.get(window) or {}).get("resets_at") == info.get("resets_at"):
        used = (windows.get(window) or {}).get("utilization")
    windows[window] = {"status": info.get("status"), "resets_at": info.get("resets_at"), "utilization": used,
                       "overage_status": info.get("overage_status"), "at": now.isoformat(), "session_id": session_id}
    return {**(data or {}), "windows": windows, "updated_at": now.isoformat()}


def _when(value: Any) -> datetime | None:
    if value in (None, ""):
        return None
    try:
        if isinstance(value, (int, float)) or str(value).isdigit():
            return datetime.fromtimestamp(float(value), UTC)
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (ValueError, OverflowError, OSError):
        return None


def blocked_until(data: dict[str, Any] | None, now: datetime) -> datetime | None:
    """Till when the connection may not be used: the latest reset of a rejected window, or of a hit noted by a turn."""
    found: list[datetime] = []
    for item in ((data or {}).get("windows") or {}).values():
        if item.get("status") == "rejected":
            found.append(_when(item.get("resets_at")) or (_when(item.get("at")) or now) + DEFAULT_WAIT)
    hit = _when((data or {}).get("hit_until"))
    if hit:
        found.append(hit)
    later = [moment for moment in found if moment > now]
    return max(later) if later else None


def limit_hit(body: dict[str, Any], data: dict[str, Any] | None, now: datetime) -> datetime | None:
    """When a finished turn stopped on the limit: the moment it resets (or a default wait); None - another error or none."""
    if body.get("status") != "error":
        return None
    text = " ".join(str(body.get(key) or "") for key in ("error", "result"))
    rejected = any(item.get("status") == "rejected" for item in ((data or {}).get("windows") or {}).values())
    if not (body.get("api_error_status") == 429 or rejected or LIMIT_TEXT.search(text)):
        return None
    epoch = EPOCH_TEXT.search(text)
    reset = _when(epoch.group(1)) if epoch else resets_from_text(text, now)
    return reset if reset and reset > now else (blocked_until(data, now) or now + DEFAULT_WAIT)


def limits_view(data: dict[str, Any] | None, now: datetime) -> list[dict[str, Any]]:
    """The windows of a connection for the interface: title, used part, status, reset."""
    rows = []
    for window, item in sorted(((data or {}).get("windows") or {}).items()):
        reset = _when(item.get("resets_at"))
        if reset and reset <= now and item.get("status") == "rejected":
            item = {**item, "status": "allowed"}  # the window has reset since the last event
        used = item.get("utilization")
        if reset and reset <= now:
            used = None  # a new window: what was used before the reset says nothing now
        elif used is None and item.get("status") == "rejected":
            used = 1.0
        rows.append({"window": window, "title": WINDOW_TITLES.get(window, window), "status": item.get("status"),
                     "utilization": used, "resets_at": reset.isoformat() if reset else None, "at": item.get("at")})
    # 1.28.0: the 5-hour and the weekly windows are always shown; Claude Code reports a window only near its limit
    for window in ("five_hour", "seven_day"):
        if not any(row["window"] == window for row in rows):
            rows.append({"window": window, "title": WINDOW_TITLES[window], "status": None, "utilization": None,
                         "resets_at": None, "at": None, "unknown": True})
    return sorted(rows, key=lambda row: (row["window"] != "five_hour", row["window"]))


def cost_delta(reported: float, previous: float | None, same_chain: bool) -> float:
    """What one turn cost: Claude Code reports the total of the conversation; a new chain starts from zero."""
    reported = max(0.0, float(reported or 0))
    if not same_chain or previous is None or reported < previous:
        return reported
    return reported - previous


def recount(finishes: list[dict[str, Any]]) -> list[float]:
    """Per-turn costs of a session from its ``finish`` events in order (the reported totals)."""
    out, previous = [], None
    for item in finishes:
        reported = float(item.get("cost_total", item.get("cost_usd")) or 0)
        out.append(round(cost_delta(reported, previous, True), 6))
        if reported > 0:
            previous = reported
    return out


def resets_from_text(text: str, now: datetime) -> datetime | None:
    """The reset named in the words of Claude Code («resets 10:40pm (Europe/Kyiv)»): the next such moment after now."""
    found = RESETS_TEXT.search(text or "")
    if not found:
        return None
    hour, minute, half, zone = int(found.group(1)), int(found.group(2) or 0), (found.group(3) or "").lower(), found.group(4)
    if half == "pm" and hour < 12:
        hour += 12
    if half == "am" and hour == 12:
        hour = 0
    if hour > 23 or minute > 59:
        return None
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo(zone) if zone else UTC
    except Exception:  # noqa: BLE001 - an unknown zone: UTC
        tz = UTC
    local = now.astimezone(tz)
    moment = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if moment <= local:
        moment += timedelta(days=1)
    return moment.astimezone(UTC)


def released(data: dict[str, Any] | None, now: datetime) -> dict[str, Any]:
    """1.28.0: «Спробувати зараз» - a person lets the queue go before the noted reset (the limit is shared with other
    clients of the account and may already be back). Rejected windows become «allowed_warning», the noted hit is dropped;
    a turn that hits the limit again notes it anew."""
    out = dict(data or {})
    windows = {key: dict(value) for key, value in (out.get("windows") or {}).items()}
    for value in windows.values():
        if value.get("status") == "rejected":
            value["status"] = "allowed_warning"
    out["windows"] = windows
    out.pop("hit_until", None)
    out["released_at"] = now.isoformat()
    return out
