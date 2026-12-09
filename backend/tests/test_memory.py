from datetime import datetime, timedelta, timezone

import pytest

from app.engines.config import FSRSParams
from app.engines.memory import MemoryEngine, RatedReview, to_model_reviews
from app.engines.ratings import SelfRating as R
from tests.test_recall_model import _random_model

T0 = datetime(2027, 2, 1, 9, 0, tzinfo=timezone.utc)
NOFUZZ = FSRSParams(enable_fuzzing=False)


def hist(*items):
    return [RatedReview(T0 + timedelta(days=d, hours=h), r) for d, h, r in items]


def test_gaps_are_calendar_days():
    h = hist((0, 0, R.AGAIN), (0, 3, R.GOOD), (2, 14, R.GOOD))
    assert to_model_reviews(h) == [(0.0, 1), (0.0, 3), (2.0, 3)]


@pytest.mark.parametrize("model", [None, _random_model(seed=3)])
def test_next_due_is_at_least_a_day_after_last_review(model):
    eng = MemoryEngine(model, NOFUZZ)
    h = hist((0, 0, R.GOOD), (3, 0, R.GOOD))
    assert eng.next_due(h) >= h[-1].at + timedelta(days=1)


@pytest.mark.parametrize("model", [None, _random_model(seed=4)])
def test_recall_falls_over_time_and_mastery_averages(model):
    eng = MemoryEngine(model, NOFUZZ)
    h = hist((0, 0, R.GOOD), (2, 0, R.GOOD))
    soon, later = eng.recall_now(h, T0 + timedelta(days=3)), eng.recall_now(h, T0 + timedelta(days=60))
    assert 0 <= later < soon <= 1
    now = T0 + timedelta(days=10)
    other = hist((0, 0, R.AGAIN))
    m = eng.topic_mastery([h, other, []], now)
    assert m == pytest.approx((eng.recall_now(h, now) + eng.recall_now(other, now)) / 2)
    assert eng.topic_mastery([[]], now) is None


def test_source_names_the_engine():
    assert MemoryEngine(None).source == "fsrs6"
    assert MemoryEngine(_random_model()).source == "gru"


def test_load_engine_falls_back_to_fsrs_without_a_model_file(tmp_path):
    from app.engines.memory import load_engine
    assert load_engine(tmp_path / "missing.json").source == "fsrs6"
    assert load_engine(None).source == "fsrs6"
