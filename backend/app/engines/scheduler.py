"""FSRS review scheduling (Section 4.8.3), wrapping the official `fsrs` package.

Learning steps are disabled so every rating gives a whole-day interval, as in the report:
the study card pop-up is the first "learning" exposure, and the next one is a real review.
"""
from dataclasses import dataclass
from datetime import datetime, timezone

from fsrs import Card, Rating, Scheduler

from .config import FSRS, FSRSParams
from .ratings import SelfRating


def make_scheduler(params: FSRSParams = FSRS) -> Scheduler:
    return Scheduler(
        desired_retention=params.desired_retention,
        learning_steps=(),
        relearning_steps=(),
        maximum_interval=params.maximum_interval_days,
        enable_fuzzing=params.enable_fuzzing,
    )


@dataclass(frozen=True)
class ReviewResult:
    card: Card
    interval_days: float


def _now() -> datetime:
    return datetime.now(timezone.utc)


def review(scheduler: Scheduler, card: Card, rating: SelfRating, at: datetime | None = None) -> ReviewResult:
    at = at or _now()
    new_card, _log = scheduler.review_card(card, Rating(int(rating)), review_datetime=at)
    return ReviewResult(new_card, (new_card.due - at).total_seconds() / 86400)


def preview_intervals(scheduler: Scheduler, card: Card, at: datetime | None = None) -> dict[SelfRating, float]:
    """Interval in days for each button, shown under Again / Hard / Good / Easy (Figure 4.2b)."""
    at = at or _now()
    return {r: review(scheduler, Card.from_dict(card.to_dict()), r, at).interval_days for r in SelfRating}


def retrievability(scheduler: Scheduler, card: Card, at: datetime | None = None) -> float:
    return scheduler.get_card_retrievability(card, current_datetime=at or _now())
