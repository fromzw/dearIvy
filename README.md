# DearIvy

An AI-driven study companion for active learning: Pomodoro focus sessions, study cards that pop up after each sub-chapter, and FSRS + BKT adaptive review.
Final year project, Adaptive Learning & Knowledge Tracing Module.

- `frontend/`: React + TypeScript (Vite). Focus mode prototype with the glass design from Chapter 4.2.
- `backend/`: Python. Adaptive engines (FSRS, BKT, support levels, review queue). FastAPI and PostgreSQL arrive in Sprint 1.

## Run

```bash
cd frontend && npm install && npm run dev      # open http://localhost:5173  (add ?fast for 30-second focus intervals)
cd backend && pip install -r requirements.txt && python -m pytest -q
```
