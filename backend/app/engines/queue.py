"""Daily review queue prioritisation (Section 4.8.6)."""
from dataclasses import dataclass
from datetime import datetime
from typing import Iterable

from .config import QUEUE, QueueParams


@dataclass(frozen=True)
class DueCard:
    card_id: int
    due: datetime
    retrievability: float   # R now, from scheduler.retrievability
    topic_struggling: bool


def priority(card: DueCard, params: QueueParams = QUEUE) -> float:
    return (1 - card.retrievability) + (params.struggling_bonus if card.topic_struggling else 0.0)


def build_queue(cards: Iterable[DueCard], now: datetime, daily_target: int | None = None,
                params: QueueParams = QUEUE) -> list[DueCard]:
    """Due cards, most at risk first, capped at the daily target (FR12, FR13)."""
    limit = params.daily_target if daily_target is None else daily_target
    due = [c for c in cards if c.due <= now]
    due.sort(key=lambda c: (-priority(c, params), c.due, c.card_id))
    return due[:limit]
