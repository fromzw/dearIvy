import pytest
from app.engines.bkt import initial_mastery, posterior, update_mastery
from app.engines.config import BKTParams
from app.engines.ratings import SelfRating as R


def test_worked_example_good_from_report():
    # Section 4.8.4: P(L0)=0.30, Good -> posterior 0.66, mastery 0.71
    assert posterior(0.30, True) == pytest.approx(0.27 / 0.41, abs=1e-9)
    assert update_mastery(0.30, R.GOOD) == pytest.approx(0.71, abs=0.005)


def test_worked_example_again_from_report():
    # Section 4.8.4: Again -> posterior 0.05, mastery 0.19
    assert posterior(0.30, False) == pytest.approx(0.03 / 0.59, abs=1e-9)
    assert update_mastery(0.30, R.AGAIN) == pytest.approx(0.19, abs=0.005)


def test_hard_good_easy_are_all_correct_observations():
    assert update_mastery(0.5, R.HARD) == update_mastery(0.5, R.GOOD) == update_mastery(0.5, R.EASY)


@pytest.mark.parametrize("p", [0.0, 0.001, 0.5, 0.999, 1.0])
@pytest.mark.parametrize("r", list(R))
def test_mastery_stays_within_clamp(p, r):
    p = min(0.999, max(0.001, p))
    m = update_mastery(p, r)
    assert 0.001 <= m <= 0.999


def test_one_rating_can_always_move_mastery():
    assert update_mastery(0.999, R.AGAIN) < 0.999
    assert update_mastery(0.001, R.GOOD) > 0.001


def test_streak_of_good_reaches_mastered():
    m = initial_mastery()
    for _ in range(6):
        m = update_mastery(m, R.GOOD)
    assert m >= 0.95


def test_params_are_configurable():
    assert initial_mastery(BKTParams(p_l0=0.5)) == 0.5
