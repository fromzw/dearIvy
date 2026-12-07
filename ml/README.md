# Recall model

DearIvy's own recall-prediction model, and the experiment that compares it with
the scheduling and knowledge-tracing models from the literature.

**Task.** Given a card's past reviews (days between reviews and the rating
Again / Hard / Good / Easy), predict the probability that the student recalls
the card after a gap of `t` days. One prediction drives both parts of the
module: the next review date is the gap at which predicted recall falls to the
target retention (90%), and a topic's mastery is the average predicted recall
of its cards.

**Model** (`recall/models.py`, `GRURecall`). A one-layer GRU reads each review
as `[log(1 + gap), one-hot rating]`. Its hidden state is mapped to a memory
stability `S` in days, and recall follows a power forgetting curve with a
learned decay `d`:

    p = (1 + f * t / S) ** (-d),   f = 0.9 ** (-1/d) - 1

so `S` is the gap at which recall is 90%, and the interval for any target
retention has a closed form. The curve keeps predictions monotone in time and
the stability readable, unlike a network that outputs `p` directly (kept as
the ablation `GRU, no curve`).

**Baselines.** Constant average (AVG), SM-2, half-life regression (HLR,
Settles & Meeder 2016), BKT per card with the report's parameters and fitted,
and FSRS-6 with default and fitted weights. The FSRS-6 implementation is
checked against py-fsrs in `tests/test_recall.py`.

**Data.** [anki-revlogs-10k](https://huggingface.co/datasets/open-spaced-repetition/anki-revlogs-10k)
(real review logs from 10,000 Anki users). Students are split 70 / 10 / 20 into
train, validation and test, so all scores are on unseen students. As in the
FSRS benchmark, same-day reviews are used as history but not scored.

**Metrics.** Log loss (main), RMSE over bins of predicted recall
(calibration), AUC (discrimination), and the share of test students for whom
the GRU has lower log loss than each baseline.

## Run

Real data: open `notebooks/train_recall_model.ipynb` in Google Colab.

Locally:

```bash
pip install -r requirements.txt fsrs==6.3.4
python -m pytest -q tests
python -m recall.synthetic --out /tmp/synth --users 60 --cards 200 --reviews 12
python -m recall.train --data /tmp/synth --users 60 --out results --epochs 15 --batch-size 128
```

The synthetic logs come from simulated students whose memory follows FSRS-6,
so on them FSRS-6 is close to the true model; they only check that the
pipeline works.

Outputs in `--out`: `results.md` (table), `metrics.json`, `calibration.png`,
`gru_recall.pt` (model weights), `fsrs6_fitted_weights.json` and `train.log`.
