"""Fine-tune the grader and compare it with the word-overlap and embedding baselines.

    python -m grader.train --out grader_results

Trains on the SciEntsBank and Beetle training sets (validation = 10% of the
training questions, held out whole) and reports every test split. The
"unseen questions" (test_uq) and "unseen domains" (test_ud) splits are the
ones that match DearIvy, where every card is a question the grader has never
seen.
"""
from __future__ import annotations

import argparse
import copy
import json
import random
import time
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import accuracy_score, f1_score

from . import baselines, data
from .model import Grader, pair

DEFAULT_BASE = "cross-encoder/stsb-distilroberta-base"


def pick_device(name):
    if name != "auto":
        return name
    return "cuda" if torch.cuda.is_available() else "cpu"


def report(y, pred):
    y, pred = np.asarray(y), np.asarray(pred)
    y2, p2 = (y == 2).astype(int), (pred == 2).astype(int)
    return {"n": int(len(y)), "acc3": float(accuracy_score(y, pred)),
            "f1_3": float(f1_score(y, pred, average="macro", labels=[0, 1, 2])),
            "acc2": float(accuracy_score(y2, p2)), "f1_2": float(f1_score(y2, p2, average="macro"))}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="grader_results")
    ap.add_argument("--data", default="hub", help='"hub" or a JSONL file (see grader.data.load_jsonl)')
    ap.add_argument("--base", default=DEFAULT_BASE)
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--lr", type=float, default=2e-5)
    ap.add_argument("--batch-size", type=int, default=16)
    ap.add_argument("--max-train", type=int, default=0, help="cap on training examples (0 = all)")
    ap.add_argument("--device", default="auto")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--embedding-model", default="sentence-transformers/all-MiniLM-L6-v2",
                    help='"" to skip the embedding baseline')
    a = ap.parse_args(argv)

    random.seed(a.seed); np.random.seed(a.seed); torch.manual_seed(a.seed)
    device = pick_device(a.device)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    log_f = open(out / "train.log", "w")

    def log(m):
        print(m, flush=True); log_f.write(m + "\n")

    if a.data == "hub":
        sets = {}
        for name, _ in data.DATASETS.items():
            for split, ex in data.load_hub(name).items():
                sets[f"{name}/{split}"] = ex
    else:
        sets = data.load_jsonl(a.data)
    train_all = [e for k, v in sets.items() if k.endswith("train") for e in v]
    tests = {k: v for k, v in sets.items() if not k.endswith("train")}
    train, val = data.split_by_question(train_all, 0.1, a.seed)
    if a.max_train:
        random.Random(a.seed).shuffle(train)
        train = train[: a.max_train]
    log(f"{len(train)} train, {len(val)} validation examples; tests: " +
        ", ".join(f"{k} ({len(v)})" for k, v in tests.items()) + f"; device {device}")

    results: dict[str, dict[str, dict]] = {k: {} for k in tests}
    ytr = np.array([e.label for e in train])

    # Baseline 1: word overlap
    s_tr = np.array([baselines.overlap_score(e.reference, e.answer) for e in train])
    lo, hi = baselines.tune_thresholds(s_tr, ytr)
    log(f"word overlap thresholds {lo:.3f} / {hi:.3f}")
    for k, ex in tests.items():
        s = np.array([baselines.overlap_score(e.reference, e.answer) for e in ex])
        results[k]["Word overlap"] = report([e.label for e in ex], baselines.to_labels(s, lo, hi))

    # Baseline 2: sentence-embedding similarity
    if a.embedding_model:
        emb = baselines.EmbeddingScorer(a.embedding_model, device)
        s_tr = emb.scores([e.reference for e in train], [e.answer for e in train])
        lo, hi = baselines.tune_thresholds(s_tr, ytr)
        log(f"embedding thresholds {lo:.3f} / {hi:.3f}")
        for k, ex in tests.items():
            s = emb.scores([e.reference for e in ex], [e.answer for e in ex])
            results[k]["Embedding similarity"] = report([e.label for e in ex], baselines.to_labels(s, lo, hi))
        del emb

    # Ours: fine-tuned cross-encoder
    from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup
    tok = AutoTokenizer.from_pretrained(a.base)
    model = AutoModelForSequenceClassification.from_pretrained(
        a.base, num_labels=3, ignore_mismatched_sizes=True,
        id2label=dict(enumerate(data.LABELS)), label2id={l: i for i, l in enumerate(data.LABELS)})
    g = Grader(model, tok, device)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=0.01)
    steps = a.epochs * ((len(train) + a.batch_size - 1) // a.batch_size)
    sched = get_linear_schedule_with_warmup(opt, int(0.1 * steps), steps)
    best_f1, best_state = -1.0, None
    t0 = time.time()
    for epoch in range(a.epochs):
        model.train()
        random.Random(a.seed + epoch).shuffle(train)
        for i in range(0, len(train), a.batch_size):
            b = train[i:i + a.batch_size]
            enc = g.encode([(e.question, e.reference, e.answer) for e in b])
            loss = model(**enc, labels=torch.tensor([e.label for e in b], device=device)).loss
            opt.zero_grad(); loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step(); sched.step()
        model.eval()
        pv = g.logits([(e.question, e.reference, e.answer) for e in val]).argmax(-1).numpy()
        r = report([e.label for e in val], pv)
        log(f"epoch {epoch + 1}/{a.epochs}: validation macro-F1 {r['f1_3']:.4f}, accuracy {r['acc3']:.4f} ({time.time() - t0:.0f}s)")
        if r["f1_3"] > best_f1:
            best_f1, best_state = r["f1_3"], copy.deepcopy(model.state_dict())
    model.load_state_dict(best_state)
    model.eval()
    for k, ex in tests.items():
        p = g.logits([(e.question, e.reference, e.answer) for e in ex]).argmax(-1).numpy()
        results[k]["Fine-tuned grader (ours)"] = report([e.label for e in ex], p)

    model.save_pretrained(out / "grader_model")
    tok.save_pretrained(out / "grader_model")
    (out / "metrics.json").write_text(json.dumps(results, indent=2))
    lines = ["Macro-F1 and accuracy on each test split (3-way: incorrect / partial / correct; 2-way: correct vs not).", "",
             "| Test split | Grader | n | 3-way macro-F1 | 3-way acc | 2-way macro-F1 | 2-way acc |",
             "|---|---|---|---|---|---|---|"]
    for k, by in results.items():
        for name, m in by.items():
            lines.append(f"| {k} | {name} | {m['n']} | {m['f1_3']:.3f} | {m['acc3']:.3f} | {m['f1_2']:.3f} | {m['acc2']:.3f} |")
    (out / "results.md").write_text("\n".join(lines) + "\n")
    log("\n".join(lines))


if __name__ == "__main__":
    main()
