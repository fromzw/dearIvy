"""Topic state after a rating: mastery and support level (Sections 4.8.4-4.8.5).

Mastery comes from BKT or from the recall model, as set in config.MASTERY,
so both can run side by side in testing and the reports can compare them.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Sequence

from .config import MASTERY, SUPPORT, MasteryParams, SupportParams
from .memory import MemoryEngine, RatedReview
from .ratings import SelfRating
from .support import SupportLevel, classify


@dataclass(frozen=True)
class TopicState:
    mastery: float
    level: SupportLevel
    source: str  # "bkt", "gru" or "fsrs6"


def topic_state(
    bkt_mastery: float,
    cards: Sequence[Sequence[RatedReview]],
    recent: Sequence[SelfRating],
    now: datetime,
    engine: MemoryEngine,
    params: MasteryParams = MASTERY,
    support: SupportParams = SUPPORT,
) -> TopicState:
    """bkt_mastery: the topic's BKT P(L) after this rating. cards: review history of each card
    in the topic. recent: the topic's ratings, oldest first."""
    if params.source == "recall":
        m = engine.topic_mastery(cards, now, params.horizon_days)
        if m is not None:
            return TopicState(m, classify(m, recent, support), engine.source)
    elif params.source != "bkt":
        raise ValueError(f"unknown mastery source {params.source!r}")
    return TopicState(bkt_mastery, classify(bkt_mastery, recent, support), "bkt")
