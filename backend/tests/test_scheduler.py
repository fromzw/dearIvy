from datetime import datetime, timedelta, timezone

from fsrs import Card

from app.engines.config import FSRSParams
from app.engines.ratings import SelfRating as R
from app.engines.scheduler import make_scheduler, preview_intervals, retrievability, review

T0 = datetime(2027, 2, 1, 9, 0, tzinfo=timezone.utc)
S = make_scheduler(FSRSParams(enable_fuzzing=False))


def test_new_card_intervals_are_whole_days_and_ordered():
    iv = preview_intervals(S, Card(), T0)
    assert iv[R.AGAIN] <= iv[R.HARD] <= iv[R.GOOD] <= iv[R.EASY]
    assert all(v >= 1 for v in iv.values())  # no minute-level learning steps
    assert iv[R.EASY] > iv[R.AGAIN]


def test_preview_does_not_mutate_card():
    c = Card()
    before = c.to_dict()
    preview_intervals(S, c, T0)
    assert c.to_dict() == before


def test_good_reviews_grow_interval():
    c = Card(); at = T0; last = 0.0
    for _ in range(4):
        res = review(S, c, R.GOOD, at)
        assert res.interval_days > last
        last, c, at = res.interval_days, res.card, res.card.due


def test_again_shortens_interval_after_lapse():
    c = review(S, Card(), R.GOOD, T0).card
    c = review(S, c, R.GOOD, c.due).card
    good = preview_intervals(S, c, c.due)
    assert good[R.AGAIN] < good[R.GOOD]


def test_retrievability_near_target_at_due_date():
    c = review(S, Card(), R.GOOD, T0).card
    c = review(S, c, R.GOOD, c.due).card
    assert abs(retrievability(S, c, c.due) - 0.9) < 0.03
    assert retrievability(S, c, c.due + timedelta(days=30)) < retrievability(S, c, c.due)


def test_difficulty_and_stability_in_valid_ranges():
    # Table 4.7: difficulty 1..10, stability >= 0.1 days
    c = Card(); at = T0
    for r in [R.AGAIN, R.AGAIN, R.HARD, R.EASY, R.EASY, R.AGAIN]:
        c = review(S, c, r, at).card; at = c.due
        assert 1 <= c.difficulty <= 10
        assert c.stability >= 0.1
