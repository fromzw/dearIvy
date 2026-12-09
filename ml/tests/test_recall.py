from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest
import torch
from fsrs import Card, Rating, Scheduler

from recall import data, metrics, synthetic, train
from recall.models import BKT, FSRS6, HLR, SM2, Average, GRURecall


def _batch(ts, rs):
    return data.collate([(np.array(ts, dtype=np.float32), np.array(rs)) for ts, rs in zip(ts, rs)])


def test_sequences_skip_single_reviews_and_score_only_later_days():
    df = pd.DataFrame({"card_id": [1, 2, 1, 1], "day_offset": [0, 0, 0, 2],
                       "rating": [1, 3, 3, 3], "elapsed_days": [-1, -1, 0, 2]})
    seqs = data.card_sequences(df)
    assert len(seqs) == 1  # card 2 has a single review
    b = data.collate(seqs)
    assert b.t.tolist() == [[0.0, 0.0, 2.0]]
    assert b.mask.tolist() == [[False, False, True]]  # same-day review is history only


def test_fsrs6_matches_py_fsrs():
    ts, rs = [0, 0, 3, 1, 10, 0, 25], [1, 3, 3, 1, 3, 4, 2]
    sched = Scheduler(learning_steps=(), relearning_steps=(), enable_fuzzing=False)
    card, now, ref = Card(), datetime(2026, 1, 1, tzinfo=timezone.utc), []
    for i, (t, r) in enumerate(zip(ts, rs)):
        now += timedelta(days=t)
        if i:
            ref.append(sched.get_card_retrievability(card, now))
        card, _ = sched.review_card(card, Rating(r), now)
    b = _batch([ts], [rs])
    p = FSRS6()(b.t, b.r)[0, 1:].tolist()
    assert p == pytest.approx(np.clip(ref, 1e-4, 1 - 1e-4), abs=1e-3)


def test_bkt_matches_report_worked_example():
    # Section 4.8.4: from 0.30, one Good gives mastery 0.71; recall = L(1-S) + (1-L)G
    b = _batch([[0, 1]], [[3, 3]])
    p = BKT()(b.t, b.r)[0, 1].item()
    L = 0.27 / 0.41 + (1 - 0.27 / 0.41) * 0.15
    assert p == pytest.approx(L * 0.9 + (1 - L) * 0.2, abs=1e-4)


def test_sm2_is_ninety_percent_on_due_date():
    b = _batch([[0, 1, 6]], [[3, 3, 3]])
    p = SM2()(b.t, b.r)[0].tolist()
    assert p[1] == pytest.approx(0.9) and p[2] == pytest.approx(0.9)


@pytest.mark.parametrize("model", [Average(), HLR(), BKT(), FSRS6(), GRURecall(8), GRURecall(8, head="power"), GRURecall(8, head="free")])
def test_outputs_are_probabilities_and_causal(model):
    b = _batch([[0, 2, 5, 9], [0, 1, 0, 0]], [[3, 1, 3, 4], [2, 3, 0, 0]])
    p = model(b.t, b.r)
    assert p.shape == b.t.shape and bool(((p > 0) & (p < 1)).all())
    # changing a later review must not change earlier predictions
    r2 = b.r.clone()
    r2[0, 3] = 1
    p2 = model(b.t, r2)
    assert torch.allclose(p[0, :4], p2[0, :4])


@pytest.mark.parametrize("head", ["monotone", "power"])
def test_gru_interval_gives_target_retention(head):
    torch.manual_seed(0)
    m = GRURecall(8, head=head)
    b = _batch([[0, 3, 7]], [[3, 3, 3]])
    for target in (0.8, 0.9, 0.95):
        days = m.next_interval(b.t, b.r, target)
        if days.item() <= 0 or days.item() >= 36500:
            continue  # target outside what this random model can reach
        t = torch.cat([b.t, days.view(1, 1)], 1)
        r = torch.cat([b.r, torch.tensor([[3]])], 1)
        assert m(t, r)[0, -1].item() == pytest.approx(target, abs=1e-3)


def test_monotone_gru_recall_falls_with_time():
    torch.manual_seed(1)
    m = GRURecall(8)
    gaps = torch.tensor([[0.0, 1.0], [0.0, 10.0], [0.0, 100.0]])
    p = m(gaps, torch.tensor([[3, 3]] * 3))[:, 1]
    assert p[0] > p[1] > p[2]


def test_backend_numpy_model_matches_torch(tmp_path):
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
    from app.engines.recall_model import RecallModel
    from recall.export import export_json

    torch.manual_seed(2)
    m = GRURecall(16)
    m.set_calibration(1.3, -0.2)
    export_json(m, tmp_path / "m.json")
    rm = RecallModel.load(tmp_path / "m.json")
    ts, rs = [0, 0, 2, 5, 1], [1, 3, 3, 2, 4]
    for k in range(1, len(ts)):
        b = _batch([ts[: k + 1]], [rs[: k + 1]])
        want = m(b.t, b.r)[0, k].item()
        got = rm.recall(list(zip(ts[:k], rs[:k])), ts[k])
        assert got == pytest.approx(want, abs=1e-5)
    b = _batch([ts], [rs])
    assert rm.next_interval(list(zip(ts, rs)), 0.9) == pytest.approx(m.next_interval(b.t, b.r, 0.9).item(), rel=1e-4)


def test_metrics():
    y = np.array([1, 0, 1, 1])
    assert metrics.log_loss(y, np.full(4, 0.75)) == pytest.approx(-(3 * np.log(0.75) + np.log(0.25)) / 4)
    assert metrics.rmse_bins(y, np.full(4, 0.75)) == pytest.approx(0.0)
    assert metrics.auc(y, np.array([0.9, 0.1, 0.8, 0.7])) == 1.0


def test_end_to_end_on_synthetic_data(tmp_path):
    root = synthetic.write(tmp_path / "logs", users=10, cards=40, reviews=6, seed=1)
    out = tmp_path / "results"
    train.main(["--data", str(root), "--users", "10", "--out", str(out), "--epochs", "1",
                "--batch-size", "64", "--hidden", "8"])
    table = (out / "results.md").read_text()
    for name in ("SM-2", "HLR", "BKT (report parameters)", "FSRS-6 (fitted)", "GRU (ours)", "GRU, unconstrained"):
        assert name in table
    for f in ("gru_recall.pt", "gru_recall.json", "calibration.png", "per_user_log_loss.json"):
        assert (out / f).exists()
