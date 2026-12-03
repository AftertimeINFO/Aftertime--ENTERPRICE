"""Limits and cost of agent turns (Aftertime 1.22.0)."""

from datetime import UTC, datetime, timedelta

from app.plugins.builtin.agents import limits

NOW = datetime(2026, 11, 29, 20, 0, tzinfo=UTC)


def test_cost_of_a_turn_is_the_difference_of_the_totals():
    # session #26089: Claude Code reported 2.13, 0, 0.71, 2.05, 8.94, 11.82, 17.23 - the transcript says $19.39 in all
    finishes = [{"cost_usd": value} for value in (2.1281, 0, 0.7085, 2.0516, 8.9383, 11.8181, 17.2306)]
    costs = limits.recount(finishes)
    assert costs[4] == round(8.9383 - 2.0516, 6) and costs[6] == round(17.2306 - 11.8181, 6)
    assert costs[2] == 0.7085  # a smaller total - a new conversation chain
    assert abs(sum(costs) - 19.36) < 0.01
    assert limits.recount([{"cost_usd": 5, "cost_total": 9}, {"cost_usd": 3, "cost_total": 12}]) == [9, 3]
    assert limits.cost_delta(4, 3, same_chain=False) == 4


def test_a_rejected_window_blocks_until_its_reset():
    reset = int((NOW + timedelta(hours=2)).timestamp())
    data = limits.merge_limit(None, {"status": "allowed_warning", "type": "seven_day", "utilization": 0.81}, "s1", NOW)
    data = limits.merge_limit(data, {"status": "rejected", "type": "five_hour", "resets_at": reset, "utilization": 1.0}, "s1", NOW)
    assert limits.blocked_until(data, NOW) == NOW + timedelta(hours=2)
    assert limits.blocked_until(data, NOW + timedelta(hours=3)) is None
    view = {row["window"]: row for row in limits.limits_view(data, NOW)}
    assert view["five_hour"]["title"] == "5 год" and view["five_hour"]["status"] == "rejected"
    assert view["seven_day"]["utilization"] == 0.81
    assert limits.limits_view(data, NOW + timedelta(hours=3))[0]["status"] == "allowed"


def test_a_turn_that_hit_the_limit_resumes_after_the_reset():
    epoch = int((NOW + timedelta(hours=1)).timestamp())
    assert limits.limit_hit({"status": "error", "error": f"Claude AI usage limit reached|{epoch}"}, None, NOW) == NOW + timedelta(hours=1)
    assert limits.limit_hit({"status": "error", "api_error_status": 429}, None, NOW) == NOW + limits.DEFAULT_WAIT
    assert limits.limit_hit({"status": "error", "error": "Ранер перезапущено"}, None, NOW) is None
    assert limits.limit_hit({"status": "done", "error": "rate limit"}, None, NOW) is None


def test_the_words_of_claude_code_about_the_limit():
    # session #26089, 29.11 21:59 Kyiv: the 5-hour limit, the reset in the words of the message
    now = datetime(2026, 11, 29, 19, 59, tzinfo=UTC)  # 21:59 in Kyiv
    body = {"status": "error", "error": "success: stop_sequence", "result": "You've hit your 5-hour limit · resets 10:40pm (Europe/Kyiv)"}
    assert limits.limit_hit(body, None, now) == datetime(2026, 11, 29, 20, 40, tzinfo=UTC)
    assert limits.resets_from_text("resets 9am (Europe/Kyiv)", now) == datetime(2026, 11, 30, 7, 0, tzinfo=UTC)
    assert limits.resets_from_text("no reset here", now) is None


def test_release_lets_the_queue_go():
    """1.28.0: «Спробувати зараз» - rejected windows and the noted hit stop holding the queue."""
    from datetime import UTC, datetime, timedelta
    from app.plugins.builtin.agents import limits as lim2
    now = datetime(2026, 11, 30, 0, 40, tzinfo=UTC)
    data = {"windows": {"five_hour": {"status": "rejected", "resets_at": (now + timedelta(hours=3)).isoformat()}},
            "hit_until": (now + timedelta(hours=3)).isoformat()}
    assert lim2.blocked_until(data, now) is not None
    free = lim2.released(data, now)
    assert lim2.blocked_until(free, now) is None and free["windows"]["five_hour"]["status"] == "allowed_warning"
    assert data["windows"]["five_hour"]["status"] == "rejected"  # the stored value is not changed in place


def test_waiting_line_shows_five_hour_and_weekly_use():
    """1.28.0: rejected = 100 %, the last known utilization stays for the same window, unknown windows are listed."""
    from datetime import UTC, datetime, timedelta
    now = datetime(2026, 11, 30, 0, 40, tzinfo=UTC)
    reset = int((now + timedelta(hours=3)).timestamp())
    data = limits.merge_limit(None, {"type": "five_hour", "status": "allowed_warning", "resets_at": reset, "utilization": 0.94}, "s", now)
    data = limits.merge_limit(data, {"type": "five_hour", "status": "rejected", "resets_at": reset, "utilization": None}, "s", now)
    view = limits.limits_view(data, now)
    assert [row["window"] for row in view] == ["five_hour", "seven_day"]
    assert view[0]["utilization"] == 1.0 and view[1].get("unknown") and view[1]["utilization"] is None
    after = limits.limits_view(data, now + timedelta(hours=4))
    assert after[0]["utilization"] is None and after[0]["status"] == "allowed"


def test_resumed_conversation_counts_from_the_earlier_total():
    # 1.78.0: session b1a0278d on 03.12 - a turn failed at 49.92, the conversation resumed from 43.37 and reported 47.91:
    # the turn cost 4.54 (its tokens - $4.55 by the price table), not 47.91
    costs = limits.recount([{"cost_total": 43.37}, {"cost_total": 49.92}, {"cost_total": 47.91}])
    assert costs == [43.37, round(49.92 - 43.37, 6), round(47.91 - 43.37, 6)]
    assert limits.cost_delta(47.91, 49.92, True, [43.37, 49.92]) == 47.91 - 43.37
    assert limits.cost_delta(0.5, 49.92, True, [43.37, 49.92]) == 0.5        # no earlier total under it - from zero
    assert limits.cost_delta(47.91, 49.92, False, [43.37, 49.92]) == 47.91   # another chain - from zero
