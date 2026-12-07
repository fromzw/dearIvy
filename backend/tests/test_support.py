from app.engines.ratings import SelfRating as R
from app.engines.support import SupportLevel as L, TierState, classify, next_tier


def test_thresholds():
    assert classify(0.39, []) is L.STRUGGLING
    assert classify(0.40, []) is L.PROGRESSING
    assert classify(0.949, []) is L.PROGRESSING
    assert classify(0.95, []) is L.MASTERED


def test_two_agains_in_last_three_is_struggling_even_with_high_mastery():
    assert classify(0.97, [R.GOOD, R.AGAIN, R.GOOD, R.AGAIN]) is L.STRUGGLING
    assert classify(0.97, [R.AGAIN, R.AGAIN, R.GOOD, R.GOOD, R.GOOD]) is L.MASTERED


def test_tier_waits_for_cooldown_then_moves():
    s = TierState(tier=2)
    s = next_tier(s, L.MASTERED); assert s.tier == 2
    s = next_tier(s, L.MASTERED); assert s.tier == 2
    s = next_tier(s, L.MASTERED); assert s.tier == 3 and s.ratings_since_change == 0


def test_tier_bounds():
    s = TierState(tier=1, ratings_since_change=5)
    assert next_tier(s, L.STRUGGLING).tier == 1
    s = TierState(tier=5, ratings_since_change=5)
    assert next_tier(s, L.MASTERED).tier == 5


def test_progressing_never_changes_tier():
    s = TierState(tier=3, ratings_since_change=10)
    assert next_tier(s, L.PROGRESSING).tier == 3
