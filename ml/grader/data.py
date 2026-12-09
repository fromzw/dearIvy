"""Short-answer grading data: SemEval-2013 Task 7 (SciEntsBank and Beetle), CC BY 4.0,
from the Hugging Face hub (nkazi/SciEntsBank, nkazi/Beetle).

Every example is (question, reference answer, student answer, label). The 5-way
labels are folded into the three marks DearIvy needs:
    correct -> CORRECT, partially_correct_incomplete -> PARTIAL,
    contradictory / irrelevant / non_domain -> INCORRECT.
"""
from __future__ import annotations

import json
import random
from dataclasses import dataclass
from pathlib import Path

INCORRECT, PARTIAL, CORRECT = 0, 1, 2
LABELS = ["incorrect", "partial", "correct"]
FIVE_TO_THREE = {0: CORRECT, 1: INCORRECT, 2: PARTIAL, 3: INCORRECT, 4: INCORRECT}
DATASETS = {"SciEntsBank": ["test_ua", "test_uq", "test_ud"], "Beetle": ["test_ua", "test_uq"]}


@dataclass(frozen=True)
class Example:
    question: str
    reference: str
    answer: str
    label: int  # 0 incorrect, 1 partial, 2 correct
    source: str = ""


def from_rows(rows, source: str) -> list[Example]:
    return [Example(r["question"], r["reference_answer"], r["student_answer"],
                    FIVE_TO_THREE[int(r["label"])], source) for r in rows]


def load_hub(name: str) -> dict[str, list[Example]]:
    from datasets import load_dataset
    ds = load_dataset(f"nkazi/{name}")
    return {split: from_rows(ds[split], f"{name}/{split}") for split in ds}


def load_jsonl(path: str | Path) -> dict[str, list[Example]]:
    """Offline format: one JSON object per line with the hub's columns plus "split" and "source"."""
    out: dict[str, list[Example]] = {}
    for line in Path(path).read_text().splitlines():
        r = json.loads(line)
        out.setdefault(r["split"], []).extend(from_rows([r], r.get("source", "")))
    return out


def split_by_question(examples: list[Example], val_fraction: float = 0.1, seed: int = 0):
    """Validation holds whole questions, so it measures grading of unseen questions."""
    qs = sorted({e.question for e in examples})
    random.Random(seed).shuffle(qs)
    val_q = set(qs[: max(1, int(len(qs) * val_fraction))])
    return [e for e in examples if e.question not in val_q], [e for e in examples if e.question in val_q]


def augment_references(examples: list[Example], extra: int = 1, seed: int = 0) -> list[Example]:
    """More training pairs: answers marked correct serve as extra model answers.

    For each example, up to `extra` other correct student answers to the same
    question replace the reference answer, and the label stays the same. A
    correct answer is never paired with itself. The originals are kept.
    """
    rng = random.Random(seed)
    correct: dict[str, list[str]] = {}
    for e in examples:
        if e.label == CORRECT:
            correct.setdefault(e.question, []).append(e.answer)
    out = list(examples)
    for e in examples:
        pool = [a for a in dict.fromkeys(correct.get(e.question, [])) if a != e.answer and a != e.reference]
        for ref in rng.sample(pool, min(extra, len(pool))):
            out.append(Example(e.question, ref, e.answer, e.label, e.source + "+aug"))
    return out
