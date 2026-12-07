"""Table 4.13: one self-rating drives both FSRS and BKT."""
from enum import IntEnum


class SelfRating(IntEnum):
    AGAIN = 1  # could not recall      -> BKT incorrect
    HARD = 2   # serious difficulty    -> BKT correct
    GOOD = 3   # after some thought    -> BKT correct
    EASY = 4   # immediately           -> BKT correct

    @property
    def is_correct(self) -> bool:
        return self is not SelfRating.AGAIN
