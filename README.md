# DearIvy

An AI-driven study companion for active learning: Pomodoro focus sessions, study cards that pop up after each sub-chapter, and FSRS + BKT adaptive review.
Final year project, Adaptive Learning & Knowledge Tracing Module.

- `frontend/`: React + TypeScript (Vite). The full IvyDesk client from Chapter 4.2 on sample data: Focus, Lecture, Review and Ivy modes, the fixed corner zones (menu, quote, music, dock, progress ring, Ivy hint), and the menu pages (Dashboard, Notes & cards, weekly report, Phone focus mode, Settings, Account). All data comes from `frontend/src/data/` until the FastAPI endpoints exist; Ivy's chat replies are worked out on the device in `chatApi.ts` (simple rules plus a keyword search over the sample notes, slides and cards, with the source shown) until the chat module is connected.
- `backend/`: Python. Adaptive engines (FSRS, BKT, support levels, review queue). FastAPI and PostgreSQL arrive in Sprint 1.

## Run

```bash
cd frontend && npm install && npm run dev      # open http://localhost:5173  (add ?fast for 30-second focus intervals)
```

DearIvy installs as an app (Chrome, Edge or Android: the menu shows **Install DearIvy**; Safari: Share > Add to Home Screen) and works offline after the first visit. Focus sounds are generated live in `src/audio/engine.ts`, so no audio files are bundled; students can also add their own music and background picture, which stay on their device.

**Desktop app (Mac and Windows):** `frontend/src-tauri` wraps the same build in a native window with Tauri. GitHub Actions builds the installers on every pull request (as run artifacts) and publishes a release from `main`. To run it locally you need Rust: `cd frontend && npm run desktop`.

**Offline:** the desktop app bundles everything it needs, fonts included, so it runs without internet or any hosting.

**Accounts:** the app opens on a welcome screen to log in or sign up (name, username, email, birthday, password and an optional profile photo; log in with the username or the email). Learners under 18 confirm a parent or guardian's consent, and under 13 can't sign up. Until the FastAPI auth endpoints exist, accounts are kept in the browser (`src/data/authApi.ts`), with passwords salted and hashed with PBKDF2-SHA256; each function there matches a planned endpoint. The Account page edits the profile, changes the password, downloads the student's data, logs out, and deletes the account.

**Spotify:** under Account › Connections, students link their Spotify account (OAuth with PKCE, so no client secret) and pick one of their playlists to play in the music player, which uses Spotify's embed player and works with free accounts. The DearIvy Spotify app's Client ID is built in (`src/lib/spotifyAuth.ts`, overridable with `VITE_SPOTIFY_CLIENT_ID`). Its Redirect URIs in the [Spotify dashboard](https://developer.spotify.com/dashboard) must list every address DearIvy is opened from, such as `https://dearivy.site/` and, for local work, `http://127.0.0.1:5173/` (Spotify doesn't accept `localhost`). While the app is in development mode, each tester's Spotify email goes under **User Management** (up to 5 users), and the app owner needs Spotify Premium.

With Spotify Premium, picked playlists play full songs inside DearIvy (Web Playback SDK): the tab shows up in Spotify as a device called DearIvy, and the music bar plays, pauses, skips and pauses for breaks. Free accounts, and the desktop app, use Spotify's embed player instead. While a Spotify song plays in DearIvy, the Pulse background moves at that song's tempo. Spotify's audio can't be measured, so `src/lib/tempo.ts` looks the song up by name and artist in Deezer's public catalogue; if it has no BPM, DearIvy measures the tempo from Deezer's 30-second preview (onset detection and autocorrelation); if neither is available, it estimates from the artist's genres. The tempo matches the song, but the beat can drift slightly out of line. Pasting a playlist link in Settings still works without any of this.

**Your own notes:** under Notes & cards, students upload PDFs, Word (`.docx`) and PowerPoint (`.pptx`) files, pictures of handwritten or printed notes, and text or Markdown files (or drop them onto the panel). Files are read in the browser (`src/lib/extract.ts`): pdf.js for PDFs, the Office files are unzipped and their XML read, and pictures go through Tesseract OCR, whose engine and English language data ship with the app in `public/tessdata` so it works offline. The text is split into parts along the file's headings, study cards are drafted from definitions in it, and everything is kept per account in the browser's IndexedDB (`src/data/library.ts`) until the notes API exists. Uploaded notes can be read in Focus mode, slides (PowerPoint or slide-style PDFs) open in Lecture mode where highlighted words are explained from the student's own files, up to 20 drafted cards join the day's Review queue, and Ivy's chat searches them.

**Google Classroom:** under Account › Connections (or Notes & cards › From Google Classroom), students sign in with Google in a pop-up (Google Identity Services, token model, so no client secret), see their active classes and what was posted in each, and import attached Drive files. Google Docs and Slides are exported as Word and PowerPoint and read like an upload. Access is read-only: `classroom.courses.readonly`, `classroom.coursework.me.readonly`, `classroom.courseworkmaterials.readonly`, `classroom.announcements.readonly` and `drive.readonly`. It needs the Client ID of a *Web application* OAuth client in Google Cloud (the DearIvy one is built into `src/lib/googleClassroom.ts`; `VITE_GOOGLE_CLIENT_ID` overrides it), whose Authorised JavaScript origins list every address DearIvy is opened from, such as `https://dearivy.site` and `http://localhost:5173`. The Classroom and Drive APIs must be enabled in that project. While the consent screen is in testing, only the Google accounts listed as test users can connect (up to 100), and the sign-in lasts an hour before Google asks again.

URL shortcuts for demos and screenshots: `?mode=lecture|review|ivy`, `?page=dashboard|notes|reports|phone|settings|account`, `?fast`, `?nosplash`. Any of them also skips the welcome screen.

```bash
cd backend && pip install -r requirements.txt && python -m pytest -q
```
