<div align="center">

# 🎶 AVC Choir Portal

**The management platform of the St. Barnabas Amazing Voices Choir — members, attendance with self check-in, dues, music library, minutes and announcements, with a dashboard for every role.**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TanStack](https://img.shields.io/badge/TanStack-Start%20%2B%20Router-FF4154)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-built--in-003B57?logo=sqlite&logoColor=white)
![Tests](https://img.shields.io/badge/API%20tests-10%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/president-dashboard.jpg" alt="President dashboard" width="820">

</div>

---

## Features

| Role | What they can do |
|---|---|
| **Member** | Choose a voice section, follow attendance and dues, check in to rehearsal with a code, download scores and practice tracks, read announcements, ask **AVC Bot**. |
| **President** | Everything below, plus manage members and roles, statistics, and the full **audit log**. |
| **Secretary** | Upload meeting minutes and documents, record attendance and dues, post announcements. |
| **Custodian** | Manage the music library and voice notes, record payments with their receipts. |
| **Provost** | Open rehearsal sessions (check-in codes), take attendance, close a session (everyone missing is marked absent), import dues from CSV. |

**How dues work** — every fee is an entry in a ledger: an absence adds the absence fee, lateness the late fee
(in Turkish lira, configurable), a receipt records a payment. Correcting an attendance record replaces its fee, and
setting totals by hand writes dated adjustments, so the history is never lost. Members are notified of each change.

**AVC Bot** answers *“How much do I owe?”*, *“How is my attendance?”*, *“When is the next rehearsal?”*, *“Who is the
provost?”* from the choir's own data — it never invents a figure.

<p align="center"><img src="docs/members.jpg" alt="Members and roles" width="720"></p>

## Architecture

```
frontend/   React 19 · TanStack Start/Router · Tailwind · shadcn/ui · Recharts
   │  src/lib/api/client.ts   one HTTP client: bearer token, JSON or multipart, readable errors
   ▼
backend/    Node.js 22 · Express 5 · TypeScript · built-in SQLite (node:sqlite) · Zod · Multer
   ├── routes/auth.ts         register, login, sessions, profile, members & roles, birthdays
   ├── routes/attendance.ts   attendance, rehearsal sessions, self check-in
   ├── routes/library.ts      music, minutes, documents, voice notes, receipts (file uploads)
   ├── routes/admin.ts        dues ledger & CSV import, notifications, statistics, audit log
   └── routes/chatbot.ts      AVC Bot
```

**Security** — passwords hashed with bcrypt; opaque session tokens stored only as SHA-256 hashes and revoked on
logout; role checks on every endpoint; rate-limited login; uploads with random names, extension whitelist and size
limits; input validated with Zod; Helmet headers and a CORS allow-list.

## Getting started

```bash
# 1. API — http://localhost:4000
cd backend
npm install
cp .env.example .env
npm run seed -- <password-for-demo-accounts>   # 10 demo members, one per role (e.g. grace@avc.example = president)
npm run dev

# 2. Web app — in another terminal
cd frontend
npm install
npm run dev                                    # the Vite proxy forwards API calls to the backend
```

Set `VITE_DEMO_MODE=true` to run the frontend alone with mock data (that is how the static demo is deployed).

## API overview

| Area | Endpoints |
|---|---|
| Accounts | `POST /auth/register/` · `POST /auth/login/` · `GET /auth/me/` · `POST /auth/logout/` · `POST /auth/section/` · `PATCH /accounts/profile/` |
| Members | `GET /auth/users/?section=&q=` · `POST /auth/users/:id/role/` · `DELETE /auth/users/:id/` · `GET /auth/roles/` · `GET /birthdays/` |
| Attendance | `GET /choir/attendance/my/` · `GET /choir/attendance/` · `POST /choir/attendance/` · `POST /choir/sessions/` · `POST /choir/sessions/:id/close/` · `POST /choir/attendance/check-in/` |
| Dues | `GET /debts/my/` · `GET /debts/list/` · `POST /debts/user/:id/` · `POST /debts/bulk/` (CSV) · `GET/POST /receipts/` |
| Library | `GET/POST /music/` · `GET/DELETE /music/:id/` · `GET/POST /documents/meetings/` · `GET/POST /documents/general/` · `DELETE /documents/:id/` · `GET/POST /voice-notes/` |
| Communication | `GET /notifications/` · `POST /notifications/:id/read/` · `POST /notifications/announcements/` · `POST /api/chatbot/message/` |
| Admin | `GET /analytics/stats/` · `GET /audit-logs/` |

Errors always come back as `{ "detail": "…" }`, which the screens show as is.

## Tests

```bash
cd backend && npm test        # 10 end-to-end API tests: accounts, roles, fees, check-in, ledger, uploads, bot
```

## Author

**Christian Malonga** — [@christian1-malonga](https://github.com/christian1-malonga) · [MIT License](LICENSE)
