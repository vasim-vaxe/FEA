-- ============================================================================
-- RebarFlow: Rebar Detailing Employee Attendance & Productivity Management System
-- Complete PostgreSQL Schema, Indexes, Constraints, Functions & RLS Policies
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS & TYPES
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'employee');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE account_status AS ENUM ('active', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE project_status AS ENUM ('active', 'on_hold', 'completed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE work_category AS ENUM ('Beam', 'Column', 'Slab', 'Footing', 'Staircase', 'Other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE production_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE leave_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 profiles (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'employee',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 employees
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT 'Rebar Detailer',
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  shift_start_time TIME NOT NULL DEFAULT '09:00:00',
  shift_end_time TIME NOT NULL DEFAULT '18:00:00',
  status account_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.3 projects
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  client_name TEXT NOT NULL,
  location TEXT,
  description TEXT,
  estimated_tons NUMERIC(10, 3) NOT NULL DEFAULT 0 CHECK (estimated_tons >= 0),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  status project_status NOT NULL DEFAULT 'active',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.4 employee_projects (many-to-many assignment)
CREATE TABLE IF NOT EXISTS public.employee_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (employee_id, project_id)
);

-- 2.5 attendance (one record per employee per work_date in Asia/Kolkata)
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  check_in_at TIMESTAMPTZ NOT NULL,
  check_out_at TIMESTAMPTZ,
  break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0 AND break_minutes <= 480),
  total_working_minutes INTEGER GENERATED ALWAYS AS (
    CASE
      WHEN check_out_at IS NOT NULL THEN
        GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (check_out_at - check_in_at)) / 60)::INTEGER - break_minutes)
      ELSE 0
    END
  ) STORED,
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  is_early_departure BOOLEAN NOT NULL DEFAULT FALSE,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0 CHECK (early_departure_minutes >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, work_date),
  CONSTRAINT chk_checkout_after_checkin CHECK (check_out_at IS NULL OR check_out_at > check_in_at)
);

-- 2.6 production_entries
CREATE TABLE IF NOT EXISTS public.production_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  work_date DATE NOT NULL,
  tons_completed NUMERIC(10, 3) NOT NULL CHECK (tons_completed > 0 AND tons_completed <= 500),
  category work_category NOT NULL,
  description TEXT NOT NULL,
  attachment_url TEXT,
  attachment_name TEXT,
  status production_status NOT NULL DEFAULT 'PENDING',
  rejection_reason TEXT,
  revision_number INTEGER NOT NULL DEFAULT 1 CHECK (revision_number >= 1),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.7 production_approvals (immutable approval/rejection/resubmission history)
CREATE TABLE IF NOT EXISTS public.production_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_entry_id UUID NOT NULL REFERENCES public.production_entries(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'RESUBMITTED')),
  previous_status production_status,
  new_status production_status NOT NULL,
  tons_snapshot NUMERIC(10, 3) NOT NULL,
  reason TEXT,
  acted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  acted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.8 leave_requests
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('Casual', 'Sick', 'Earned', 'Unpaid')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status leave_status NOT NULL DEFAULT 'PENDING',
  admin_remarks TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

