# DearIvy backend: adaptive engines

Pure-Python engines from Chapter 4.8 of the FYP report (Leong Zhen Wei, Adaptive Learning & Knowledge Tracing Module).
They hold no database or web code, so FastAPI services can call them and they can be tested alone.

| File | Report section |
|---|---|
| `app/engines/bkt.py` | 4.8.4 Bayesian Knowledge Tracing (Table 4.14 parameters) |
| `app/engines/scheduler.py` | 4.8.3 FSRS scheduling, wrapping the official `fsrs` package (FSRS-6) |
| `app/engines/support.py` | 4.8.5 Support levels and difficulty tiers (Tables 3.8, 4.15) |
| `app/engines/queue.py` | 4.8.6 Review queue prioritisation |
| `app/engines/recall_model.py` | DearIvy's GRU recall model at run time (numpy only), trained in `ml/` |
| `app/engines/memory.py` | Next review date, recall now and topic mastery: GRU model when loaded, FSRS-6 otherwise |
| `app/engines/adaptive.py` | Topic mastery and support level after a rating, from the recall model by default, BKT selectable (`config.MASTERY`) |
| `app/models/gru_recall.json` | The trained recall model (see `ml/reports/final_results.md`) |
| `app/engines/grading.py` | System rating of typed answers: grader score and answer time to Again / Hard / Good / Easy, with student override |
| `app/engines/answer_grader.py` | Scores a typed answer 0-1: the trained grader in `app/models/grader` (needs `transformers`), word overlap otherwise |
| `app/engines/config.py` | All tunable parameters (NFR9) |

```bash
pip install -r requirements.txt
python -m pytest -q
```
