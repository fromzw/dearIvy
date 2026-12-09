"""Non-learned graders to compare against: word overlap and sentence-embedding similarity.
Both give a score in [0, 1]; two thresholds turn it into incorrect / partial / correct,
tuned on the training set."""
from __future__ import annotations

import re
from collections import Counter

import numpy as np

STOP = set("a an the of to in on at for and or is are was were be been it its this that these those "
           "with as by from into than then so if not no do does did".split())


def tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOP]


def overlap_score(reference: str, answer: str) -> float:
    """Token F1 between answer and reference (content words only)."""
    r, a = Counter(tokens(reference)), Counter(tokens(answer))
    common = sum((r & a).values())
    if not r or not a or common == 0:
        return 0.0
    p, rec = common / sum(a.values()), common / sum(r.values())
    return 2 * p * rec / (p + rec)


class EmbeddingScorer:
    """Cosine similarity of mean-pooled sentence embeddings (all-MiniLM-L6-v2 by default)."""

    def __init__(self, name: str = "sentence-transformers/all-MiniLM-L6-v2", device: str = "cpu"):
        import torch
        from transformers import AutoModel, AutoTokenizer
        self.torch = torch
        self.tok = AutoTokenizer.from_pretrained(name)
        self.model = AutoModel.from_pretrained(name).to(device).eval()
        self.device = device

    def embed(self, texts: list[str], batch: int = 64) -> np.ndarray:
        out = []
        with self.torch.no_grad():
            for i in range(0, len(texts), batch):
                enc = self.tok(texts[i:i + batch], padding=True, truncation=True, max_length=128,
                               return_tensors="pt").to(self.device)
                h = self.model(**enc).last_hidden_state
                m = enc["attention_mask"].unsqueeze(-1).float()
                v = (h * m).sum(1) / m.sum(1)
                out.append(self.torch.nn.functional.normalize(v, dim=-1).cpu().numpy())
        return np.concatenate(out)

    def scores(self, refs: list[str], answers: list[str]) -> np.ndarray:
        return np.clip((self.embed(refs) * self.embed(answers)).sum(1), 0, 1)


def to_labels(scores: np.ndarray, lo: float, hi: float) -> np.ndarray:
    return np.where(scores >= hi, 2, np.where(scores >= lo, 1, 0))


def tune_thresholds(scores: np.ndarray, labels: np.ndarray) -> tuple[float, float]:
    from sklearn.metrics import f1_score
    grid = np.linspace(0, 1, 41)
    best, best_t = -1.0, (0.4, 0.7)
    for i, lo in enumerate(grid):
        for hi in grid[i:]:
            f = f1_score(labels, to_labels(scores, lo, hi), average="macro")
            if f > best:
                best, best_t = f, (float(lo), float(hi))
    return best_t
