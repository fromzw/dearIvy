"""Combine several training runs (e.g. different random splits) into one table.

    python -m recall.aggregate results_seed1 results_seed2 results_seed3 --out summary.md
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("runs", nargs="+")
    ap.add_argument("--out", default="summary.md")
    a = ap.parse_args(argv)
    runs = [json.loads((Path(r) / "metrics.json").read_text()) for r in a.runs]
    names = sorted(set.intersection(*(set(r) for r in runs)),
                   key=lambda n: np.mean([r[n]["log_loss"] for r in runs]))
    ms = lambda n, k: (np.mean([r[n][k] for r in runs]), np.std([r[n][k] for r in runs]))
    lines = [f"{len(runs)} runs (different random student splits). Mean ± standard deviation across runs.", "",
             "| Model | Log loss | RMSE (bins) | AUC | GRU (ours) better for | Wilcoxon p (each run) |",
             "|---|---|---|---|---|---|"]
    for n in names:
        cells = [f"{ms(n, k)[0]:.4f} ± {ms(n, k)[1]:.4f}" for k in ("log_loss", "rmse_bins", "auc")]
        wins = [r[n].get("gru_wins") for r in runs]
        tot = [r[n].get("users_compared") for r in runs]
        better = f"{sum(wins)}/{sum(tot)}" if None not in wins else ""
        ps = [r[n].get("wilcoxon_p") for r in runs]
        pcell = ", ".join("<0.001" if p < 0.001 else f"{p:.3f}" for p in ps if p is not None and p == p)
        lines.append(f"| {n} | {' | '.join(cells)} | {better} | {pcell} |")
    Path(a.out).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
