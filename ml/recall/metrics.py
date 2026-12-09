"""Evaluation metrics for recall prediction."""
from __future__ import annotations

import numpy as np
from sklearn.metrics import roc_auc_score


def log_loss(y: np.ndarray, p: np.ndarray) -> float:
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def rmse_bins(y: np.ndarray, p: np.ndarray, n_bins: int = 20) -> float:
    """Calibration error: reviews are grouped into equal-width bins of predicted
    recall, and the RMSE between mean predicted and mean observed recall is
    taken over bins, weighted by bin size. (A simpler binning than the FSRS
    benchmark's, which bins by interval, review count and lapses.)"""
    idx = np.minimum((p * n_bins).astype(int), n_bins - 1)
    n = np.bincount(idx, minlength=n_bins)
    sp = np.bincount(idx, weights=p, minlength=n_bins)
    sy = np.bincount(idx, weights=y, minlength=n_bins)
    keep = n > 0
    err = (sp[keep] - sy[keep]) / n[keep]
    return float(np.sqrt(np.sum(n[keep] * err ** 2) / np.sum(n[keep])))


def auc(y: np.ndarray, p: np.ndarray) -> float:
    if len(np.unique(y)) < 2:
        return float("nan")
    return float(roc_auc_score(y, p))


def calibration_curve(y: np.ndarray, p: np.ndarray, n_bins: int = 20):
    idx = np.minimum((p * n_bins).astype(int), n_bins - 1)
    n = np.bincount(idx, minlength=n_bins)
    sp = np.bincount(idx, weights=p, minlength=n_bins)
    sy = np.bincount(idx, weights=y, minlength=n_bins)
    keep = n > 0
    return sp[keep] / n[keep], sy[keep] / n[keep], n[keep]


def summary(y: np.ndarray, p: np.ndarray) -> dict:
    return {"log_loss": log_loss(y, p), "rmse_bins": rmse_bins(y, p), "auc": auc(y, p),
            "reviews": int(len(y)), "observed_recall": float(np.mean(y)) if len(y) else float("nan")}


def wilcoxon_p(a: np.ndarray, b: np.ndarray) -> float:
    """Two-sided Wilcoxon signed-rank test on paired per-student log losses."""
    from scipy.stats import wilcoxon
    if len(a) < 2 or np.allclose(a, b):
        return float("nan")
    return float(wilcoxon(a, b).pvalue)
