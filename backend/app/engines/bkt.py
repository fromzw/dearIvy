"""Bayesian Knowledge Tracing (Section 4.8.4; Corbett & Anderson, 1994)."""
from .config import BKT, BKTParams
from .ratings import SelfRating


def _clamp(p: float, params: BKTParams) -> float:
    return min(params.ceil, max(params.floor, p))


def posterior(p_l: float, correct: bool, params: BKTParams = BKT) -> float:
    """P(L | observation) before the learning transition."""
    s, g = params.p_s, params.p_g
    if correct:
        num = p_l * (1 - s)
        den = num + (1 - p_l) * g
    else:
        num = p_l * s
        den = num + (1 - p_l) * (1 - g)
    return num / den


def update_mastery(p_l: float, rating: SelfRating, params: BKTParams = BKT) -> float:
    """New mastery after one self-rating: posterior, then learning transition, then clamp."""
    post = posterior(p_l, rating.is_correct, params)
    return _clamp(post + (1 - post) * params.p_t, params)


def initial_mastery(params: BKTParams = BKT) -> float:
    """Mastery of a new topic, and the value a topic reset returns to (FR18 reset)."""
    return params.p_l0
