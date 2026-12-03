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


def cost_delta(reported: float, previous: float | None, same_chain: bool, earlier: list[float] | None = None) -> float:
    """What one turn cost: Claude Code reports the total of the conversation; a new chain starts from zero.
    1.78.0: a conversation resumed from an earlier point (after a turn that failed or was stopped) reports a total lower
    than the last one - it grew from that earlier total, not from zero: the turn costs the difference to the latest
    earlier total that is not above it (before, the whole total was counted - e.g. 47.91 instead of 4.54)."""
    reported = max(0.0, float(reported or 0))
    if not same_chain or previous is None:
        return reported
    if reported >= previous:
        return reported - previous
    base = next((total for total in reversed(earlier or []) if 0 < total <= reported), 0.0)
    return reported - base


def recount(finishes: list[dict[str, Any]]) -> list[float]:
    """Per-turn costs of a session from its ``finish`` events in order (the reported totals)."""
    out, previous, totals = [], None, []
    for item in finishes:
        reported = float(item.get("cost_total", item.get("cost_usd")) or 0)
        out.append(round(cost_delta(reported, previous, True, totals), 6))
        if reported > 0:
            previous = reported
            totals.append(reported)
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


# ------------------------------------------------------------------ 1.76.0: prices of the API (the coefficients of the cost)
# The cost of a turn is what Claude Code reports (``total_cost_usd`` - it prices the tokens itself); Aftertime only takes
# the difference to the previous total. The table is the reference of Anthropic API prices per million tokens (claude-api
# skill, cached 2026-11-03) - it is not used to count the cost, only to explain it and to check what Claude Code reported:
# a cache write is 1.25x the input for 5 minutes and 2x for 1 hour (Claude Code writes the 1-hour cache - checked on the
# turns of 03.12: reported cost = table with the 1-hour write, to the cent).
PRICES: dict[str, dict[str, float]] = {
    "claude-fable-5-2": {"input": 8.0, "output": 40.0, "cache_read": 0.20},
    "claude-mythos-5-2": {"input": 8.0, "output": 40.0, "cache_read": 0.20},
    "claude-fable-5-1": {"input": 10.0, "output": 50.0, "cache_read": 1.0},
    "claude-fable-5": {"input": 10.0, "output": 50.0, "cache_read": 1.0},
    "claude-opus-5-5": {"input": 4.0, "output": 20.0, "cache_read": 0.20},
    "claude-opus-5": {"input": 5.0, "output": 25.0, "cache_read": 0.50},
    "claude-opus-4-8": {"input": 5.0, "output": 25.0, "cache_read": 0.50},
    "claude-opus-4-7": {"input": 5.0, "output": 25.0, "cache_read": 0.50},
    "claude-opus-4-6": {"input": 5.0, "output": 25.0, "cache_read": 0.50},
    "claude-sonnet-5-5": {"input": 2.0, "output": 10.0, "cache_read": 0.10},
    "claude-sonnet-5": {"input": 2.0, "output": 10.0, "cache_read": 0.20},
    "claude-sonnet-4-6": {"input": 3.0, "output": 15.0, "cache_read": 0.30},
    "claude-haiku-5-5": {"input": 0.10, "output": 0.50, "cache_read": 0.01},
    "claude-haiku-4-5": {"input": 1.0, "output": 5.0, "cache_read": 0.10},
}
CACHE_WRITE_5M, CACHE_WRITE_1H = 1.25, 2.0
PRICES_SOURCE = "Ціни API Anthropic за 1 млн токенів (довідник claude-api, станом на 03.11.2026)"


def price_of(model: str | None) -> dict[str, float] | None:
    """The prices of a model; an alias with a suffix (``claude-opus-5-5[1m]``, a date) - by the longest known prefix."""
    name = str(model or "").strip().lower()
    if name in PRICES:
        return PRICES[name]
    found = [key for key in PRICES if name.startswith(key)]
    return PRICES[max(found, key=len)] if found else None


def price_rows() -> list[dict[str, Any]]:
    return [{"model": model, **row, "cache_write_5m": round(row["input"] * CACHE_WRITE_5M, 4),
             "cache_write_1h": round(row["input"] * CACHE_WRITE_1H, 4)} for model, row in PRICES.items()]


def estimate(usage: dict[str, Any] | None, model: str | None) -> float | None:
    """The cost of the tokens of one turn by the table (the cache write - 1 hour, as Claude Code writes it)."""
    price = price_of(model)
    if price is None:
        return None
    usage = usage or {}
    tokens = lambda key: float(usage.get(key) or 0)  # noqa: E731
    return (tokens("input_tokens") * price["input"] + tokens("output_tokens") * price["output"]
            + tokens("cache_read_input_tokens") * price["cache_read"]
            + tokens("cache_creation_input_tokens") * price["input"] * CACHE_WRITE_1H) / 1_000_000