-- 2.9 audit_logs (immutable system audit trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role user_role NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_employees_profile_id ON public.employees(profile_id);
CREATE INDEX IF NOT EXISTS idx_employees_status ON public.employees(status);
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON public.attendance(employee_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_work_date ON public.attendance(work_date DESC);
CREATE INDEX IF NOT EXISTS idx_employee_projects_emp ON public.employee_projects(employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_projects_proj ON public.employee_projects(project_id);
CREATE INDEX IF NOT EXISTS idx_production_emp_date ON public.production_entries(employee_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_production_proj_date ON public.production_entries(project_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_production_status ON public.production_entries(status);
CREATE INDEX IF NOT EXISTS idx_production_approvals_entry ON public.production_approvals(production_entry_id, acted_at DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_emp ON public.leave_requests(employee_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ============================================================================
-- 4. HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- Helper: Check if current authenticated user is admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Helper: Get current authenticated user's employee_id
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.employees
  WHERE profile_id = auth.uid()
  LIMIT 1;
$$;

-- Trigger function: update updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at BEFORE UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at BEFORE UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_production_updated_at ON public.production_entries;
CREATE TRIGGER trg_production_updated_at BEFORE UPDATE ON public.production_entries
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_leave_updated_at ON public.leave_requests;
CREATE TRIGGER trg_leave_updated_at BEFORE UPDATE ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Trigger: Enforce immutability of APPROVED production entries for non-admins
CREATE OR REPLACE FUNCTION public.guard_production_entry_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Approved entries cannot be silently edited by anyone except via explicit admin correction if ever needed
  IF OLD.status = 'APPROVED' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Approved production entries cannot be modified by employees.';
  END IF;

  -- Employees can only resubmit their own REJECTED entries (resetting status to PENDING)
  IF NOT public.is_admin() THEN
    IF OLD.status <> 'REJECTED' THEN
      RAISE EXCEPTION 'Only rejected production entries can be edited and resubmitted.';
    END IF;
    IF NEW.status <> 'PENDING' THEN
      RAISE EXCEPTION 'Employees cannot self-approve or set arbitrary status.';
    END IF;
    NEW.revision_number := OLD.revision_number + 1;
    NEW.rejection_reason := NULL;
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
    NEW.submitted_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_production_update ON public.production_entries;
CREATE TRIGGER trg_guard_production_update
BEFORE UPDATE ON public.production_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_production_entry_update();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "Users can read own profile or admin reads all"
  ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "Users can update own profile avatar"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "Admins can manage profiles"
  ON public.profiles FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- employees
CREATE POLICY "Employees can view own record, admins view all"
  ON public.employees FOR SELECT
  USING (profile_id = auth.uid() OR public.is_admin());

CREATE POLICY "Only admins can insert/update/delete employees"
  ON public.employees FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- projects
CREATE POLICY "Admins view all projects, employees view assigned projects"
  ON public.projects FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.employee_projects ep
      WHERE ep.project_id = projects.id
        AND ep.employee_id = public.current_employee_id()
        AND ep.is_active = TRUE
    )
  );

CREATE POLICY "Only admins can manage projects"
  ON public.projects FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- employee_projects
CREATE POLICY "Employees view own assignments, admins view all"
  ON public.employee_projects FOR SELECT
  USING (employee_id = public.current_employee_id() OR public.is_admin());

CREATE POLICY "Only admins manage project assignments"
  ON public.employee_projects FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- attendance
CREATE POLICY "Employees view own attendance, admins view all"
  ON public.attendance FOR SELECT
  USING (employee_id = public.current_employee_id() OR public.is_admin());

CREATE POLICY "Employees can check in for themselves"
  ON public.attendance FOR INSERT
  WITH CHECK (employee_id = public.current_employee_id() OR public.is_admin());

CREATE POLICY "Employees can check out / update own attendance, admins can update all"
  ON public.attendance FOR UPDATE
  USING (employee_id = public.current_employee_id() OR public.is_admin())
  WITH CHECK (employee_id = public.current_employee_id() OR public.is_admin());

-- production_entries
CREATE POLICY "Employees view own production, admins view all"
  ON public.production_entries FOR SELECT
  USING (employee_id = public.current_employee_id() OR public.is_admin());

CREATE POLICY "Employees can submit own production as PENDING"
  ON public.production_entries FOR INSERT
  WITH CHECK (
    (employee_id = public.current_employee_id() AND status = 'PENDING')
    OR public.is_admin()
  );

CREATE POLICY "Employees can update own rejected entries, admins can approve/reject"
  ON public.production_entries FOR UPDATE
  USING (employee_id = public.current_employee_id() OR public.is_admin())
  WITH CHECK (employee_id = public.current_employee_id() OR public.is_admin());

-- production_approvals
CREATE POLICY "Employees view approvals for own entries, admins view all"
  ON public.production_approvals FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.production_entries pe
      WHERE pe.id = production_approvals.production_entry_id
        AND pe.employee_id = public.current_employee_id()
    )
  );

CREATE POLICY "Authenticated users can insert approval/submission trail"
  ON public.production_approvals FOR INSERT
  WITH CHECK (
    acted_by = auth.uid()
    AND (
      public.is_admin()
      OR action IN ('SUBMITTED', 'RESUBMITTED')
    )
  );

-- leave_requests
CREATE POLICY "Employees view own leave requests, admins view all"
  ON public.leave_requests FOR SELECT
  USING (employee_id = public.current_employee_id() OR public.is_admin());

CREATE POLICY "Employees can submit own leave requests"
  ON public.leave_requests FOR INSERT
  WITH CHECK (
    (employee_id = public.current_employee_id() AND status = 'PENDING')
    OR public.is_admin()
  );

CREATE POLICY "Only admins can approve/reject leave requests"
  ON public.leave_requests FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- audit_logs
CREATE POLICY "Only admins can read audit logs"
  ON public.audit_logs FOR SELECT
  USING (public.is_admin());

CREATE POLICY "Authenticated users can append audit logs"
  ON public.audit_logs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- ============================================================================
-- 6. SECURE TEAM LEADERBOARD RPCs (APPROVED PRODUCTION ONLY, NO PII)
-- ============================================================================

-- Returns active employee roster without sensitive PII (no email, phone, or attendance)
CREATE OR REPLACE FUNCTION public.get_team_roster()
RETURNS TABLE (
  id UUID,
  employee_code TEXT,
  full_name TEXT,
  designation TEXT,
  status account_status,
  avatar_url TEXT
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, p.avatar_url
  FROM public.employees e
  LEFT JOIN public.profiles p ON p.id = e.profile_id
  WHERE e.status = 'active'
    AND auth.uid() IS NOT NULL
  ORDER BY e.employee_code ASC;
$$;

-- Returns strictly APPROVED production entries for team leaderboard
-- Pending and rejected entries are never returned to colleagues.
CREATE OR REPLACE FUNCTION public.get_team_approved_production()
RETURNS TABLE (
  id UUID,
  employee_id UUID,
  project_id UUID,
  project_code TEXT,
  project_name TEXT,
  work_date DATE,
  tons_completed NUMERIC,
  category work_category
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    pe.id,
    pe.employee_id,
    pe.project_id,
    p.project_code,
    p.name AS project_name,
    pe.work_date,
    pe.tons_completed,
    pe.category
  FROM public.production_entries pe
  JOIN public.projects p ON p.id = pe.project_id
  WHERE pe.status = 'APPROVED'
    AND auth.uid() IS NOT NULL
  ORDER BY pe.work_date DESC;
$$;

