"""Trains the line filter and reports how well it does on subjects it never saw.

    python -m linekeep.train          (from ml/)

Data: content lines from 24 subjects (linekeep/content.py) labelled KEEP, and templated filler
(linekeep/filler.py) labelled DROP. Evaluation is leave-one-subject-out: the model is trained on all subjects
but one and tested on that one, with fresh filler each time. The final model is trained on
everything and exported to frontend/src/lib/lineModel.weights.ts.
"""
from __future__ import annotations

import json
import warnings
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression

from .content import CONTENT
from .features import DIM, hashed
from .filler import filler
from .unseen import UNSEEN_CONTENT, UNSEEN_FILLER
from .holdout import HOLDOUT_CONTENT, HOLDOUT_FILLER

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "src" / "lib" / "lineModel.weights.ts"
REPORT = ROOT / "ml" / "reports" / "linekeep_results.md"
warnings.filterwarnings("ignore", category=FutureWarning)
THRESHOLD = 0.85  # a line is dropped only when the model is this sure it is filler
C = 4.0
TRAIN_FILLER = 2000  # filler lines per training fold (the templates cover fifteen kinds of filler)


def matrix(lines: list[str]) -> csr_matrix:
    rows, cols = [], []
    for i, line in enumerate(lines):
        for j in hashed(line):
            rows.append(i)
            cols.append(j)
    return csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(len(lines), DIM))


def fit(lines: list[str], labels: list[int]) -> LogisticRegression:
    m = LogisticRegression(C=C, max_iter=2000, class_weight="balanced")
    m.fit(matrix(lines), np.array(labels))
    return m


def rules_only(line: str) -> int:
    """The baseline: the hand-written rules the app had before (links, page numbers, copyright, memory-aid labels)."""
    import re
    x = line.strip()
    if re.search(r"https?://|www\.", x, re.I):
        return 1
    if re.match(r"^(slide|page|p\.?)?\s*#?\d+(\s*(of|/)\s*\d+)?$", x, re.I):
        return 1
    if re.search(r"(©|copyright|all rights reserved)", x, re.I):
        return 1
    if re.match(r"^click to (add|edit)\b", x, re.I):
        return 1
    if re.match(r"^[A-Z][\w-]*(?: [A-Z][\w-]*){0,2}\s*[:–-]?\s+(Can|Is|Does|Do|Will|How|What|Who|Why|Where|When|Should|Could|Would)\b[^.?!]{0,40}\?$", x):
        return 1
    return 0


def scores(y: list[int], p: list[int]) -> dict[str, float]:
    y_, p_ = np.array(y), np.array(p)
    tp = int(((p_ == 1) & (y_ == 1)).sum())
    fp = int(((p_ == 1) & (y_ == 0)).sum())
    fn = int(((p_ == 0) & (y_ == 1)).sum())
    keep_lost = fp / max(1, int((y_ == 0).sum()))
    return {
        "accuracy": float((y_ == p_).mean()),
        "filler_precision": tp / max(1, tp + fp),
        "filler_recall": tp / max(1, tp + fn),
        "content_lost": keep_lost,
    }


