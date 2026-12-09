"""System rating of a typed answer (replaces the student's self-rating).

A grader gives a score in [0, 1] for how well the student's answer matches the
card's model answer. The score and the time taken become the same four
ratings FSRS, the recall model and the reports already use, so nothing
downstream changes. The student cannot change the mark: every rating comes
from the system.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .config import GRADING, GradingParams
from .ratings import SelfRating


@dataclass(frozen=True)
class GradedAnswer:
    score: float            # grader output, 0-1
    seconds: float          # time from showing the question to submitting
    rating: SelfRating      # rating used for scheduling, worked out by the system


def normalise(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def to_rating(score: float, seconds: float, model_answer: str, params: GradingParams = GRADING) -> SelfRating:
    if not 0.0 <= score <= 1.0:
        raise ValueError("score must be between 0 and 1")
    if score < params.partial_at:
        return SelfRating.AGAIN
    if score < params.correct_at:
        return SelfRating.HARD
    words = max(len(normalise(model_answer).split()), 1)
    fast = max(params.min_fast_seconds, params.fast_seconds_per_word * words)
    return SelfRating.EASY if seconds <= fast else SelfRating.GOOD


def grade(score: float, seconds: float, model_answer: str, params: GradingParams = GRADING) -> GradedAnswer:
    r = to_rating(score, seconds, model_answer, params)
    return GradedAnswer(score, seconds, r)

