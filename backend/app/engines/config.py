"""Tunable parameters (NFR9). Change these in Sprint 6 without touching the engines."""
from dataclasses import dataclass


@dataclass(frozen=True)
class BKTParams:
    """Table 4.14: initial BKT parameters."""
    p_l0: float = 0.30  # prior knowledge
    p_t: float = 0.15   # learn rate
    p_g: float = 0.20   # guess
    p_s: float = 0.10   # slip
    floor: float = 0.001  # NFR6: clamp so one rating can always move mastery
    ceil: float = 0.999


@dataclass(frozen=True)
class SupportParams:
    """Tables 3.8 and 4.15."""
    struggling_below: float = 0.40
    mastered_at: float = 0.95
    again_window: int = 3        # look at the last 3 ratings of the topic
    again_trigger: int = 2       # ... Again on at least 2 of them => Struggling
    min_tier: int = 1
    max_tier: int = 5
    tier_cooldown: int = 3       # tier changes at most once every 3 ratings


@dataclass(frozen=True)
class FSRSParams:
    """Section 4.8.3. Weights default to the fsrs library's FSRS-6 defaults."""
    desired_retention: float = 0.9
    maximum_interval_days: int = 36500
    enable_fuzzing: bool = True


@dataclass(frozen=True)
class QueueParams:
    """Section 4.8.6."""
    struggling_bonus: float = 0.2
    daily_target: int = 50


@dataclass(frozen=True)
class MasteryParams:
    """Where topic mastery for the support levels comes from.
    "bkt": Bayesian Knowledge Tracing (Section 4.8.4).
    "recall": the recall model's mean predicted recall of the topic's cards
    `horizon_days` from now, i.e. how much the student would still remember
    after a week without review. Chosen over BKT because it predicted recall
    better on unseen students (ml/reports/final_results.md); BKT stays as the
    comparison baseline and the fallback before a topic's first review."""
    source: str = "recall"
    horizon_days: int = 7


@dataclass(frozen=True)
class GradingParams:
    """Turning a graded typed answer into a rating (replaces self-rating)."""
    correct_at: float = 0.75      # grader score at or above this counts as correct
    partial_at: float = 0.45      # between partial_at and correct_at: partly right -> Hard
    fast_seconds_per_word: float = 1.5  # correct and at most this fast (per model-answer word) -> Easy
    min_fast_seconds: float = 4.0       # ... with a floor for very short answers


BKT = BKTParams()
GRADING = GradingParams()
MASTERY = MasteryParams()
SUPPORT = SupportParams()
FSRS = FSRSParams()
QUEUE = QueueParams()