def main() -> None:
    groups = sorted(CONTENT)
    model_y, model_p, rule_p, wrong = [], [], [], []
    for k, held in enumerate(groups):
        train_lines, train_y = [], []
        for g in groups:
            if g != held:
                train_lines += CONTENT[g]
                train_y += [0] * len(CONTENT[g])
        noise = [line for _, line in filler(TRAIN_FILLER, seed=100 + k)]
        train_lines += noise
        train_y += [1] * len(noise)
        m = fit(train_lines, train_y)
        test = CONTENT[held] + [line for _, line in filler(20, seed=900 + k)]
        ty = [0] * len(CONTENT[held]) + [1] * 20
        prob = m.predict_proba(matrix(test))[:, 1]
        model_y += ty
        model_p += [int(x >= THRESHOLD) for x in prob]
        wrong += [f"{'dropped' if y == 0 else 'kept'}: {line}" for line, y, x in zip(test, ty, prob) if int(x >= THRESHOLD) != y]
        rule_p += [rules_only(x) for x in test]

    ms, rs = scores(model_y, model_p), scores(model_y, rule_p)
    lines = ["# Line filter results", "",
             f"Leave-one-subject-out over {len(groups)} subjects ({len(model_y)} test lines: "
             f"{model_y.count(0)} content, {model_y.count(1)} filler). Threshold {THRESHOLD}.", "",
             "| | accuracy | filler precision | filler recall | content lines dropped |", "|---|---|---|---|---|"]
    for name, s in (("Rules only (before)", rs), ("Line filter model", ms)):
        lines.append(f"| {name} | {s['accuracy']:.3f} | {s['filler_precision']:.3f} | {s['filler_recall']:.3f} | {s['content_lost']:.3f} |")
    lines += ["", "The filler in each test fold is new random fills of the same templates the model trained on, so the",
              "filler recall above is optimistic for kinds of filler the templates don't cover. Content is tested on",
              "a subject the model never saw.", "", "Mistakes:", ""] + [f"- {x}" for x in wrong]
    REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))

    # The model the app uses, trained on every subject.
    all_lines, all_y = [], []
    for g in groups:
        all_lines += CONTENT[g]
        all_y += [0] * len(CONTENT[g])
    noise = [line for _, line in filler(TRAIN_FILLER, seed=1)]
    all_lines += noise
    all_y += [1] * len(noise)
    m = fit(all_lines, all_y)
    prob = m.predict_proba(matrix(UNSEEN_FILLER + UNSEEN_CONTENT))[:, 1]
    caught = [x >= THRESHOLD for x in prob[:len(UNSEEN_FILLER)]]
    lost = [x >= THRESHOLD for x in prob[len(UNSEEN_FILLER):]]
    extra = ["", "## Check set", "",
             f"The final model on `linekeep/unseen.py`, lines written separately and never trained on: it drops "
             f"{sum(caught)} of {len(caught)} filler lines and {sum(lost)} of {len(lost)} content lines.", "",
             "Missed filler:", ""] + [f"- {x}" for x, c in zip(UNSEEN_FILLER, caught) if not c] + \
            ["", "Content dropped:", ""] + [f"- {x}" for x, c in zip(UNSEEN_CONTENT, lost) if c]
    prob = m.predict_proba(matrix(HOLDOUT_FILLER + HOLDOUT_CONTENT))[:, 1]
    h_caught = sum(x >= THRESHOLD for x in prob[:len(HOLDOUT_FILLER)])
    h_lost = sum(x >= THRESHOLD for x in prob[len(HOLDOUT_FILLER):])
    extra += ["", "## Held-out set", "",
              f"On `linekeep/holdout.py`, written before tuning and only used to score the final model: it drops "
              f"{h_caught} of {len(HOLDOUT_FILLER)} filler lines and {h_lost} of {len(HOLDOUT_CONTENT)} content lines."]
    REPORT.write_text(REPORT.read_text() + "\n".join(extra) + "\n")
    print("\n".join(extra))
    w = m.coef_[0]
    weights = {int(i): round(float(w[i]), 4) for i in np.nonzero(np.abs(w) > 1e-4)[0]}
    OUT.write_text(
        "// Generated by ml/linekeep/train.py. Do not edit by hand.\n"
        f"// Logistic regression over {DIM} hashed features; see ml/reports/linekeep_results.md.\n"
        f"export const LINE_MODEL = {{ dim: {DIM}, threshold: {THRESHOLD}, bias: {round(float(m.intercept_[0]), 4)}, "
        f"weights: {json.dumps(weights, separators=(',', ':'))} as Record<string, number> }}\n"
    )
    print(f"wrote {OUT} ({len(weights)} weights)")


if __name__ == "__main__":
    main()
