# DearIvy

An AI-driven study companion for active learning: Pomodoro focus sessions, study cards that pop up after each sub-chapter, and FSRS + BKT adaptive review.
Final year project, Adaptive Learning & Knowledge Tracing Module.

- `frontend/`: React + TypeScript (Vite). The full IvyDesk client from Chapter 4.2 on sample data: Focus, Lecture, Review and Ambient modes, the fixed corner zones (menu, quote, music, dock, progress ring, Ivy hint), and the menu pages (Dashboard, Notes & cards, weekly report, Phone focus mode, Settings, Account). All data comes from `frontend/src/data/` until the FastAPI endpoints exist; Ivy's chat replies are canned in `chatApi.ts` until the chat module is connected.
- `backend/`: Python. Adaptive engines (FSRS, BKT, support levels, review queue). FastAPI and PostgreSQL arrive in Sprint 1.
- `ml/`: DearIvy's own recall-prediction model (a GRU memory model) and the experiment comparing it with SM-2, HLR, BKT and FSRS-6 on public review logs. See `ml/README.md`.

## Run

```bash
cd frontend && npm install && npm run dev      # open http://localhost:5173  (add ?fast for 30-second focus intervals)
```

DearIvy installs as an app (Chrome, Edge or Android: the menu shows **Install DearIvy**; Safari: Share > Add to Home Screen) and works offline after the first visit. Focus sounds are generated live in `src/audio/engine.ts`, so no audio files are bundled; students can also add their own music and background picture, which stay on their device.

URL shortcuts for demos and screenshots: `?mode=lecture|review|ambient`, `?page=dashboard|notes|reports|phone|settings|account`, `?fast`, `?nosplash`.

```bash
cd backend && pip install -r requirements.txt && python -m pytest -q
```
