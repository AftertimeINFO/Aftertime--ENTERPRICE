"""Agents 1.76.0: the coefficients of the cost and the summary of the window «Статистика ранера» (no database)."""

from datetime import UTC, datetime, timedelta

from app.plugins.builtin.agents import limits as lim


def test_turn_of_03_12_is_priced_by_the_table_with_the_1_hour_cache():
    # a real finish of 03.12 (claude-opus-5-5): Claude Code reported 0.130955
    usage = {"input_tokens": 4, "output_tokens": 479, "cache_read_input_tokens": 553597, "cache_creation_input_tokens": 1330}
    assert abs(lim.estimate(usage, "claude-opus-5-5") - 0.130955) < 1e-6
    assert lim.price_of("claude-opus-5-5[1m]") == lim.PRICES["claude-opus-5-5"]  # an alias with a suffix
    assert lim.price_of("claude-opus-5") == lim.PRICES["claude-opus-5"]          # not taken for opus-5-5
    assert lim.estimate(usage, "gpt-x") is None
    row = next(item for item in lim.price_rows() if item["model"] == "claude-opus-5-5")
    assert (row["cache_write_5m"], row["cache_write_1h"]) == (5.0, 8.0)


def test_usage_summary_by_period_and_model():
    now = datetime(2026, 12, 3, 15, tzinfo=UTC)
    usage = {"input_tokens": 4, "output_tokens": 479, "cache_read_input_tokens": 553597, "cache_creation_input_tokens": 1330}
    finishes = [
        (now - timedelta(hours=1), "claude-opus-5-5", {"cost_usd": 0.130955, "usage": usage}),           # matches the table
        (now - timedelta(hours=2), "claude-opus-5-5", {"cost_usd": 47.9, "usage": usage}),               # a restored total
        (now - timedelta(days=3), "claude-sonnet-5-5", {"cost_usd": 0.5, "usage": {"output_tokens": 50000}}),
        (now - timedelta(days=40), "claude-opus-5-5", {"cost_usd": 9, "usage": usage}),                  # out of every period
    ]
    rows = {item["period"]: item for item in lim.usage_summary(finishes, now, {"5h": timedelta(hours=5), "7d": timedelta(days=7)})}
    five = rows["5h"]
    assert five["turns"] == 2 and five["models"][0]["model"] == "claude-opus-5-5" and five["models"][0]["matched"] == 1
    assert five["models"][0]["cache_read"] == 2 * 553597
    week = rows["7d"]
    assert week["turns"] == 3 and {item["model"] for item in week["models"]} == {"claude-opus-5-5", "claude-sonnet-5-5"}
    sonnet = next(item for item in week["models"] if item["model"] == "claude-sonnet-5-5")
    assert sonnet["matched"] == 1 and sonnet["estimate"] == 0.5


def test_package_share_and_real_cost_by_connection():
    # 1.77.0: a subscription with a package of $120 a month - its tokens are paid by the package; an API key - by tokens
    now = datetime(2026, 12, 3, 15, tzinfo=UTC)
    conns = {"claude-code": {"id": "claude-code", "title": "Підписка", "engine": "claude", "auth": "subscription", "package_price": 120, "package_period": "month"},
             "claude-sphere": {"id": "claude-sphere", "title": "Резерв", "engine": "claude", "auth": "subscription", "package_price": None},
             "anthropic-api": {"id": "anthropic-api", "title": "Ключ", "engine": "claude", "auth": "api_key"}}
    finishes = [(now - timedelta(hours=1), "claude-opus-5-5", {"cost_usd": 5.0, "usage": {}}, "claude-code"),
                (now - timedelta(hours=2), "claude-opus-5-5", {"cost_usd": 2.0, "usage": {}}, "anthropic-api"),
                (now - timedelta(hours=3), "claude-opus-5-5", {"cost_usd": 1.0, "usage": {}}, "claude-sphere")]
    day = lim.usage_summary(finishes, now, {"24h": timedelta(hours=24)}, conns)[0]
    rows = {item["connection"]: item for item in day["connections"]}
    assert abs(rows["claude-code"]["package"] - 120 / (365.25 / 12)) < 1e-3          # one day of a month
    assert rows["claude-code"]["actual"] == rows["claude-code"]["package"]            # not + its $5 of API prices
    assert rows["anthropic-api"]["actual"] == 2.0 and rows["anthropic-api"]["package"] == 0
    assert rows["claude-sphere"]["no_package"] is True and rows["claude-sphere"]["actual"] == 0
    assert abs(day["actual"] - (rows["claude-code"]["package"] + 2.0)) < 1e-3 and day["cost"] == 8.0
    assert lim.package_share({"package_price": 120, "package_period": "year"}, timedelta(days=365.25)) == 120


def test_currency_of_the_settings():
    assert lim.currency({}) == {"code": "USD", "rate": 1.0, "symbol": "$", "base": "USD"}
    assert lim.currency({"cost_currency": "uah", "cost_rate": 41.5})["symbol"] == "₴"
    assert lim.currency({"cost_currency": "UAH", "cost_rate": 41.5})["rate"] == 41.5
    assert lim.currency({"cost_currency": "USD", "cost_rate": 41.5})["rate"] == 1.0   # dollars stay dollars
    assert lim.currency({"cost_currency": "EUR", "cost_rate": "x"})["rate"] == 1.0
