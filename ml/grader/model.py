"""DearIvy's grader: a cross-encoder fine-tuned to mark a student's answer.

The question and the model answer form the first segment and the student's
answer the second; the encoder reads them together and outputs
incorrect / partial / correct. The score used for rating is
P(correct) + 0.5 * P(partial), in [0, 1].
"""
from __future__ import annotations

import torch
from torch import nn


def pair(question: str, reference: str, answer: str) -> tuple[str, str]:
    return f"Question: {question} Model answer: {reference}", f"Student answer: {answer}"


def score_from_logits(logits: torch.Tensor) -> torch.Tensor:
    p = torch.softmax(logits, dim=-1)
    return p[..., 2] + 0.5 * p[..., 1]


class Grader:
    def __init__(self, model: nn.Module, tokenizer, device: str = "cpu", max_length: int = 256):
        self.model = model.to(device).eval()
        self.tok = tokenizer
        self.device = device
        self.max_length = max_length

    @classmethod
    def load(cls, path: str, device: str = "cpu") -> "Grader":
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        return cls(AutoModelForSequenceClassification.from_pretrained(path, dtype=torch.float32), AutoTokenizer.from_pretrained(path), device)

    def encode(self, items):
        a, b = zip(*[pair(q, r, s) for q, r, s in items])
        return self.tok(list(a), list(b), padding=True, truncation=True, max_length=self.max_length,
                        return_tensors="pt").to(self.device)

    @torch.no_grad()
    def logits(self, items, batch: int = 64) -> torch.Tensor:
        out = []
        for i in range(0, len(items), batch):
            out.append(self.model(**self.encode(items[i:i + batch])).logits.float().cpu())
        return torch.cat(out) if out else torch.zeros(0, 3)

    def scores(self, items) -> list[float]:
        return score_from_logits(self.logits(items)).tolist()
