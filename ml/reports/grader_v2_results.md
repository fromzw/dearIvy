# Answer grader v2 results

Second, stronger training run of the answer grader, compared with v1 (`grader_results.md`).

## What was run

Final v2 run (Apple M5, 16 GB, MPS):

```bash
python -m grader.train --out grader_v2 --augment 1 --class-weights --epochs 5 --patience 2 \
    --skip-baselines --device mps
```

- Base model: `cross-encoder/stsb-distilroberta-base` (same as v1), loaded in float32.
- Answer augmentation doubled the training set: 8,174 -> 16,348 pairs (736 validation examples).
- Class weights: incorrect 0.99, partial 1.30, correct 0.82.
- Total run time about 50 minutes, including the test evaluation.

v1 for comparison: same base, no augmentation, no class weights, batch 16, 3 epochs on CPU.

## Speed check (30 timed steps each, augmented data)

| Base model | Device | Batch | Time per step | Estimate per epoch |
|---|---|---|---|---|
| microsoft/deberta-v3-base | MPS | 16 | 0.68 s | about 12 min (1,022 steps) |
| cross-encoder/stsb-distilroberta-base | MPS | 16 | 0.36 s | about 6 min (1,022 steps) |
| microsoft/deberta-v3-base | CPU | 16 | over 26 s (30 steps not finished in 13 min) | over 7 h |
| microsoft/deberta-v3-base | MPS, float32 | 8 | 1.13 s | about 38 min (2,044 steps) |
| microsoft/deberta-v3-base | MPS, float32 | 4 | 0.52 s | about 35 min (4,087 steps) |

The first three rows ran before the float32 fix, while the DeBERTa checkpoint was still loading in
float16. In float32, DeBERTa-v3-base ran out of GPU memory at batch 16 and 8, so it was trained at batch 4.

## DeBERTa-v3-base attempt (stopped)

`--base microsoft/deberta-v3-base --augment 1 --class-weights --epochs 5 --patience 2 --batch-size 4 --device mps`

| Epoch | Validation macro-F1 | Validation accuracy | Elapsed |
|---|---|---|---|
| 1 | 0.6698 | 0.6861 | 53 min |
| 2 | 0.6553 | 0.7174 | 157 min |
| 3 | not finished after more than 7 hours | | |

The model, its optimiser state and a copy of the best weights did not fit in 16 GB of unified memory.
The Mac swapped about 8 GB to disk and training almost stopped, so the run was stopped and no DeBERTa
model was kept. Its epoch-1 validation macro-F1 (0.670) is the best seen so far (v1: 0.610, v2: 0.640),
so DeBERTa is worth training on a machine with a larger GPU.

## v2 training log

| Epoch | Validation macro-F1 | Validation accuracy | Elapsed |
|---|---|---|---|
| 1 | 0.5959 | 0.6698 | 486 s |
| 2 | 0.6186 | 0.6793 | 1085 s |
| 3 | **0.6403** | 0.6712 | 1714 s |
| 4 | 0.6192 | 0.6726 | 2324 s |
| 5 | 0.6284 | 0.6821 | 2936 s |

Epoch 3 was kept. v1's best validation macro-F1 was 0.6095 (accuracy 0.6712).

## Test results: v1 vs v2

| Test split | n | 3-way macro-F1 v1 | v2 | 3-way acc v1 | v2 | 2-way macro-F1 v1 | v2 |
|---|---|---|---|---|---|---|---|
| SciEntsBank/test_ua | 540 | 0.655 | 0.655 | 0.689 | 0.665 | 0.773 | 0.762 |
| SciEntsBank/test_uq | 733 | 0.520 | 0.519 | 0.568 | 0.531 | 0.694 | 0.668 |
| SciEntsBank/test_ud | 4562 | **0.531** | 0.482 | **0.564** | 0.482 | **0.689** | 0.620 |
| Beetle/test_ua | 439 | 0.714 | **0.764** | 0.743 | **0.777** | 0.834 | **0.875** |
| Beetle/test_uq | 819 | 0.601 | **0.632** | 0.648 | **0.662** | 0.746 | 0.750 |

Mean 3-way macro-F1 over the unseen-question and unseen-domain splits (SciEntsBank test_uq and
test_ud, Beetle test_uq): **v1 0.551, v2 0.544.** On the three Beetle and SciEntsBank answer splits
(test_ua) and Beetle test_uq, v2 is better or equal. On SciEntsBank test_ud, the largest split
(unseen science domains), it is clearly worse.

## Reading

- Augmentation and class weights help on questions close to the training data (Beetle +0.05 on
  test_ua, +0.03 on test_uq), but they make the model fit the training domains more closely and lose
  about 0.05 on unseen domains.
- For DearIvy, students write answers to their own notes, which are new questions in new topics, so
  the unseen-question and unseen-domain splits matter most. By that measure, v1 stays.

## What the backend uses

The backend still uses **v1** (`backend/app/models/grader/`, not in git). v2 is kept on the training
machine only in `ml/grader_v2/grader_model/`. Both models are 317 MB, which is over GitHub's 100 MB
file limit, so neither is committed.
