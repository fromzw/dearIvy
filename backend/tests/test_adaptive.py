from datetime import datetime, timedelta, timezone

import pytest

from app.engines.adaptive import topic_state
from app.engines.config import FSRSParams, MasteryParams
from app.engines.memory import MemoryEngine, RatedReview
from app.engines.ratings import SelfRating as R
from app.engines.support import SupportLevel as L
from tests.test_recall_model import _random_model

T0 = datetime(2027, 2, 1, 9, 0, tzinfo=timezone.utc)
ENG = MemoryEngine(_random_model(seed=4), FSRSParams(enable_fuzzing=False))
CARDS = [[RatedReview(T0, R.GOOD), RatedReview(T0 + timedelta(days=3), R.GOOD)]]
NOW = T0 + timedelta(days=4)


def test_bkt_source_uses_bkt_mastery():
    s = topic_state(0.97, CARDS, [R.GOOD], NOW, ENG, MasteryParams(source="bkt"))
    assert (s.mastery, s.level, s.source) == (0.97, L.MASTERED, "bkt")


def test_recall_source_uses_recall_a_week_ahead():
    s = topic_state(0.97, CARDS, [R.GOOD], NOW, ENG, MasteryParams(source="recall", horizon_days=7))
    assert s.source == "gru"
    assert s.mastery == pytest.approx(ENG.topic_mastery(CARDS, NOW, 7))
    assert s.mastery < ENG.topic_mastery(CARDS, NOW, 0)


def test_recall_source_falls_back_to_bkt_before_any_review():
    s = topic_state(0.30, [[]], [], NOW, ENG, MasteryParams(source="recall"))
    assert s.source == "bkt" and s.level is L.STRUGGLING


def test_unknown_source_is_rejected():
    with pytest.raises(ValueError):
        topic_state(0.5, CARDS, [], NOW, ENG, MasteryParams(source="other"))


def test_default_source_is_the_recall_model():
    from app.engines.config import MASTERY
    assert MASTERY.source == "recall"
