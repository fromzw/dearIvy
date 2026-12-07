import math

import numpy as np
import pytest

from app.engines.recall_model import FORMAT, RecallModel


def _random_model(hidden=8, seed=0):
    rng = np.random.default_rng(seed)
    w = lambda *s: (rng.normal(0, 0.5, s)).tolist()
    return RecallModel({
        "format": FORMAT, "hidden": hidden,
        "gru": {"w_ih": w(3 * hidden, 5), "w_hh": w(3 * hidden, hidden), "b_ih": w(3 * hidden), "b_hh": w(3 * hidden)},
        "head": {"w1": w(hidden, hidden), "b1": w(hidden), "w2": w(2, hidden), "b2": w(2)},
    })


def test_recall_is_a_probability_that_falls_with_time():
    m = _random_model()
    hist = [(0, 3), (2, 3), (6, 4)]
    p = [m.recall(hist, t) for t in (0, 1, 7, 30, 365)]
    assert all(0 < x < 1 for x in p)
    assert all(a > b for a, b in zip(p, p[1:]))


@pytest.mark.parametrize("retention", [0.8, 0.9, 0.95])
def test_interval_hits_target_retention(retention):
    m = _random_model(seed=3)
    hist = [(0, 3), (3, 3)]
    days = m.next_interval(hist, retention)
    if 0 < days < 36500:
        assert m.recall(hist, days) == pytest.approx(retention, abs=1e-6)


def test_higher_target_retention_gives_shorter_interval():
    m = _random_model(seed=5)
    hist = [(0, 3), (2, 3)]
    assert m.next_interval(hist, 0.95) <= m.next_interval(hist, 0.9) <= m.next_interval(hist, 0.8)


def test_topic_mastery_is_mean_recall_and_skips_unreviewed_cards():
    m = _random_model()
    a, b = [(0, 3)], [(0, 1), (0, 3)]
    expected = (m.recall(a, 2) + m.recall(b, 5)) / 2
    assert m.topic_mastery([(a, 2), (b, 5), ([], 0)]) == pytest.approx(expected)
    assert m.topic_mastery([]) is None


def test_rejects_bad_input():
    m = _random_model()
    with pytest.raises(ValueError):
        m.curve([])
    with pytest.raises(ValueError):
        m.curve([(0, 5)])
    with pytest.raises(ValueError):
        RecallModel({"format": "other"})
