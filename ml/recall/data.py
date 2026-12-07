"""Loading review logs and turning them into padded per-card review sequences.

Input layout follows the anki-revlogs-10k dataset:
    <root>/revlogs/user_id=<id>/data.parquet
with columns card_id, day_offset, rating (1-4), state, duration,
elapsed_days (-1 for a new card) and elapsed_seconds.

Every model sees the same thing: for each card, the ordered list of
(elapsed_days, rating). The prediction target at review i (i >= 1) is
whether the card was recalled (rating > 1) given reviews 0..i-1 and the
gap elapsed_days[i]. As in the public FSRS benchmark, same-day reviews
(elapsed_days == 0) stay in the history but are not scored.
"""
from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import torch

MAX_LEN = 128  # reviews kept per card (the first MAX_LEN)


def list_users(root: str | Path) -> list[int]:
    root = Path(root) / "revlogs"
    users = []
    for p in root.glob("user_id=*"):
        if (p / "data.parquet").exists():
            users.append(int(p.name.split("=", 1)[1]))
    return sorted(users)


def load_user(root: str | Path, user_id: int) -> pd.DataFrame:
    path = Path(root) / "revlogs" / f"user_id={user_id}" / "data.parquet"
    df = pd.read_parquet(path, columns=["card_id", "day_offset", "rating", "elapsed_days"])
    df = df[df["rating"].between(1, 4)]
    return df.reset_index(drop=True)  # file order is review order within each card


def card_sequences(df: pd.DataFrame, max_len: int = MAX_LEN) -> list[tuple[np.ndarray, np.ndarray]]:
    """One (elapsed_days, ratings) pair of arrays per card with at least two reviews."""
    order = np.argsort(df["card_id"].to_numpy(), kind="stable")  # keeps review order within a card
    cards = df["card_id"].to_numpy()[order]
    t_all = df["elapsed_days"].to_numpy(dtype=np.float32)[order].clip(min=0)
    r_all = df["rating"].to_numpy(dtype=np.int64)[order]
    starts = np.flatnonzero(np.r_[True, cards[1:] != cards[:-1]])
    ends = np.r_[starts[1:], len(cards)]
    seqs = []
    for a, b in zip(starts, ends):
        if b - a < 2:
            continue
        b = min(b, a + max_len)
        t = t_all[a:b].copy()
        t[0] = 0.0
        seqs.append((t, r_all[a:b].copy()))
    return seqs


@dataclass
class Batch:
    t: torch.Tensor       # [B, T] float, days since the previous review (0 at index 0)
    r: torch.Tensor       # [B, T] long, ratings 1-4, 0 for padding
    y: torch.Tensor       # [B, T] float, 1 if recalled
    mask: torch.Tensor    # [B, T] bool, reviews that are scored

    def to(self, device: str | torch.device) -> "Batch":
        return Batch(self.t.to(device), self.r.to(device), self.y.to(device), self.mask.to(device))


def collate(seqs: list[tuple[np.ndarray, np.ndarray]]) -> Batch:
    T = max(len(s[0]) for s in seqs)
    B = len(seqs)
    t = torch.zeros(B, T)
    r = torch.zeros(B, T, dtype=torch.long)
    for i, (ti, ri) in enumerate(seqs):
        t[i, : len(ti)] = torch.tensor(ti)
        r[i, : len(ri)] = torch.tensor(ri)
    y = (r > 1).float()
    mask = (r > 0) & (t >= 1)
    mask[:, 0] = False
    return Batch(t, r, y, mask)


def batches(seqs, batch_size: int = 512, shuffle: bool = False, seed: int = 0):
    """Length-bucketed batches, so little time is spent on padding."""
    order = sorted(range(len(seqs)), key=lambda i: len(seqs[i][0]))
    chunks = [order[i : i + batch_size] for i in range(0, len(order), batch_size)]
    if shuffle:
        random.Random(seed).shuffle(chunks)
    for idx in chunks:
        yield collate([seqs[i] for i in idx])


def split_users(users: list[int], test_fraction: float = 0.2, seed: int = 42) -> tuple[list[int], list[int]]:
    users = list(users)
    random.Random(seed).shuffle(users)
    n_test = max(1, int(round(len(users) * test_fraction)))
    return sorted(users[n_test:]), sorted(users[:n_test])
