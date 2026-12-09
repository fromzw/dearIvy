"""Per-card memory: next review date and recall probability now.

Uses DearIvy's GRU recall model (recall_model.py) when a trained model is
loaded and falls back to FSRS-6 (scheduler.py) otherwise, so the module
works before the model file exists and the two can be compared in testing.
Gaps are counted in calendar days between reviews, as in training.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Sequence

from fsrs import Card, Scheduler

from .config import FSRS, FSRSParams
from .ratings import SelfRating
from .recall_model import RecallModel, Review
from .scheduler import make_scheduler, retrievability as fsrs_retrievability, review as fsrs_review


DEFAULT_MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "gru_recall.json"


@dataclass(frozen=True)
class RatedReview:
    at: datetime
    rating: SelfRating


def to_model_reviews(history: Sequence[RatedReview]) -> list[Review]:
    out: list[Review] = []
    prev = None
    for r in history:
        gap = 0 if prev is None else max((r.at.date() - prev.date()).days, 0)
        out.append((float(gap), int(r.rating)))
        prev = r.at
    return out


class MemoryEngine:
    def __init__(self, model: RecallModel | None = None, params: FSRSParams = FSRS):
        self.model = model
        self.params = params
        self.scheduler: Scheduler = make_scheduler(params)

    @property
    def source(self) -> str:
        return "gru" if self.model else "fsrs6"

    def _fsrs_card(self, history: Sequence[RatedReview]) -> Card:
        card = Card()
        for r in history:
            card = fsrs_review(self.scheduler, card, r.rating, r.at).card
        return card

    def next_due(self, history: Sequence[RatedReview]) -> datetime:
        """When the card should next be reviewed (whole days, at least one day after the last review)."""
        if not history:
            raise ValueError("a card needs at least one review")
        last = history[-1].at
        if self.model:
            days = self.model.next_interval(to_model_reviews(history), self.params.desired_retention)
            days = min(max(round(days), 1), self.params.maximum_interval_days)
            return last + timedelta(days=days)
        return self._fsrs_card(history).due

    def recall_now(self, history: Sequence[RatedReview], now: datetime) -> float:
        """Probability of recalling the card now (R in the review queue, Section 4.8.6)."""
        if not history:
            return 0.0
        if self.model:
            gap = max((now.date() - history[-1].at.date()).days, 0)
            return self.model.recall(to_model_reviews(history), gap)
        return fsrs_retrievability(self.scheduler, self._fsrs_card(history), now)

    def topic_mastery(self, cards: Sequence[Sequence[RatedReview]], now: datetime,
                      horizon_days: int = 0) -> float | None:
        """Mean predicted recall over a topic's reviewed cards, `horizon_days` after `now`;
        None when no card has been reviewed."""
        at = now + timedelta(days=horizon_days)
        values = [self.recall_now(h, at) for h in cards if h]
        return sum(values) / len(values) if values else None


def load_engine(model_path: str | Path | None = DEFAULT_MODEL_PATH, params: FSRSParams = FSRS) -> MemoryEngine:
    """The engine the services use: the trained GRU if its file exists, otherwise FSRS-6."""
    if model_path is not None and Path(model_path).exists():
        return MemoryEngine(RecallModel.load(model_path), params)
    return MemoryEngine(None, params)
