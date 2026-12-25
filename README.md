# RebarFlow — Rebar Detailing Employee Attendance & Productivity Management System

Enterprise web application built with **React 19, Vite, TypeScript, Tailwind CSS 4, Recharts, Lucide React, and Supabase (PostgreSQL + Auth + RLS)**.

## Key Features

- **Role-Based Access Control (Admin & Employee)** enforced in both UI routing and Supabase PostgreSQL Row Level Security (RLS).
- **Attendance Management (`Asia/Kolkata` IST)**:
  - Check-in / Check-out with automatic IST timestamping.
  - Duplicate check-in prevention (`UNIQUE (employee_id, work_date)`).
  - Break time management, late arrival detection, and early departure tracking.
- **Rebar Detailing Production Management (Metric Tons)**:
  - Employees can submit multiple production entries per day across different assigned projects.
  - Work categories: `Beam`, `Column`, `Slab`, `Footing`, `Staircase`, `Other`.
  - All submissions start as `PENDING`.
  - Employees can correct and resubmit `REJECTED` entries with automatic revision tracking (`revision_number`).
  - Approved entries are locked against silent edits.
- **Admin Production Approval Queue**:
  - Approve or reject with mandatory rejection reason.
  - Immutable `production_approvals` and `audit_logs` trail.
- **Accurate Productivity Calculation**:
  - `Productivity per hour = Total approved tons / Actual working hours`
  - Working hours are deduplicated per `(employee_id, work_date)` so working on multiple projects in a single day **never double-counts working hours**.
  - Pending and rejected tons are excluded from official approved totals.
- **Reports & Exports**:
  - 8 built-in reports (Daily/Monthly Attendance, Employee/Project Production, Daily/Monthly Tons, Productivity per Hour, Pending Approvals) with **Excel (.xlsx)** and **PDF (.pdf)** export.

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

## Connecting Supabase (Production Backend)

1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the entire contents of [`supabase/schema.sql`](./supabase/schema.sql). This creates:
   - `profiles`, `employees`, `projects`, `employee_projects`, `attendance`, `production_entries`, `production_approvals`, `leave_requests`, `audit_logs`
   - Indexes, constraints, triggers (`guard_production_entry_update`), and Row Level Security (RLS) policies.
3. Copy `.env.example` to `.env` and set your project URL and **anon** key (never put `service_role` in frontend code):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
4. Create users in **Supabase Authentication > Users** and insert matching rows in `public.profiles` (with `role = 'admin'` or `'employee'`) and `public.employees` (linked via `profile_id`).
5. Restart `npm run dev` — the top bar will display **Supabase Connected**.
