# Falah — Rebar Detailing Employee Attendance & Productivity Management System

Enterprise web application built with **React 19, Vite, TypeScript, Tailwind CSS 4, Recharts, Lucide React, and Firebase (Authentication + Cloud Firestore + Hosting)**.

## Key Features

- **Role-Based Access Control (Admin & Employee)** enforced in UI routing, Cloud Firestore queries, and [`firestore.rules`](./firestore.rules).
- **Attendance Management (`Asia/Kolkata` IST)**:
  - Check-in / Check-out with automatic IST timestamping.
  - Duplicate check-in prevention (`attendance/{employee_id}__{work_date}`).
  - Break time management, late arrival detection, and early departure tracking.
- **Rebar Detailing Production Management (Metric Tons)**:
  - Employees can submit multiple production entries per day across assigned projects.
  - Work categories: `Beam`, `Column`, `Slab`, `Footing`, `Staircase`, `Other`.
  - All submissions start as `PENDING`.
  - Employees can correct and resubmit `REJECTED` entries with automatic revision tracking (`revision_number`).
  - Approved entries are locked against silent edits.
- **Admin Production Approval Queue & Immutable Audit Trail**:
  - Approve or reject with mandatory rejection reason.
  - Immutable `production_approvals` and `audit_logs` history.
- **Accurate Productivity Calculation**:
  - `Productivity per hour = Total approved tons / Actual working hours`
  - Working hours are deduplicated per `(employee_id, work_date)` so working on multiple projects in one day never double-counts hours.
  - Pending and rejected tons are excluded from official approved totals and team rankings.
- **Team Productivity Leaderboard**:
  - Reads non-PII `team_roster` and approved production totals only — personal HR details and attendance records remain isolated.
- **Reports & Exports**:
  - 8 built-in reports with **Excel (.xlsx)** and **PDF (.pdf)** export.

---

## Quick Start (Local Development)

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Start the development server**:
   ```bash
   npm run dev
   ```
   If `.env` is not configured, the app automatically runs in **Demo Mode (Local Storage)** with pre-seeded rebar detailing data and one-click Admin (`admin@rebarflow.in`) / Employee (`arjun.mehta@rebarflow.in`) sign-in buttons.

---

## Firebase Setup & Deployment (`falah-fea`)

1. Copy `.env.example` to `.env` and populate your Firebase Web App credentials (`VITE_FIREBASE_*`).
2. Ensure **Email/Password** authentication is enabled in Firebase Console → Authentication → Sign-in method.
3. Deploy Firestore Security Rules and Composite Indexes:
   ```bash
   npx -y firebase-tools@latest deploy --only firestore
   ```
4. Build and deploy to Firebase Hosting:
   ```bash
   npm run build
   npx -y firebase-tools@latest deploy --only hosting
   ```
5. Open the app login screen and select **First-time admin setup** to create your initial Workspace Administrator account (`system/meta` locks bootstrap after the first admin is created). Admins can then add employee accounts directly in **Employees**.
