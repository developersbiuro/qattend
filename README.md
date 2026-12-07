# QAttend — Smart Attendance System

A lecture-wise smart attendance system for **Government Graduate College Samanabad, Faisalabad**.
Students and teachers register once, every registered person gets a **personal QR ID card**, and
attendance is marked by **scanning that QR** in class. All data is saved **department-wise,
session-wise, shift-wise and subject-wise**.

**Stack (PaaS-based):** React.js + Vite (frontend) • Node.js + Express (backend) •
MongoDB Atlas (database, optional in demo mode) • hosted on Vercel (Platform as a Service).

---

## How attendance works

- A **class** = Department + Session + Shift. A class has **several lectures per day**.
- Each **lecture** = one Subject + the Teacher who teaches it.
- A teacher is **not** tied to one department or shift — one teacher takes 2–7 lectures a day
  across different departments, sessions, shifts and subjects (even 2 lectures of the same class).
- The teacher selects **Department + Session + Shift + Subject** in the Scanner Console, then
  scans students' QR cards (live camera, photo scan, or manual roster) — the scan marks
  attendance automatically for that lecture only.

## Portals

- **Super Admin** (Super Admin ID + password): full control over the whole college — not tied
  to any department, session or shift. Sees every department, student, lecture and report,
  manages teachers (add via Register, **reset a teacher's password**, remove a teacher),
  approves/rejects leaves, and can **reset the demo data** back to the original seed.
- **Teacher Portal** (Teacher ID + password): Dashboard with department/subject summaries,
  Registration (students, teachers, subjects — Department & Session are dropdowns with an
  "Other" option; a teacher's password is set at registration), printable QR ID cards,
  Scanner Console, Reports (daily register, per-lecture view, defaulters below 75%,
  today's absent list with WhatsApp alert links, CSV export), Leave approve/reject.
  A teacher can also **remove a student** (Register tab → Registered Students) — for a student
  who left the college or was registered by mistake; his QR card and all his attendance
  records are deleted with him. The Super Admin can remove students the same way.
- **Student Portal** (College Roll No + GC Roll No, no password — view only): own QR ID card
  with a **Print button** (the printed card carries the full college name at the top),
  overall and per-subject attendance %, today's lectures, calendar + lecture-by-lecture
  history, leave application form.

## Leave applications (international standard format)

Every leave application follows the general standard format of a formal application:
Applicant Name, Roll/ID (College Roll + GC Roll), Department, Session, Shift,
**Leave Type** (Sick Leave / Casual Leave / Emergency Leave / Other), From Date, To Date,
**Total Days** (auto-calculated), Reason, Contact Number during leave, Date of Application,
and **Status** (Pending / Approved / Rejected) with the **approver's name**. Teachers and the
Super Admin see each application in this full letter layout, not a one-line row.

## Project structure

```
qattend-repo/
├── client/            React + Vite frontend
│   └── src/
│       ├── App.jsx            login gate + portal switch
│       ├── api.js             API helpers, dropdown lists, QR text, CSV export
│       └── components/
│           ├── Login.jsx          teacher / student / super admin login
│           ├── TeacherPortal.jsx  dashboard, register, QR cards, scanner, reports, leaves
│           ├── AdminPortal.jsx    super admin: everything + teacher management + demo reset
│           ├── StudentPortal.jsx  card, %, today's lectures, calendar, history, leave form
│           └── QrCard.jsx         college-style ID card with real QR code
└── server/            Express API
    └── src/
        ├── index.js   all API routes (auth, registration, lectures, reports, leaves)
        ├── store.js   in-memory demo store, or MongoDB Atlas when MONGO_URI is set
        └── seed.js    demo data: 3 teachers, 8 students, ~13 days of lecture-wise history
```

## Setup & run

### 1) Server (API, port 5000)

```bash
cd server
npm install
npm start
```

### 2) Client (web app, port 5173)

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173** — the dev server proxies `/api` to the Express server.

### 3) Database (optional)

Without any configuration the server runs in **demo mode** with in-memory seed data —
it works out of the box, and data resets when the server restarts.

For a permanent database, copy `.env.example` to `server/.env` and set your
MongoDB Atlas connection string:

```
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/qattend?retryWrites=true&w=majority
```

With `MONGO_URI` set, the server loads data from Atlas (seeding it on first run) and
persists every change. If the connection fails, it falls back to demo mode automatically.

## Demo logins

| Portal  | Login | Details |
| ------- | ----- | ------- |
| Super Admin | Super Admin ID + password | **admin / Admin#123** |
| Teacher | Teacher ID + password | **T-101 / Ayesha#101** (Prof. Ayesha Khan — teaches 6 lectures across IT/CS/SE, Morning & Evening) • T-102 / Bilal#102 • T-103 / Fatima#103 |
| Student | College Roll No + GC Roll No (no password) | **232838 + 113536** (Muhammad Abdullah, IT, 2023-2027, Evening) |

## Notes

- Live camera scanning needs HTTPS (or localhost) and camera permission — on a phone,
  use the hosted page in Chrome. Photo Scan works everywhere.
- The QR on each ID card contains the student's complete data as text
  (name, both roll numbers, phone, department, session, shift), so a scan works
  even before the roster loads.
- Attendance percentage = (Present + approved Leave) ÷ total marked lectures × 100.
  Students below **75%** appear in the Defaulters list (Warning / Critical).
