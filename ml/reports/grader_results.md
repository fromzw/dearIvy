# Answer grader results

Fine-tuned cross-encoder (from `cross-encoder/stsb-distilroberta-base`) trained on SemEval-2013 Task 7
(SciEntsBank and Beetle, CC BY 4.0): 8,174 training and 736 validation examples, 3 epochs on CPU.
Epoch 2 had the best validation macro-F1 (0.610, accuracy 0.671) and is the one kept.

Macro-F1 and accuracy on each test split (3-way: incorrect / partial / correct; 2-way: correct vs not).

| Test split | Grader | n | 3-way macro-F1 | 3-way acc | 2-way macro-F1 | 2-way acc |
|---|---|---|---|---|---|---|
| SciEntsBank/test_ua | Word overlap | 540 | 0.456 | 0.454 | 0.634 | 0.667 |
| SciEntsBank/test_ua | Embedding similarity | 540 | 0.462 | 0.487 | 0.645 | 0.650 |
| SciEntsBank/test_ua | Fine-tuned grader (ours) | 540 | **0.655** | **0.689** | **0.773** | **0.778** |
| SciEntsBank/test_uq | Word overlap | 733 | 0.492 | 0.499 | 0.683 | 0.697 |
| SciEntsBank/test_uq | Embedding similarity | 733 | 0.454 | 0.503 | 0.651 | 0.651 |
| SciEntsBank/test_uq | Fine-tuned grader (ours) | 733 | **0.520** | **0.568** | **0.694** | 0.696 |
| SciEntsBank/test_ud | Word overlap | 4562 | 0.474 | 0.488 | 0.681 | 0.694 |
| SciEntsBank/test_ud | Embedding similarity | 4562 | 0.449 | 0.489 | 0.647 | 0.647 |
| SciEntsBank/test_ud | Fine-tuned grader (ours) | 4562 | **0.531** | **0.564** | **0.689** | **0.698** |
| Beetle/test_ua | Word overlap | 439 | 0.534 | 0.569 | 0.698 | 0.699 |
| Beetle/test_ua | Embedding similarity | 439 | 0.516 | 0.547 | 0.696 | 0.699 |
| Beetle/test_ua | Fine-tuned grader (ours) | 439 | **0.714** | **0.743** | **0.834** | **0.836** |
| Beetle/test_uq | Word overlap | 819 | 0.438 | 0.464 | 0.630 | 0.635 |
| Beetle/test_uq | Embedding similarity | 819 | 0.437 | 0.454 | 0.616 | 0.626 |
| Beetle/test_uq | Fine-tuned grader (ours) | 819 | **0.601** | **0.648** | **0.746** | **0.753** |

## Reading

- The gain is largest on unseen answers to known questions (test_ua): about +0.19 to +0.20 macro-F1 on both datasets.
- On unseen questions and unseen domains (test_uq, test_ud) it is smaller but still ahead, at +0.03 to +0.16.
  For DearIvy, where card questions are new to the grader, this is the figure to expect.
- On 2-way correct-vs-not, the test_uq and test_ud gains on SciEntsBank are only about +0.01.

## Training time

| Epoch | Seconds | Val macro-F1 | Val acc |
|---|---|---|---|
| 1 | 990 | 0.549 | 0.637 |
| 2 | 1,172 | 0.610 | 0.671 |
| 3 | 1,094 | 0.590 | 0.651 |

The whole run, including downloads and test evaluation, took about 60 minutes on a MacBook Air CPU.

## Sanity check

`load_grader()` in the backend reports `trained`. For "What do plants make in photosynthesis?" with the
model answer "Glucose and oxygen": "they make sugar and oxygen" scores 0.784, and "carbon dioxide" scores 0.253.

## Model file

The saved model is 317 MB, over GitHub's file limit, so it is not committed. Put it in `backend/app/models/grader/`
(ignored by git). Without it the backend falls back to the word-overlap grader.
