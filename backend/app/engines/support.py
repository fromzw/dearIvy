"""Adaptive support levels and difficulty tiers (Section 4.8.5, Table 4.15)."""
from dataclasses import dataclass
from enum import Enum
from typing import Sequence

from .config import SUPPORT, SupportParams
from .ratings import SelfRating


class SupportLevel(str, Enum):
    STRUGGLING = "struggling"
    PROGRESSING = "progressing"
    MASTERED = "mastered"


def classify(mastery: float, recent: Sequence[SelfRating], params: SupportParams = SUPPORT) -> SupportLevel:
    """recent: the topic's ratings, oldest first. Only the last `again_window` are used."""
    window = list(recent)[-params.again_window:]
    agains = sum(1 for r in window if r is SelfRating.AGAIN)
    if mastery < params.struggling_below or agains >= params.again_trigger:
        return SupportLevel.STRUGGLING
    if mastery >= params.mastered_at:
        return SupportLevel.MASTERED
    return SupportLevel.PROGRESSING


@dataclass(frozen=True)
class TierState:
    tier: int = 1                     # a new topic starts at tier 1 (basic recall)
    ratings_since_change: int = 0


def next_tier(state: TierState, level: SupportLevel, params: SupportParams = SUPPORT) -> TierState:
    """Call once per rating. Struggling -1, Mastered +1, at most once every `tier_cooldown` ratings."""
    count = state.ratings_since_change + 1
    delta = {SupportLevel.STRUGGLING: -1, SupportLevel.MASTERED: 1}.get(level, 0)
    if delta == 0 or count < params.tier_cooldown:
        return TierState(state.tier, count)
    new_tier = min(params.max_tier, max(params.min_tier, state.tier + delta))
    if new_tier == state.tier:
        return TierState(state.tier, count)
    return TierState(new_tier, 0)