PERIOD_DAYS = {"month": 365.25 / 12, "year": 365.25}
CURRENCY_SYMBOLS = {"USD": "$", "UAH": "₴", "EUR": "€", "GBP": "£", "PLN": "zł"}


def currency(values: dict[str, Any] | None) -> dict[str, Any]:
    """1.77.0: the currency the cost is shown in and its rate to the dollar (prices of the API and of the packages)."""
    values = values or {}
    code = str(values.get("cost_currency") or "USD").strip().upper()[:8] or "USD"
    try:
        rate = float(values.get("cost_rate") or 1)
    except (TypeError, ValueError):
        rate = 1.0
    if code == "USD" or rate <= 0:
        rate = 1.0
    return {"code": code, "rate": rate, "symbol": CURRENCY_SYMBOLS.get(code, code), "base": "USD"}


def package_share(conn: dict[str, Any] | None, span: timedelta) -> float:
    """The part of the price of the package of a connection that falls on a span of time (by days)."""
    price = (conn or {}).get("package_price")
    if not price:
        return 0.0
    return float(price) * (span.total_seconds() / 86400) / PERIOD_DAYS.get((conn or {}).get("package_period") or "month", PERIOD_DAYS["month"])


def usage_summary(finishes: list[tuple[Any, ...]], now: datetime, periods: dict[str, timedelta],
                  connections: dict[str, dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Turns, cost reported by Claude Code, tokens and the estimate by the table - per period, per model and (1.77.0)
    per connection with the share of its package. ``finishes`` - (time, model, data of the finish event[, connection]).
    A turn is «за таблицею», when the reported cost and the estimate differ by at most 1% (or 0.1 cent).
    1.77.0 - the real cost of a period: the shares of the packages of the subscription connections (their tokens are
    paid by the package) plus the reported cost of the connections paid by tokens (API key, gateway, Bedrock…)."""
    connections = connections or {}
    out = []
    for key, span in periods.items():
        since = now - span
        models: dict[str, dict[str, Any]] = {}
        conns: dict[str, dict[str, Any]] = {}
        for item in finishes:
            at, model, data = item[0], item[1], item[2]
            conn_id = item[3] if len(item) > 3 else ""
            if at < since:
                continue
            row = models.setdefault(model or "—", {"model": model or "—", "turns": 0, "cost": 0.0, "estimate": 0.0, "input": 0, "output": 0,
                                                     "cache_read": 0, "cache_write": 0, "matched": 0, "priced": price_of(model) is not None})
            usage = data.get("usage") or {}
            cost = float(data.get("cost_usd") or 0)
            guess = estimate(usage, model)
            row["turns"] += 1
            row["cost"] += cost
            row["estimate"] += guess or 0
            row["input"] += int(usage.get("input_tokens") or 0)
            row["output"] += int(usage.get("output_tokens") or 0)
            row["cache_read"] += int(usage.get("cache_read_input_tokens") or 0)
            row["cache_write"] += int(usage.get("cache_creation_input_tokens") or 0)
            if guess is not None and abs(cost - guess) <= max(0.001, 0.01 * guess):
                row["matched"] += 1
            used = conns.setdefault(conn_id or "—", {"turns": 0, "cost": 0.0, "estimate": 0.0})
            used["turns"] += 1
            used["cost"] += cost
            used["estimate"] += guess or 0
        rows = sorted(models.values(), key=lambda item: -item["cost"])
        for row in rows:
            row["cost"], row["estimate"] = round(row["cost"], 4), round(row["estimate"], 4)
        per_conn = []
        for conn_id in sorted(set(conns) | {cid for cid, conn in connections.items() if conn.get("package_price")}):
            conn = connections.get(conn_id) or {}
            used = conns.get(conn_id, {"turns": 0, "cost": 0.0, "estimate": 0.0})
            subscription = conn.get("auth", "subscription") == "subscription" and conn.get("engine", "claude") == "claude"
            package = round(package_share(conn, span), 4)
            per_conn.append({"connection": conn_id, "title": conn.get("title") or conn_id, "auth": conn.get("auth"),
                             "subscription": subscription, "package_price": conn.get("package_price"),
                             "package_period": conn.get("package_period") or "month", "package": package,
                             "turns": used["turns"], "cost": round(used["cost"], 4), "estimate": round(used["estimate"], 4),
                             # tokens of a subscription are paid by its package; the rest - by what was reported
                             "actual": round(package + (0.0 if subscription else used["cost"]), 4),
                             "no_package": subscription and not conn.get("package_price") and used["turns"] > 0})
        out.append({"period": key, "since": since.isoformat(), "models": rows, "connections": per_conn,
                    "turns": sum(row["turns"] for row in rows), "cost": round(sum(row["cost"] for row in rows), 4),
                    "estimate": round(sum(row["estimate"] for row in rows), 4),
                    "package": round(sum(item["package"] for item in per_conn), 4),
                    "actual": round(sum(item["actual"] for item in per_conn), 4)})
    return out
