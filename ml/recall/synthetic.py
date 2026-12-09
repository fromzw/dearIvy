"""Synthetic review logs in the anki-revlogs-10k layout, for tests and a quick
smoke run. Each simulated student has a hidden memory model (FSRS-6 with
weights perturbed per student); reviews are due at 90% predicted recall,
with random lateness. Results on this data only show that the pipeline
works; they say nothing about real students.

    python -m recall.synthetic --out /tmp/synth --users 40 --cards 150
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

from fsrs.scheduler import DEFAULT_PARAMETERS


def _simulate_user(rng: np.random.Generator, n_cards: int, n_reviews: int) -> pd.DataFrame:
    w = np.array(DEFAULT_PARAMETERS) * rng.lognormal(0, 0.15, size=21)
    w[7] = min(w[7], 0.5)
    w[20] = float(np.clip(w[20], 0.1, 0.8))
    decay, factor = w[20], 0.9 ** (-1 / w[20]) - 1
    rows = []
    for card in range(n_cards):
        day = int(rng.integers(0, 60))
        ease = rng.normal(0, 1)  # card difficulty offset
        g = int(rng.choice([1, 2, 3, 4], p=[0.3, 0.1, 0.5, 0.1]))
        S = max(w[g - 1], 0.01)
        D = float(np.clip(w[4] - np.exp(w[5] * (g - 1)) + 1 + ease, 1, 10))
        rows.append((card, day, g, -1))
        for _ in range(n_reviews - 1):
            if g == 1:
                gap = 0  # relearn the same day
            else:
                interval = S / factor * (0.9 ** (-1 / decay) - 1)
                gap = max(1, int(round(interval * rng.lognormal(0, 0.8))))
            R = (1 + factor * gap / S) ** (-decay)
            recalled = rng.random() < R
            if not recalled:
                g = 1
            else:
                g = int(rng.choice([2, 3, 4], p=[0.15, 0.7, 0.15] if R < 0.95 else [0.05, 0.6, 0.35]))
            if gap == 0:
                inc = np.exp(w[17] * (g - 3 + w[18])) * S ** (-w[19])
                S = S * (max(inc, 1.0) if g >= 2 else inc)
            elif g == 1:
                S = min(w[11] * D ** (-w[12]) * ((S + 1) ** w[13] - 1) * np.exp((1 - R) * w[14]),
                        S / np.exp(w[17] * w[18]))
            else:
                h = w[15] if g == 2 else (w[16] if g == 4 else 1)
                S = S * (1 + np.exp(w[8]) * (11 - D) * S ** (-w[9]) * (np.exp((1 - R) * w[10]) - 1) * h)
            S = max(S, 0.01)
            D = float(np.clip(w[7] * (w[4] - np.exp(w[5] * 3) + 1) + (1 - w[7]) * (D + (10 - D) * (-w[6] * (g - 3)) / 9), 1, 10))
            day += gap
            rows.append((card, day, g, gap))
            if day > 3650:
                break
    df = pd.DataFrame(rows, columns=["card_id", "day_offset", "rating", "elapsed_days"])
    df["order"] = np.arange(len(df))
    df = df.sort_values(["day_offset", "order"], kind="stable").drop(columns="order")
    df["state"] = np.where(df["elapsed_days"] < 0, 0, 2)
    df["duration"] = 8000
    df["elapsed_seconds"] = np.where(df["elapsed_days"] < 0, -1, df["elapsed_days"] * 86400)
    return df.reset_index(drop=True)


def write(out: str | Path, users: int = 40, cards: int = 150, reviews: int = 10, seed: int = 0) -> Path:
    rng = np.random.default_rng(seed)
    out = Path(out)
    for u in range(1, users + 1):
        d = out / "revlogs" / f"user_id={u}"
        d.mkdir(parents=True, exist_ok=True)
        _simulate_user(rng, cards, reviews).to_parquet(d / "data.parquet", index=False)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--users", type=int, default=40)
    ap.add_argument("--cards", type=int, default=150)
    ap.add_argument("--reviews", type=int, default=10)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    print(write(a.out, a.users, a.cards, a.reviews, a.seed))
