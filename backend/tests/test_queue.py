from datetime import datetime, timedelta, timezone

from app.engines.queue import DueCard, build_queue, priority

NOW = datetime(2027, 3, 1, tzinfo=timezone.utc)


def card(i, r, struggling=False, days_ago=1):
    return DueCard(i, NOW - timedelta(days=days_ago), r, struggling)


def test_not_yet_due_is_excluded():
    future = DueCard(1, NOW + timedelta(hours=1), 0.5, False)
    assert build_queue([future], NOW) == []


def test_lowest_retrievability_first_and_struggling_bonus():
    a, b, c = card(1, 0.85), card(2, 0.70), card(3, 0.85, struggling=True)
    q = build_queue([a, b, c], NOW)
    assert [x.card_id for x in q] == [3, 2, 1]  # 0.15+0.2 > 0.30 > 0.15
    assert abs(priority(c) - priority(a) - 0.2) < 1e-9


def test_daily_target_caps_queue():
    cards = [card(i, 0.9 - i * 0.01) for i in range(10)]
    assert len(build_queue(cards, NOW, daily_target=4)) == 4
