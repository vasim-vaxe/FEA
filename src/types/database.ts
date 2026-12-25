export type UserRole = 'admin' | 'employee';
export type AccountStatus = 'active' | 'inactive';
export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';
export type WorkCategory = 'Beam' | 'Column' | 'Slab' | 'Footing' | 'Staircase' | 'Other';
export type ProductionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type LeaveType = 'Casual' | 'Sick' | 'Earned' | 'Unpaid';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  employee_id?: string | null;
  avatar_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Employee {
  id: string;
  profile_id: string | null;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  designation: string;
  joining_date: string;
  shift_start_time: string; // HH:mm:ss
  shift_end_time: string;   // HH:mm:ss
  status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  project_code: string;
  name: string;
  client_name: string;
  location?: string | null;
  description?: string | null;
  estimated_tons: number;
  start_date: string;
  end_date?: string | null;
  status: ProjectStatus;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeProject {
  id: string;
  employee_id: string;
  project_id: string;
  assigned_at: string;
  assigned_by?: string | null;
  is_active: boolean;
}

export interface AttendanceRecord {
  id: string;
  employee_id: string;
  work_date: string; // YYYY-MM-DD in Asia/Kolkata
  check_in_at: string; // ISO timestamp
  check_out_at?: string | null;
  break_minutes: number;
  total_working_minutes: number;
  is_late: boolean;
  late_minutes: number;
  is_early_departure: boolean;
  early_departure_minutes: number;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionEntry {
  id: string;
  employee_id: string;
  project_id: string;
  project_code?: string;
  project_name?: string;
  work_date: string; // YYYY-MM-DD
  tons_completed: number;
  category: WorkCategory;
  description: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  status: ProductionStatus;
  rejection_reason?: string | null;
  revision_number: number;
  submitted_at: string;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionApproval {
  id: string;
  production_entry_id: string;
  employee_id?: string;
  action: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'RESUBMITTED';
  previous_status?: ProductionStatus | null;
  new_status: ProductionStatus;
  tons_snapshot: number;
  reason?: string | null;
  acted_by: string;
  acted_by_name?: string;
  acted_at: string;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  admin_remarks?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id?: string | null;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}
