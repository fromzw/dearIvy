import pytest

from app.engines.grading import grade, normalise, to_rating
from app.engines.ratings import SelfRating as R

ANSWER = "the mitochondria produce ATP"  # 4 words -> fast if <= 6 s


@pytest.mark.parametrize("score,seconds,want", [
    (0.0, 3, R.AGAIN), (0.44, 3, R.AGAIN),
    (0.45, 3, R.HARD), (0.74, 30, R.HARD),
    (0.75, 30, R.GOOD), (0.9, 6.1, R.GOOD),
    (0.9, 6.0, R.EASY), (1.0, 2, R.EASY),
])
def test_score_and_time_to_rating(score, seconds, want):
    assert to_rating(score, seconds, ANSWER) is want


def test_short_answers_have_a_time_floor():
    assert to_rating(1.0, 3.9, "ATP") is R.EASY
    assert to_rating(1.0, 4.1, "ATP") is R.GOOD


def test_grade_keeps_the_system_rating():
    assert grade(0.2, 10, ANSWER).rating is R.AGAIN
    assert grade(0.9, 20, ANSWER).rating is R.GOOD


def test_rejects_bad_scores_and_normalises_text():
    with pytest.raises(ValueError):
        to_rating(1.2, 1, ANSWER)
    assert normalise("  The ATP-synthase, 2x!") == "the atp synthase 2x"
