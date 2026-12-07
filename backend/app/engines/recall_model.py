"""DearIvy's recall model at run time (numpy only, no PyTorch).

Loads the GRU exported by ml/recall/export.py. For one card it reads the
history of (days since the previous review, rating 1-4), oldest first, and
predicts the probability of recall after a further gap of t days:

    p(t) = sigmoid(a - b * log(1 + t)),   b > 0

The next interval for a target retention r is t = exp((a - logit r) / b) - 1,
and a topic's mastery is the mean predicted recall of its cards now.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np

FORMAT = "dearivy-gru-recall/1"
MAX_INTERVAL_DAYS = 36500.0

Review = tuple[float, int]  # (days since previous review, 0 for the first; rating 1-4)


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def _softplus(x):
    return np.log1p(np.exp(-abs(x))) + max(x, 0.0)


@dataclass(frozen=True)
class CurveParams:
    a: float
    b: float

    def recall(self, gap_days: float) -> float:
        return float(_sigmoid(self.a - self.b * math.log1p(max(gap_days, 0.0))))

    def interval(self, retention: float) -> float:
        logit = math.log(retention / (1 - retention))
        days = math.exp(min((self.a - logit) / self.b, 50.0)) - 1
        return float(min(max(days, 0.0), MAX_INTERVAL_DAYS))


class RecallModel:
    def __init__(self, payload: dict):
        if payload.get("format") != FORMAT:
            raise ValueError(f"unknown model format {payload.get('format')!r}")
        g, h = payload["gru"], payload["head"]
        self.hidden = int(payload["hidden"])
        self.w_ih, self.w_hh = np.asarray(g["w_ih"]), np.asarray(g["w_hh"])
        self.b_ih, self.b_hh = np.asarray(g["b_ih"]), np.asarray(g["b_hh"])
        self.w1, self.b1 = np.asarray(h["w1"]), np.asarray(h["b1"])
        self.w2, self.b2 = np.asarray(h["w2"]), np.asarray(h["b2"])
        cal = payload.get("calibration", {"scale": 1.0, "bias": 0.0})
        self.cal_scale, self.cal_bias = float(cal["scale"]), float(cal["bias"])

    @classmethod
    def load(cls, path: str | Path) -> "RecallModel":
        return cls(json.loads(Path(path).read_text()))

    def _step(self, h: np.ndarray, gap_days: float, rating: int) -> np.ndarray:
        x = np.zeros(5)
        x[0] = math.log1p(max(gap_days, 0.0))
        x[rating] = 1.0
        gi = self.w_ih @ x + self.b_ih
        gh = self.w_hh @ h + self.b_hh
        H = self.hidden
        r = _sigmoid(gi[:H] + gh[:H])
        z = _sigmoid(gi[H:2 * H] + gh[H:2 * H])
        n = np.tanh(gi[2 * H:] + r * gh[2 * H:])
        return (1 - z) * n + z * h

    def curve(self, history: Sequence[Review]) -> CurveParams:
        """Forgetting curve after the last review in `history` (at least one review)."""
        if not history:
            raise ValueError("a card needs at least one review")
        h = np.zeros(self.hidden)
        for gap, rating in history:
            if rating not in (1, 2, 3, 4):
                raise ValueError(f"rating must be 1-4, got {rating}")
            h = self._step(h, gap, rating)
        out = self.w2 @ np.maximum(self.w1 @ h + self.b1, 0.0) + self.b2
        a = self.cal_scale * float(out[0]) + self.cal_bias
        b = self.cal_scale * (float(_softplus(float(out[1]))) + 1e-3)
        return CurveParams(a, b)

    def recall(self, history: Sequence[Review], gap_days: float) -> float:
        return self.curve(history).recall(gap_days)

    def next_interval(self, history: Sequence[Review], retention: float = 0.9) -> float:
        return self.curve(history).interval(retention)

    def topic_mastery(self, cards: Iterable[tuple[Sequence[Review], float]]) -> float | None:
        """Mean predicted recall now over a topic's reviewed cards.
        cards: (history, days since that card's last review)."""
        values = [self.recall(hist, gap) for hist, gap in cards if hist]
        return float(np.mean(values)) if values else None
