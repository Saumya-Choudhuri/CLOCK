# Zoned

Zoned is an Apple-inspired focus workspace combining a live digital clock, focus timer with session notes, daily timetable with reminders, direct Google Calendar sync, and Screen Time-style focus insights.

## Features

- **Focus Stage** — Live clock (`12h` / `24h`, four typographic styles, light & dark themes, Zen mode), precision focus timer, and per-task session notes.
- **Schedule & Reminders** — Daily timetable with 10-minute pre-session reminder banners, chime alerts, snooze, and one-tap focus launch.
- **Google Calendar Sync** — Uses Firebase Google Sign-In with the `https://www.googleapis.com/auth/calendar.events` OAuth scope so reminders sync directly to the signed-in Google account's primary calendar.
- **Insights & Reports** — Weekly, monthly, and all-time focus metrics with PDF and Word (`.docx`) report exports.
- **Guided Onboarding** — First-visit welcome sheet and interactive section-by-section spotlight tour (`?` in the top bar).
- **Hardened Razorpay Checkout** — Server-only secret enforcement, UID validation, timing-safe HMAC-SHA256 verification, and mandatory server-to-server payment status/amount checks.

## Local Setup

```bash
cd my-clock
cp .env.example .env.local
npm install
npm run dev
```

Fill `.env.local` using [`my-clock/.env.example`](my-clock/.env.example):

1. **Firebase (`NEXT_PUBLIC_FIREBASE_*`)**: Web app config from Firebase Console. Restrict the browser API key to your production domain(s) (e.g., `zoneds.works` and `localhost`) in Google Cloud Console → **APIs & Services → Credentials**.
2. **Google Calendar Sync**: Enable the **Google Calendar API** in the same Google Cloud project and add `https://www.googleapis.com/auth/calendar.events` to the OAuth consent screen scopes.
3. **Razorpay (`NEXT_PUBLIC_RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`)**: Keep `RAZORPAY_KEY_SECRET` strictly server-only (never prefix it with `NEXT_PUBLIC_`, and never commit `.env.local`).
