"""Train the recall models on review logs and compare them on held-out users.

    python -m recall.train --data <root> --users 100 --out results/

<root> holds revlogs/user_id=<id>/data.parquet (the anki-revlogs-10k layout).
Users are split into train / validation / test, so every score is on
students the models have never seen, like a new DearIvy student.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import random
import time
from pathlib import Path

import numpy as np
import torch

from . import data, metrics
from .models import BKT, FSRS6, HLR, SM2, Average, GRURecall


def load(root, users, max_len):
    out = {}
    for u in users:
        seqs = data.card_sequences(data.load_user(root, u), max_len)
        if seqs:
            out[u] = seqs
    return out


def prepare(seqs, batch_size):
    """Pad every batch once; epochs then reuse the tensors (padding in Python was most of the run time)."""
    return list(data.batches(seqs, batch_size))


@torch.no_grad()
def predict(model, batches, device):
    model.eval()
    ys, ps = [], []
    for b in batches:
        b = b.to(device)
        p = model(b.t, b.r)
        ys.append(b.y[b.mask].cpu().numpy())
        ps.append(p[b.mask].cpu().numpy())
    if not ys:
        return np.zeros(0), np.zeros(0)
    return np.concatenate(ys), np.concatenate(ps)


def fit(model, train_batches, val_batches, device, epochs, lr, log, seed=0):
    """Adam on binary cross-entropy; keeps the epoch with the best validation loss."""
    model.to(device)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    best, best_state = float("inf"), copy.deepcopy(model.state_dict())
    order = list(range(len(train_batches)))
    for epoch in range(epochs):
        model.train()
        random.Random(seed * 1000 + epoch).shuffle(order)
        for i in order:
            b = train_batches[i].to(device)
            if not b.mask.any():
                continue
            p = model(b.t, b.r)
            loss = torch.nn.functional.binary_cross_entropy(p[b.mask], b.y[b.mask])
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            opt.step()
            if hasattr(model, "clamp_"):
                model.clamp_()
        y, p = predict(model, val_batches, device)
        val = metrics.log_loss(y, p)
        log(f"  {model.name} epoch {epoch + 1}/{epochs}: validation log loss {val:.4f}")
        if val < best:
            best, best_state = val, copy.deepcopy(model.state_dict())
    model.load_state_dict(best_state)
    return model


def calibrate(model, val_batches, device, log):
    """Platt scaling on the validation students: p = sigmoid(s * logit(p_raw) + c), s > 0.
    Keeps recall monotone in time and the interval in closed form."""
    y, p = predict(model, val_batches, device)
    z = torch.logit(torch.tensor(p, dtype=torch.float64))
    yt = torch.tensor(y, dtype=torch.float64)
    raw_s = torch.zeros(1, dtype=torch.float64, requires_grad=True)
    c = torch.zeros(1, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.LBFGS([raw_s, c], max_iter=100)

    def closure():
        opt.zero_grad()
        s = torch.nn.functional.softplus(raw_s) / math.log(2)  # starts at 1
        loss = torch.nn.functional.binary_cross_entropy_with_logits(s * z + c, yt)
        loss.backward()
        return loss

    opt.step(closure)
    s = (torch.nn.functional.softplus(raw_s) / math.log(2)).item()
    model.set_calibration(s, c.item())
    log(f"  calibration on validation students: scale {s:.4f}, bias {c.item():.4f}")


MODEL_NAMES = ["AVG", "SM-2", "HLR", "BKT (report parameters)", "BKT (fitted)",
               "FSRS-6 (default weights)", "FSRS-6 (fitted)",
               "GRU, unconstrained", "GRU, power curve", "GRU (ours)"]
OURS = "GRU (ours)"


def build(name, hidden):
    """(model, trained?, learning rate, is_neural) for a model label."""
    return {
        "AVG": lambda: (Average(), True, 0.05, False),
        "SM-2": lambda: (SM2(), False, 0, False),
        "HLR": lambda: (HLR(), True, 0.05, False),
        "BKT (report parameters)": lambda: (BKT(), False, 0, False),
        "BKT (fitted)": lambda: (BKT(), True, 0.05, False),
        "FSRS-6 (default weights)": lambda: (FSRS6(), False, 0, False),
        "FSRS-6 (fitted)": lambda: (FSRS6(), True, 0.02, False),
        "GRU, unconstrained": lambda: (GRURecall(hidden, head="free"), True, 0.003, True),
        "GRU, power curve": lambda: (GRURecall(hidden, head="power"), True, 0.003, True),
        "GRU (ours)": lambda: (GRURecall(hidden, head="monotone"), True, 0.003, True),
    }[name]()


def pick_device(name):
    if name != "auto":
        return name
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--users", type=int, default=100, help="how many users to use (first N by id)")
    ap.add_argument("--out", default="results")
    ap.add_argument("--epochs", type=int, default=8, help="epochs for the neural models")
    ap.add_argument("--baseline-epochs", type=int, default=3, help="epochs for fitted baselines (few parameters, converge fast)")
    ap.add_argument("--hidden", type=int, default=32)
    ap.add_argument("--max-len", type=int, default=data.MAX_LEN)
    ap.add_argument("--batch-size", type=int, default=512)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--device", default="auto", help="auto, cpu, cuda or mps (neural models only)")
    ap.add_argument("--models", nargs="*", default=MODEL_NAMES, help="labels to run (default: all)")
    ap.add_argument("--test-fraction", type=float, default=0.2, help="share of students held out for testing")
    ap.add_argument("--no-calibration", action="store_true", help="skip Platt scaling of GRU (ours)")
    args = ap.parse_args(argv)

    torch.manual_seed(args.seed)
    neural_device = pick_device(args.device)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    log_file = open(out / "train.log", "w")

    def log(msg):
        print(msg, flush=True)
        log_file.write(msg + "\n")

    users = data.list_users(args.data)[: args.users]
    rest, test_users = data.split_users(users, args.test_fraction, args.seed)
    train_users, val_users = data.split_users(rest, 0.125, args.seed + 1)
    log(f"{len(train_users)} train, {len(val_users)} validation, {len(test_users)} test users; neural models on {neural_device}")

    t0 = time.time()
    train = load(args.data, train_users, args.max_len)
    val = load(args.data, val_users, args.max_len)
    test = load(args.data, test_users, args.max_len)
    flat = lambda d: [s for seqs in d.values() for s in seqs]
    train_seqs, val_seqs = flat(train), flat(val)
    n_reviews = sum(len(s[0]) for s in train_seqs)
    train_batches = prepare(train_seqs, args.batch_size)
    val_batches = prepare(val_seqs, 1024)
    test_batches = {u: prepare(seqs, 1024) for u, seqs in test.items()}
    log(f"loaded and padded {len(train_seqs)} train cards ({n_reviews} reviews) in {time.time() - t0:.0f}s")

    results, per_user, curves = {}, {}, {}
    for label in [m for m in MODEL_NAMES if m in args.models]:
        torch.manual_seed(args.seed)
        model, trained, lr, neural = build(label, args.hidden)
        device = neural_device if neural else "cpu"
        log(label)
        t1 = time.time()
        model.to(device)
        if trained:
            epochs = args.epochs if neural else args.baseline_epochs
            fit(model, train_batches, val_batches, device, epochs, lr, log, args.seed)
            if isinstance(model, GRURecall) and model.head_type == "monotone" and not args.no_calibration:
                calibrate(model, val_batches, device, log)
        ys, ps = [], []
        per_user[label] = {}
        for u, batches in test_batches.items():
            y, p = predict(model, batches, device)
            if len(y):
                per_user[label][u] = metrics.log_loss(y, p)
                ys.append(y)
                ps.append(p)
        y, p = np.concatenate(ys), np.concatenate(ps)
        results[label] = metrics.summary(y, p)
        results[label]["seconds"] = round(time.time() - t1, 1)
        curves[label] = metrics.calibration_curve(y, p)
        log(f"  test: {json.dumps(results[label])}")
        if isinstance(model, GRURecall):
            model.to("cpu")
            tag = {"monotone": "gru_recall", "power": "gru_power", "free": "gru_free"}[model.head_type]
            torch.save(model.state_dict(), out / f"{tag}.pt")
            if model.head_type == "monotone":
                from .export import export_json
                export_json(model, out / "gru_recall.json")
            if model.head_type == "power":
                log(f"  learned forgetting-curve decay d = {model.decay().item():.4f}")
        if label == "FSRS-6 (fitted)":
            (out / "fsrs6_fitted_weights.json").write_text(json.dumps([round(x, 4) for x in model.w.tolist()]))

    if OURS in per_user:
        for other in per_user:
            if other == OURS:
                continue
            common = [u for u in per_user[OURS] if u in per_user[other]]
            if common:
                a = np.array([per_user[OURS][u] for u in common])
                b = np.array([per_user[other][u] for u in common])
                results[other]["gru_better_for_users"] = f"{int((a < b).sum())}/{len(common)}"
                results[other]["gru_wins"] = int((a < b).sum())
                results[other]["users_compared"] = len(common)
                results[other]["wilcoxon_p"] = metrics.wilcoxon_p(a, b)

    (out / "metrics.json").write_text(json.dumps(results, indent=2))
    (out / "per_user_log_loss.json").write_text(json.dumps({k: {str(u): v for u, v in d.items()} for k, d in per_user.items()}))
    write_table(results, out / "results.md", len(train_users), len(test_users))
    plot_calibration(curves, out / "calibration.png")
    log((out / "results.md").read_text())


def write_table(results, path, n_train, n_test):
    lines = [f"Test set: {n_test} unseen users ({n_train} used for training). Lower log loss and RMSE are better; higher AUC is better.", "",
             "| Model | Log loss | RMSE (bins) | AUC | GRU (ours) better for | Wilcoxon p |", "|---|---|---|---|---|---|"]
    for name, m in sorted(results.items(), key=lambda kv: kv[1]["log_loss"]):
        lines.append(f"| {name} | {m['log_loss']:.4f} | {m['rmse_bins']:.4f} | {m['auc']:.4f} | {m.get('gru_better_for_users', '')} | {fmt_p(m.get('wilcoxon_p'))} |")
    path.write_text("\n".join(lines) + "\n")


def fmt_p(p):
    if p is None or p != p:
        return ""
    return "<0.001" if p < 0.001 else f"{p:.3f}"


def plot_calibration(curves, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(6, 6))
    ax.plot([0, 1], [0, 1], color="#999", linestyle="--", linewidth=1, label="perfect")
    for name in ("SM-2", "BKT (report parameters)", "FSRS-6 (default weights)", "FSRS-6 (fitted)", "GRU, unconstrained", "GRU (ours)"):
        if name in curves:
            pred, obs, _ = curves[name]
            ax.plot(pred, obs, marker="o", markersize=3, linewidth=1.5, label=name)
    ax.set_xlabel("Predicted recall")
    ax.set_ylabel("Observed recall")
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.legend(frameon=False)
    ax.set_title("Calibration on unseen users")
    fig.tight_layout()
    fig.savefig(path, dpi=150)


if __name__ == "__main__":
    main()
