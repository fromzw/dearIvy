"""Scoring a typed answer against a card's model answer, in [0, 1].

The trained grader (ml/grader, a fine-tuned cross-encoder) is used when its
files are in app/models/grader and `transformers` is installed; otherwise a
word-overlap grader keeps the module working. grading.py turns the score and
the answer time into the rating.
"""
from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Protocol

from .config import GRADING, GradingParams
from .grading import GradedAnswer, grade

DEFAULT_GRADER_PATH = Path(__file__).resolve().parents[1] / "models" / "grader"
_STOP = set("a an the of to in on at for and or is are was were be been it its this that these those "
            "with as by from into than then so if not no do does did".split())


class AnswerGrader(Protocol):
    name: str

    def score(self, question: str, model_answer: str, answer: str) -> float: ...


def _tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in _STOP]


class OverlapGrader:
    """Fallback: F1 overlap of content words with the model answer."""

    name = "overlap"

    def score(self, question: str, model_answer: str, answer: str) -> float:
        r, a = Counter(_tokens(model_answer)), Counter(_tokens(answer))
        common = sum((r & a).values())
        if not r or not a or common == 0:
            return 0.0
        p, rec = common / sum(a.values()), common / sum(r.values())
        return 2 * p * rec / (p + rec)


class TrainedGrader:
    """The fine-tuned cross-encoder: score = P(correct) + 0.5 * P(partial)."""

    name = "trained"

    def __init__(self, path: str | Path):
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        self._torch = torch
        self.tok = AutoTokenizer.from_pretrained(str(path))
        self.model = AutoModelForSequenceClassification.from_pretrained(str(path), dtype=torch.float32).eval()

    def score(self, question: str, model_answer: str, answer: str) -> float:
        if not answer.strip():
            return 0.0
        enc = self.tok(f"Question: {question} Model answer: {model_answer}", f"Student answer: {answer}",
                       truncation=True, max_length=256, return_tensors="pt")
        with self._torch.no_grad():
            p = self._torch.softmax(self.model(**enc).logits[0], -1)
        return float(p[2] + 0.5 * p[1])


def load_grader(path: str | Path | None = DEFAULT_GRADER_PATH) -> AnswerGrader:
    if path is not None and (Path(path) / "config.json").exists():
        try:
            return TrainedGrader(path)
        except ImportError:
            pass
    return OverlapGrader()


def grade_answer(grader: AnswerGrader, question: str, model_answer: str, answer: str, seconds: float,
                 params: GradingParams = GRADING) -> GradedAnswer:
    score = min(max(grader.score(question, model_answer, answer), 0.0), 1.0)
    return grade(score, seconds, model_answer, params)
