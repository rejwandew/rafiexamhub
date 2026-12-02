# ShieldExam — Anti-Theft Proctored Quiz Platform

A React + TypeScript + Vite examination portal backed by **Google Firebase Realtime Database**, featuring strict anti-theft proctoring, fullscreen enforcement, Submit-Once locking, and a Teacher JSON Quiz Studio.

## Features

### Student Exam Portal
- **Mandatory Fullscreen Mode**: Questions are only unlocked after entering browser fullscreen (`requestFullscreen`).
- **Auto-Submit on Fullscreen Exit**: Exiting fullscreen (`Esc` or exit button) immediately submits current answers to Firebase Realtime Database.
- **No Window / Tab Switching**: Listening on `visibilitychange` and `window.blur` blacks out the screen and triggers automatic submission (configurable per quiz, enabled by default).
- **Anti-Screenshot & Anti-Copy Controls**:
  - Intercepts `PrintScreen`, `Ctrl/Cmd+Shift+S`, `Cmd+Shift+3/4/5`, DevTools (`F12`, `Ctrl/Cmd+Shift+I/J/C`), `Ctrl/Cmd+P/S/U/C/X/V/A`, right-click context menu, drag, and text selection.
  - Clears clipboard text on screenshot key triggers and displays an instant blackout privacy shield.
  - `@media print` hides the entire page if print/PDF capture is attempted.
  - Renders a repeating student identity watermark across the exam canvas.
  - *(Note: Web browsers cannot intercept OS/hardware screenshots outside the browser sandbox, so clipboard overwrite, privacy shield, auto-submit on shortcuts, and student watermarking work together as defense-in-depth.)*
- **Submit-Once Enforcement**:
  - Enforced atomically using `runTransaction` on `attempts/{quizId}/{studentKey}` and `submissions/{quizId}/{studentKey}` in Firebase Realtime Database, backed by recommended `database.rules.json` rules (`!data.exists()`).
- **Post-Submission Quiz Review**: Students can review each question, their selected answer, the correct answer, marks earned, and any explanation after submitting. Review details are saved with the submission so they remain available from the Student Hub.

### Teacher / Admin Studio
- **Passcode Protected** (default passcode: `admin123`, configurable via `VITE_ADMIN_PASSCODE`).
- **JSON Quiz Importer & Editor**:
  - Upload or paste quiz JSON (see `sample-quiz.json`), click **Apply JSON** to load it into the editor, or use **Clear** to empty the JSON text area.
  - Download a template and configure **Subject**, **Quiz Title**, **Timer (minutes & seconds)**, **Access Code**, and **individual marks for each question** (or bulk-apply uniform marks).
- **Live Results & Proctoring Monitor**:
  - Real-time stream of student scores, time taken, submission trigger (`manual_submit`, `timer_expired`, `fullscreen_exit`, `window_switch`, `screenshot_attempt`), and logged violations.
  - Export results to CSV or reset an individual student's Submit-Once lock if needed.

## Running Locally

```bash
npm install
npm run dev
```

## Firebase Realtime Database Setup

Your Firebase web config is preconfigured in `src/lib/firebase.ts` (`projectId: "anti-theft-exam"`).

1. In the **Firebase Console** (`anti-theft-exam`), open **Build → Realtime Database** and create a database if not already created.
2. Copy the database URL (e.g. `https://anti-theft-exam-default-rtdb.firebaseio.com` or your regional `.firebasedatabase.app` URL). If your database is in a non-default region, either:
   - Set `VITE_FIREBASE_DATABASE_URL` in `.env`, **or**
   - Paste it directly in the **Teacher / Admin Studio → Firebase RTDB** tab.
3. Apply the security rules from `database.rules.json` in **Realtime Database → Rules** to enforce server-side Submit-Once protection.
