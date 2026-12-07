"""Export the trained GRU recall model to plain JSON, so the backend can run it
with numpy alone (backend/app/engines/recall_model.py)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch

from .models import GRURecall

FORMAT = "dearivy-gru-recall/1"


def export_json(model: GRURecall, path: str | Path) -> None:
    assert model.head_type == "monotone" and model.layers == 1, "the backend runs the one-layer monotone model"
    sd = {k: v.detach().cpu().tolist() for k, v in model.state_dict().items()}
    payload = {
        "format": FORMAT,
        "hidden": model.hidden,
        "gru": {"w_ih": sd["gru.weight_ih_l0"], "w_hh": sd["gru.weight_hh_l0"],
                "b_ih": sd["gru.bias_ih_l0"], "b_hh": sd["gru.bias_hh_l0"]},
        "head": {"w1": sd["head.0.weight"], "b1": sd["head.0.bias"],
                 "w2": sd["head.2.weight"], "b2": sd["head.2.bias"]},
        "calibration": {"scale": sd["calib"][0], "bias": sd["calib"][1]},
    }
    Path(path).write_text(json.dumps(payload))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("weights", help="gru_recall.pt from recall.train")
    ap.add_argument("out", help="JSON file to write")
    ap.add_argument("--hidden", type=int, default=32)
    a = ap.parse_args()
    m = GRURecall(a.hidden, head="monotone")
    m.load_state_dict(torch.load(a.weights, map_location="cpu"))
    export_json(m, a.out)
    print(a.out)
