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
as `[log(1 + gap), one-hot rating]`. From its hidden state a small head gives
two numbers `a` and `b > 0`, and recall after a gap of `t` days is

    p = sigmoid(a - b * log(1 + t))

so recall always falls as the gap grows, each card gets its own curve shape,
and the interval for a target retention `r` has a closed form,
`t = exp((a - logit r) / b) - 1`. After training, Platt scaling on the
validation students recalibrates the probabilities (it keeps both
properties). Two ablations are trained alongside: an FSRS-style power curve
with one shared decay (`GRU, power curve`) and an unconstrained head
(`GRU, unconstrained`).

The trained model is exported to JSON (`recall/export.py`) and run in the
backend with numpy only (`backend/app/engines/recall_model.py`,
`memory.py`), with FSRS-6 as the fallback when no model file is present.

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

Outputs in `--out`: `results.md` (table, with a Wilcoxon signed-rank test per
student against GRU (ours)), `metrics.json`, `per_user_log_loss.json`,
`calibration.png`, `gru_recall.pt` and `gru_recall.json` (the exported model),
`fsrs6_fitted_weights.json` and `train.log`. Combine runs on different splits
with `python -m recall.aggregate results_seed1 results_seed2 ... --out summary.md`.

# Answer grader

Students type their answer instead of rating themselves; the grader marks it
and `backend/app/engines/grading.py` turns the mark and the answer time into
Again / Hard / Good / Easy.

**Model** (`grader/`). A cross-encoder (default base:
`cross-encoder/stsb-distilroberta-base`) reads "question + model answer" and
the student's answer together and outputs incorrect / partial / correct. The
score is `P(correct) + 0.5 P(partial)`.

**Data.** SemEval-2013 Task 7 (SciEntsBank and Beetle, CC BY 4.0, Hugging
Face `nkazi/SciEntsBank`, `nkazi/Beetle`): about 8,900 graded student
answers. Validation holds out 10% of training questions whole.

**Baselines.** Word overlap (token F1 with the model answer) and
sentence-embedding similarity (all-MiniLM-L6-v2), each with two thresholds
tuned on the training set.

**Metrics.** 3-way and 2-way macro-F1 and accuracy on every test split. The
unseen-questions and unseen-domains splits matter most for DearIvy, where
every card is a new question.

```bash
python -m grader.train --out grader_results   # downloads the data and base models
```

Stronger training options: `--base microsoft/deberta-v3-base` (larger encoder),
`--augment 1` (each answer also paired with another student's correct answer as the
model answer, which doubles the training pairs), `--class-weights` (inverse class
frequency, so the rarer "partial" mark counts more), `--patience` (early stopping), and
`--benchmark` (times 30 steps and estimates an epoch, to choose between CPU and MPS).
On a 16 GB Apple-silicon Mac, DeBERTa-v3-base needs `--device mps --batch-size 4`.

Copy `grader_results/grader_model/*` into `backend/app/models/grader/` to use it.

# Line filter

DearIvy's own model for tidying notes (`linekeep/`). Text pulled out of a PDF brings filler with it: web
links, layout labels ("WORKED EXAMPLE", "Step or input Interpretation Result"), memory-aid questions
("Operation Can I use it?"), page numbers and slide furniture ("Any questions?", "Click to add text").
The line filter reads one line and gives the chance that it is filler.

**Model.** Logistic regression over hashed features of the line (`linekeep/features.py`): its words and
word pairs (digits folded to 0), the first and last three letters of each longer word in lines of three or
more words, how many common short words it has ("the", "is", "of"), its length, how it ends, how much of it
is capitals or digits, whether it trails off ("…") or is a numbered heading in title case ("4. Shopping Cart"),
and markers for links, email addresses, separators, a person's title (Dr, Prof, Encik),
a page reference ("p. 118") and a capitalised label followed by a question. A line is dropped only when the
model is at least 85% sure.

**Data.** Content lines from 24 subjects (`linekeep/content.py`), including short terms, formulas, lists of
acronyms, questions, lines with numbers, "Example:", "Step 1:" and "NOTE:" lines that look like filler but are
there to learn, lines of code and pseudocode, lead-ins that end in a colon, the steps of a lab, short settings
lines ("Opacity 0.5. Delay 200ms"), version and example lines, short instructions ("Delete this method") and
sentences split over several lines, and filler built from templates with random codes, numbers, names and links (`linekeep/filler.py`),
in fifteen kinds: memory-aid questions, layout labels, page furniture, links, course admin (office hours,
deadlines, labs), classroom prompts, faculty and course headers, credits and distribution notices, section
scaffolding (outline, learning outcomes), short links and quiz codes, online-class notices, greetings and
sign-offs, pointers to other parts of the course, placeholders and stray symbols, and staff contact details.

**Evaluation.** Leave-one-subject-out: trained on 23 subjects, tested on the 24th with fresh filler
(`python -m linekeep.train`, results in `reports/linekeep_results.md`). The final model is also checked
on `linekeep/unseen.py` and `linekeep/holdout.py`, filler and content lines written separately from the
templates and never trained on; the held-out set was written before the second round of tuning and never used to choose settings. The test filler comes from the
same templates, so filler recall is optimistic for kinds of filler they don't cover.

All of these sets were written for this project, and on their own they flattered the model: a version that did well
on them dropped more real content than the old model did. So the current version was also run over the body
text of six real lecture and lab decks (not committed, since the slides aren't ours) and the lines it would
drop were read one by one. It drops far fewer real content lines than the old model (19 against 72 of about 1,100,
and 11 of those 19 are lines of code that the app keeps anyway) and catches less filler there (23 against 42 of 71),
since it is only sure enough on the clearer cases.

**In the app.** The weights are exported to `frontend/src/lib/lineModel.weights.ts` and the same
features are computed in `frontend/src/lib/lineModel.ts` (checked against the trainer by
`frontend/tests/lineModel.test.ts`). It runs on the device, so it works offline and needs no AI allowance.
