import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AttendanceRecord,
  AuditLog,
  Employee,
  EmployeeProject,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  ProductionApproval,
  ProductionEntry,
  Profile,
  Project,
  ProjectStatus,
  UserRole,
  WorkCategory,
} from '../types/database';
import {
  computeEarlyDeparture,
  computeLateArrival,
  getISTDateString,
} from '../utils/date';
import { createInitialDemoStore, type DemoStore } from './demoSeed';

const DEMO_STORAGE_KEY = 'rebarflow_demo_store_v1';
const DEMO_SESSION_KEY = 'rebarflow_demo_session_v1';

function loadDemoStore(): DemoStore {
  const raw = localStorage.getItem(DEMO_STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoStore;
    } catch {
      // fall through to seed
    }
  }
  const seeded = createInitialDemoStore();
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveDemoStore(store: DemoStore): void {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store));
}

export function resetDemoStore(): void {
  const seeded = createInitialDemoStore();
  saveDemoStore(seeded);
}

export interface AuthSession {
  profile: Profile;
  employee: Employee | null;
}

export interface AppDataset {
  employees: Employee[];
  projects: Project[];
  employeeProjects: EmployeeProject[];
  attendance: AttendanceRecord[];
  productionEntries: ProductionEntry[];
  productionApprovals: ProductionApproval[];
  leaveRequests: LeaveRequest[];
  auditLogs: AuditLog[];
}

export interface TeamRosterMember {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  status: 'active' | 'inactive';
  avatar_url?: string | null;
}

export interface TeamApprovedEntry {
  id: string;
  employee_id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  work_date: string;
  tons_completed: number;
  category: WorkCategory;
}

export interface TeamLeaderboardData {
  roster: TeamRosterMember[];
  approvedEntries: TeamApprovedEntry[];
}

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

async function appendAuditLogDemo(
  store: DemoStore,
  actor: Profile,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
): Promise<void> {
  store.audit_logs.unshift({
    id: uid('aud'),
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    created_at: new Date().toISOString(),
  });
}

async function appendAuditLogSupabase(
  actor: Profile,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
): Promise<void> {
  if (!supabase) return;
  await supabase.from('audit_logs').insert({
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  });
}

export const dataService = {
  // --------------------------------------------------------------------------
  // AUTHENTICATION
  // --------------------------------------------------------------------------
  async getSession(): Promise<AuthSession | null> {
    if (!isSupabaseConfigured || !supabase) {
      const raw = localStorage.getItem(DEMO_SESSION_KEY);
      if (!raw) return null;
      try {
        const { profileId } = JSON.parse(raw) as { profileId: string };
        const store = loadDemoStore();
        const profile = store.profiles.find((p) => p.id === profileId);
        if (!profile) return null;
        const employee = store.employees.find((e) => e.profile_id === profile.id) ?? null;
        if (employee && employee.status === 'inactive') return null;
        return { profile, employee };
      } catch {
        return null;
      }
    }

    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) return null;

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authData.user.id)
      .single();

    if (profErr || !profile) return null;

    const { data: employee } = await supabase
      .from('employees')
      .select('*')
      .eq('profile_id', profile.id)
      .maybeSingle();

    if (employee && employee.status === 'inactive') {
      await supabase.auth.signOut();
      return null;
    }

    return {
      profile: profile as Profile,
      employee: (employee as Employee | null) ?? null,
    };
  },

  async signIn(email: string, password: string): Promise<AuthSession> {
    const cleanEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const profile = store.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
      if (!profile) {
        throw new Error('Invalid email or password.');
      }
      const expected = store.demo_passwords[cleanEmail];
      if (!expected || expected !== password) {
        throw new Error('Invalid email or password.');
      }
      const employee = store.employees.find((e) => e.profile_id === profile.id) ?? null;
      if (employee && employee.status === 'inactive') {
        throw new Error('Your account has been deactivated. Contact your administrator.');
      }
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify({ profileId: profile.id }));
      return { profile, employee };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Authentication failed.');
    }

    const session = await this.getSession();
    if (!session) {
      throw new Error('User profile not found or account deactivated.');
    }
    return session;
  },

  async signOut(): Promise<void> {
    if (!isSupabaseConfigured || !supabase) {
      localStorage.removeItem(DEMO_SESSION_KEY);
      return;
    }
    await supabase.auth.signOut();
  },

  async updateProfileAvatar(session: AuthSession, avatarUrl: string | null): Promise<Profile> {
    const nowIso = new Date().toISOString();
    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.profiles.findIndex((p) => p.id === session.profile.id);
      if (idx === -1) throw new Error('Profile not found.');
      const updated: Profile = {
        ...store.profiles[idx],
        avatar_url: avatarUrl,
        updated_at: nowIso,
      };
      store.profiles[idx] = updated;
      await appendAuditLogDemo(store, session.profile, 'PROFILE_AVATAR_UPDATED', 'profiles', updated.id, {
        has_avatar: Boolean(avatarUrl),
      });
      saveDemoStore(store);
      return updated;
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({ avatar_url: avatarUrl })
      .eq('id', session.profile.id)
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to update profile picture.');
    await appendAuditLogSupabase(session.profile, 'PROFILE_AVATAR_UPDATED', 'profiles', data.id, {
      has_avatar: Boolean(avatarUrl),
    });
    return data as Profile;
  },

  // --------------------------------------------------------------------------
  // FETCH ALL SCOPED DATA
  // --------------------------------------------------------------------------
  async fetchDataset(session: AuthSession): Promise<AppDataset> {
    const isAdmin = session.profile.role === 'admin';
    const empId = session.employee?.id;

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      if (isAdmin) {
        return {
          employees: [...store.employees],
          projects: [...store.projects],
          employeeProjects: [...store.employee_projects],
          attendance: [...store.attendance],
          productionEntries: [...store.production_entries],
          productionApprovals: [...store.production_approvals],
          leaveRequests: [...store.leave_requests],
          auditLogs: [...store.audit_logs],
        };
      }
      const assignedProjIds = new Set(
        store.employee_projects
          .filter((ep) => ep.employee_id === empId && ep.is_active)
          .map((ep) => ep.project_id)
      );
      const myEntries = store.production_entries.filter((p) => p.employee_id === empId);
      const myEntryIds = new Set(myEntries.map((p) => p.id));

      return {
        employees: store.employees.filter((e) => e.id === empId),
        projects: store.projects.filter((p) => assignedProjIds.has(p.id)),
        employeeProjects: store.employee_projects.filter((ep) => ep.employee_id === empId),
        attendance: store.attendance.filter((a) => a.employee_id === empId),
        productionEntries: myEntries,
        productionApprovals: store.production_approvals.filter((pa) =>
          myEntryIds.has(pa.production_entry_id)
        ),
        leaveRequests: store.leave_requests.filter((l) => l.employee_id === empId),
        auditLogs: [], // Employees cannot view system audit logs
      };
    }

    // Supabase RLS enforces row isolation automatically
    const [
      empRes,
      projRes,
      epRes,
      attRes,
      prodRes,
      paRes,
      lvRes,
      audRes,
    ] = await Promise.all([
      supabase.from('employees').select('*').order('employee_code', { ascending: true }),
      supabase.from('projects').select('*').order('project_code', { ascending: true }),
      supabase.from('employee_projects').select('*'),
      supabase.from('attendance').select('*').order('work_date', { ascending: false }),
      supabase.from('production_entries').select('*').order('submitted_at', { ascending: false }),
      supabase.from('production_approvals').select('*').order('acted_at', { ascending: false }),
      supabase.from('leave_requests').select('*').order('created_at', { ascending: false }),
      isAdmin
        ? supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200)
        : Promise.resolve({ data: [], error: null }),
    ]);

    return {
      employees: (empRes.data ?? []) as Employee[],
      projects: (projRes.data ?? []) as Project[],
      employeeProjects: (epRes.data ?? []) as EmployeeProject[],
      attendance: (attRes.data ?? []) as AttendanceRecord[],
      productionEntries: (prodRes.data ?? []) as ProductionEntry[],
      productionApprovals: (paRes.data ?? []) as ProductionApproval[],
      leaveRequests: (lvRes.data ?? []) as LeaveRequest[],
      auditLogs: (audRes.data ?? []) as AuditLog[],
    };
  },

  // --------------------------------------------------------------------------
  // TEAM PRODUCTIVITY LEADERBOARD (APPROVED PRODUCTION ONLY, NO PRIVATE PII)
  // --------------------------------------------------------------------------
  async fetchTeamLeaderboardData(): Promise<TeamLeaderboardData> {
    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const projMap = new Map(store.projects.map((p) => [p.id, p]));
      const profMap = new Map(store.profiles.map((p) => [p.id, p]));
      const roster: TeamRosterMember[] = store.employees
        .filter((e) => e.status === 'active')
        .map((e) => ({
          id: e.id,
          employee_code: e.employee_code,
          full_name: e.full_name,
          designation: e.designation,
          status: e.status,
          avatar_url: e.profile_id ? profMap.get(e.profile_id)?.avatar_url ?? null : null,
        }));

      const approvedEntries: TeamApprovedEntry[] = store.production_entries
        .filter((pe) => pe.status === 'APPROVED')
        .map((pe) => {
          const proj = projMap.get(pe.project_id);
          return {
            id: pe.id,
            employee_id: pe.employee_id,
            project_id: pe.project_id,
            project_code: proj?.project_code ?? 'PRJ',
            project_name: proj?.name ?? 'Unknown Project',
            work_date: pe.work_date,
            tons_completed: Number(pe.tons_completed),
            category: pe.category,
          };
        });

      return { roster, approvedEntries };
    }

    const [rosterRes, prodRes] = await Promise.all([
      supabase.rpc('get_team_roster'),
      supabase.rpc('get_team_approved_production'),
    ]);

    if (rosterRes.error) throw new Error(rosterRes.error.message);
    if (prodRes.error) throw new Error(prodRes.error.message);

    return {
      roster: (rosterRes.data ?? []) as TeamRosterMember[],
      approvedEntries: ((prodRes.data ?? []) as TeamApprovedEntry[]).map((row) => ({
        ...row,
        tons_completed: Number(row.tons_completed),
      })),
    };
  },

  // --------------------------------------------------------------------------
  // ATTENDANCE: CHECK-IN, CHECK-OUT, BREAK TIME
  // --------------------------------------------------------------------------
  async checkIn(session: AuthSession): Promise<AttendanceRecord> {
    if (!session.employee) throw new Error('Employee profile is required to check in.');
    const today = getISTDateString();
    const nowIso = new Date().toISOString();
    const { isLate, lateMinutes } = computeLateArrival(nowIso, session.employee.shift_start_time);

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const existing = store.attendance.find(
        (a) => a.employee_id === session.employee!.id && a.work_date === today
      );
      if (existing) {
        throw new Error('Duplicate check-in prevented: you have already checked in today.');
      }
      const record: AttendanceRecord = {
        id: uid('att'),
        employee_id: session.employee.id,
        work_date: today,
        check_in_at: nowIso,
        check_out_at: null,
        break_minutes: 30,
        total_working_minutes: 0,
        is_late: isLate,
        late_minutes: lateMinutes,
        is_early_departure: false,
        early_departure_minutes: 0,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.attendance.unshift(record);
      await appendAuditLogDemo(store, session.profile, 'ATTENDANCE_CHECK_IN', 'attendance', record.id, {
        work_date: today,
        is_late: isLate,
        late_minutes: lateMinutes,
      });
      saveDemoStore(store);
      return record;
    }

    const { data: existing } = await supabase
      .from('attendance')
      .select('id')
      .eq('employee_id', session.employee.id)
      .eq('work_date', today)
      .maybeSingle();

    if (existing) {
      throw new Error('Duplicate check-in prevented: you have already checked in today.');
    }

    const { data, error } = await supabase
      .from('attendance')
      .insert({
        employee_id: session.employee.id,
        work_date: today,
        check_in_at: nowIso,
        break_minutes: 30,
        is_late: isLate,
        late_minutes: lateMinutes,
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Check-in failed.');
    await appendAuditLogSupabase(session.profile, 'ATTENDANCE_CHECK_IN', 'attendance', data.id, {
      work_date: today,
      is_late: isLate,
    });
    return data as AttendanceRecord;
  },

  async checkOut(session: AuthSession, attendanceId: string, breakMinutes: number): Promise<AttendanceRecord> {
    if (!session.employee) throw new Error('Employee profile is required to check out.');
    if (breakMinutes < 0 || breakMinutes > 480) {
      throw new Error('Break time must be between 0 and 480 minutes.');
    }
    const nowIso = new Date().toISOString();
    const { isEarly, earlyMinutes } = computeEarlyDeparture(nowIso, session.employee.shift_end_time);

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.attendance.findIndex(
        (a) => a.id === attendanceId && a.employee_id === session.employee!.id
      );
      if (idx === -1) throw new Error('Attendance record not found.');
      const rec = store.attendance[idx];
      if (rec.check_out_at) throw new Error('You have already checked out for today.');

      const elapsedMins = Math.floor(
        (new Date(nowIso).getTime() - new Date(rec.check_in_at).getTime()) / 60000
      );
      const totalWorkingMinutes = Math.max(0, elapsedMins - breakMinutes);

      const updated: AttendanceRecord = {
        ...rec,
        check_out_at: nowIso,
        break_minutes: breakMinutes,
        total_working_minutes: totalWorkingMinutes,
        is_early_departure: isEarly,
        early_departure_minutes: earlyMinutes,
        updated_at: nowIso,
      };
      store.attendance[idx] = updated;
      await appendAuditLogDemo(store, session.profile, 'ATTENDANCE_CHECK_OUT', 'attendance', updated.id, {
        total_working_minutes: totalWorkingMinutes,
        break_minutes: breakMinutes,
      });
      saveDemoStore(store);
      return updated;
    }

    const { data: rec } = await supabase
      .from('attendance')
      .select('*')
      .eq('id', attendanceId)
      .eq('employee_id', session.employee.id)
      .single();

    if (!rec) throw new Error('Attendance record not found.');
    if (rec.check_out_at) throw new Error('You have already checked out for today.');

    const { data, error } = await supabase
      .from('attendance')
      .update({
        check_out_at: nowIso,
        break_minutes: breakMinutes,
        is_early_departure: isEarly,
        early_departure_minutes: earlyMinutes,
      })
      .eq('id', attendanceId)
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Check-out failed.');
    await appendAuditLogSupabase(session.profile, 'ATTENDANCE_CHECK_OUT', 'attendance', data.id, {
      break_minutes: breakMinutes,
    });
    return data as AttendanceRecord;
  },

  async updateBreakMinutes(session: AuthSession, attendanceId: string, breakMinutes: number): Promise<void> {
    if (breakMinutes < 0 || breakMinutes > 480) {
      throw new Error('Break minutes must be between 0 and 480.');
    }
    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.attendance.findIndex((a) => a.id === attendanceId);
      if (idx === -1) throw new Error('Record not found.');
      const rec = store.attendance[idx];
      if (session.profile.role !== 'admin' && rec.employee_id !== session.employee?.id) {
        throw new Error('Unauthorized.');
      }
      let totalWorkingMinutes = rec.total_working_minutes;
      if (rec.check_out_at) {
        const elapsedMins = Math.floor(
          (new Date(rec.check_out_at).getTime() - new Date(rec.check_in_at).getTime()) / 60000
        );
        totalWorkingMinutes = Math.max(0, elapsedMins - breakMinutes);
      }
      store.attendance[idx] = {
        ...rec,
        break_minutes: breakMinutes,
        total_working_minutes: totalWorkingMinutes,
        updated_at: new Date().toISOString(),
      };
      saveDemoStore(store);
      return;
    }

    const { error } = await supabase
      .from('attendance')
      .update({ break_minutes: breakMinutes })
      .eq('id', attendanceId);
    if (error) throw new Error(error.message);
  },

  // --------------------------------------------------------------------------
  // PRODUCTION SUBMISSIONS & APPROVALS
  // --------------------------------------------------------------------------
  async submitProduction(
    session: AuthSession,
    payload: {
      project_id: string;
      work_date: string;
      tons_completed: number;
      category: WorkCategory;
      description: string;
      attachment_name?: string;
      attachment_url?: string;
    }
  ): Promise<ProductionEntry> {
    if (!session.employee) throw new Error('Only employees can submit production entries.');
    if (payload.tons_completed <= 0 || payload.tons_completed > 500) {
      throw new Error('Tons completed must be greater than 0 and at most 500 MT.');
    }
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const entry: ProductionEntry = {
        id: uid('prod'),
        employee_id: session.employee.id,
        project_id: payload.project_id,
        work_date: payload.work_date,
        tons_completed: Number(payload.tons_completed),
        category: payload.category,
        description: payload.description.trim(),
        attachment_name: payload.attachment_name || null,
        attachment_url: payload.attachment_url || null,
        status: 'PENDING',
        revision_number: 1,
        submitted_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.production_entries.unshift(entry);
      store.production_approvals.unshift({
        id: uid('pa'),
        production_entry_id: entry.id,
        action: 'SUBMITTED',
        previous_status: null,
        new_status: 'PENDING',
        tons_snapshot: entry.tons_completed,
        acted_by: session.profile.id,
        acted_by_name: session.profile.full_name,
        acted_at: nowIso,
      });
      await appendAuditLogDemo(store, session.profile, 'PRODUCTION_SUBMITTED', 'production_entries', entry.id, {
        tons: entry.tons_completed,
        category: entry.category,
        work_date: entry.work_date,
      });
      saveDemoStore(store);
      return entry;
    }

    const { data, error } = await supabase
      .from('production_entries')
      .insert({
        employee_id: session.employee.id,
        project_id: payload.project_id,
        work_date: payload.work_date,
        tons_completed: payload.tons_completed,
        category: payload.category,
        description: payload.description.trim(),
        attachment_name: payload.attachment_name || null,
        attachment_url: payload.attachment_url || null,
        status: 'PENDING',
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to submit production.');

    await supabase.from('production_approvals').insert({
      production_entry_id: data.id,
      action: 'SUBMITTED',
      previous_status: null,
      new_status: 'PENDING',
      tons_snapshot: data.tons_completed,
      acted_by: session.profile.id,
    });

    await appendAuditLogSupabase(session.profile, 'PRODUCTION_SUBMITTED', 'production_entries', data.id, {
      tons: data.tons_completed,
      category: data.category,
    });

    return data as ProductionEntry;
  },

  async resubmitRejectedProduction(
    session: AuthSession,
    entryId: string,
    payload: {
      project_id: string;
      work_date: string;
      tons_completed: number;
      category: WorkCategory;
      description: string;
    }
  ): Promise<ProductionEntry> {
    if (!session.employee) throw new Error('Employee profile required.');
    if (payload.tons_completed <= 0 || payload.tons_completed > 500) {
      throw new Error('Tons completed must be greater than 0 and at most 500 MT.');
    }
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.production_entries.findIndex(
        (e) => e.id === entryId && e.employee_id === session.employee!.id
      );
      if (idx === -1) throw new Error('Production entry not found.');
      const existing = store.production_entries[idx];
      if (existing.status !== 'REJECTED') {
        throw new Error('Only REJECTED entries can be corrected and resubmitted.');
      }

      const updated: ProductionEntry = {
        ...existing,
        project_id: payload.project_id,
        work_date: payload.work_date,
        tons_completed: Number(payload.tons_completed),
        category: payload.category,
        description: payload.description.trim(),
        status: 'PENDING',
        rejection_reason: null,
        reviewed_at: null,
        reviewed_by: null,
        revision_number: existing.revision_number + 1,
        submitted_at: nowIso,
        updated_at: nowIso,
      };
      store.production_entries[idx] = updated;
      store.production_approvals.unshift({
        id: uid('pa'),
        production_entry_id: updated.id,
        action: 'RESUBMITTED',
        previous_status: 'REJECTED',
        new_status: 'PENDING',
        tons_snapshot: updated.tons_completed,
        reason: `Revision #${updated.revision_number}`,
        acted_by: session.profile.id,
        acted_by_name: session.profile.full_name,
        acted_at: nowIso,
      });
      await appendAuditLogDemo(store, session.profile, 'PRODUCTION_RESUBMITTED', 'production_entries', updated.id, {
        revision: updated.revision_number,
        tons: updated.tons_completed,
      });
      saveDemoStore(store);
      return updated;
    }

    const { data, error } = await supabase
      .from('production_entries')
      .update({
        project_id: payload.project_id,
        work_date: payload.work_date,
        tons_completed: payload.tons_completed,
        category: payload.category,
        description: payload.description.trim(),
        status: 'PENDING',
      })
      .eq('id', entryId)
      .eq('employee_id', session.employee.id)
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Resubmission failed.');

    await supabase.from('production_approvals').insert({
      production_entry_id: data.id,
      action: 'RESUBMITTED',
      previous_status: 'REJECTED',
      new_status: 'PENDING',
      tons_snapshot: data.tons_completed,
      acted_by: session.profile.id,
    });

    await appendAuditLogSupabase(session.profile, 'PRODUCTION_RESUBMITTED', 'production_entries', data.id, {
      tons: data.tons_completed,
    });

    return data as ProductionEntry;
  },

  async reviewProduction(
    session: AuthSession,
    entryId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason?: string
  ): Promise<ProductionEntry> {
    if (session.profile.role !== 'admin') {
      throw new Error('Only administrators can approve or reject production entries.');
    }
    if (decision === 'REJECTED' && (!reason || !reason.trim())) {
      throw new Error('A rejection reason is required when rejecting an entry.');
    }
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.production_entries.findIndex((e) => e.id === entryId);
      if (idx === -1) throw new Error('Production entry not found.');
      const existing = store.production_entries[idx];
      if (session.employee && existing.employee_id === session.employee.id) {
        throw new Error('Self-approval is strictly prohibited.');
      }

      const updated: ProductionEntry = {
        ...existing,
        status: decision,
        rejection_reason: decision === 'REJECTED' ? reason!.trim() : null,
        reviewed_at: nowIso,
        reviewed_by: session.profile.id,
        updated_at: nowIso,
      };
      store.production_entries[idx] = updated;
      store.production_approvals.unshift({
        id: uid('pa'),
        production_entry_id: updated.id,
        action: decision,
        previous_status: existing.status,
        new_status: decision,
        tons_snapshot: updated.tons_completed,
        reason: decision === 'REJECTED' ? reason!.trim() : undefined,
        acted_by: session.profile.id,
        acted_by_name: session.profile.full_name,
        acted_at: nowIso,
      });
      await appendAuditLogDemo(
        store,
        session.profile,
        decision === 'APPROVED' ? 'PRODUCTION_APPROVED' : 'PRODUCTION_REJECTED',
        'production_entries',
        updated.id,
        {
          tons: updated.tons_completed,
          reason: reason?.trim() || null,
        }
      );
      saveDemoStore(store);
      return updated;
    }

    const { data: existing } = await supabase
      .from('production_entries')
      .select('*')
      .eq('id', entryId)
      .single();
    if (!existing) throw new Error('Production entry not found.');

    const { data, error } = await supabase
      .from('production_entries')
      .update({
        status: decision,
        rejection_reason: decision === 'REJECTED' ? reason!.trim() : null,
        reviewed_at: nowIso,
        reviewed_by: session.profile.id,
      })
      .eq('id', entryId)
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Review update failed.');

    await supabase.from('production_approvals').insert({
      production_entry_id: data.id,
      action: decision,
      previous_status: existing.status,
      new_status: decision,
      tons_snapshot: data.tons_completed,
      reason: decision === 'REJECTED' ? reason!.trim() : null,
      acted_by: session.profile.id,
    });

    await appendAuditLogSupabase(
      session.profile,
      decision === 'APPROVED' ? 'PRODUCTION_APPROVED' : 'PRODUCTION_REJECTED',
      'production_entries',
      data.id,
      { tons: data.tons_completed, reason: reason?.trim() || null }
    );

    return data as ProductionEntry;
  },

  // --------------------------------------------------------------------------
  // EMPLOYEES (ADMIN)
  // --------------------------------------------------------------------------
  async createEmployee(
    session: AuthSession,
    payload: {
      employee_code: string;
      full_name: string;
      email: string;
      phone: string;
      designation: string;
      joining_date: string;
      shift_start_time: string;
      shift_end_time: string;
      password?: string;
    }
  ): Promise<Employee> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();
    const cleanEmail = payload.email.trim().toLowerCase();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      if (store.employees.some((e) => e.employee_code === payload.employee_code.trim())) {
        throw new Error('Employee ID already exists.');
      }
      if (store.employees.some((e) => e.email.toLowerCase() === cleanEmail)) {
        throw new Error('Email already exists.');
      }
      const profileId = uid('prof');
      const profile: Profile = {
        id: profileId,
        email: cleanEmail,
        full_name: payload.full_name.trim(),
        role: 'employee',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const emp: Employee = {
        id: uid('emp'),
        profile_id: profileId,
        employee_code: payload.employee_code.trim().toUpperCase(),
        full_name: payload.full_name.trim(),
        email: cleanEmail,
        phone: payload.phone.trim(),
        designation: payload.designation.trim(),
        joining_date: payload.joining_date,
        shift_start_time: payload.shift_start_time,
        shift_end_time: payload.shift_end_time,
        status: 'active',
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.profiles.push(profile);
      store.employees.push(emp);
      store.demo_passwords[cleanEmail] = payload.password || 'Employee@123';
      await appendAuditLogDemo(store, session.profile, 'EMPLOYEE_CREATED', 'employees', emp.id, {
        employee_code: emp.employee_code,
        full_name: emp.full_name,
      });
      saveDemoStore(store);
      return emp;
    }

    const { data, error } = await supabase
      .from('employees')
      .insert({
        employee_code: payload.employee_code.trim().toUpperCase(),
        full_name: payload.full_name.trim(),
        email: cleanEmail,
        phone: payload.phone.trim(),
        designation: payload.designation.trim(),
        joining_date: payload.joining_date,
        shift_start_time: payload.shift_start_time,
        shift_end_time: payload.shift_end_time,
        status: 'active',
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to create employee.');
    await appendAuditLogSupabase(session.profile, 'EMPLOYEE_CREATED', 'employees', data.id, {
      employee_code: data.employee_code,
    });
    return data as Employee;
  },

  async updateEmployee(
    session: AuthSession,
    employeeId: string,
    updates: Partial<Pick<Employee, 'full_name' | 'phone' | 'designation' | 'joining_date' | 'shift_start_time' | 'shift_end_time' | 'status'>>
  ): Promise<Employee> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.employees.findIndex((e) => e.id === employeeId);
      if (idx === -1) throw new Error('Employee not found.');
      const updated: Employee = {
        ...store.employees[idx],
        ...updates,
        updated_at: new Date().toISOString(),
      };
      store.employees[idx] = updated;
      await appendAuditLogDemo(store, session.profile, 'EMPLOYEE_UPDATED', 'employees', employeeId, {
        updates,
      });
      saveDemoStore(store);
      return updated;
    }

    const { data, error } = await supabase
      .from('employees')
      .update(updates)
      .eq('id', employeeId)
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to update employee.');
    await appendAuditLogSupabase(session.profile, 'EMPLOYEE_UPDATED', 'employees', employeeId, { updates });
    return data as Employee;
  },

  // --------------------------------------------------------------------------
  // PROJECTS & ASSIGNMENTS (ADMIN)
  // --------------------------------------------------------------------------
  async createProject(
    session: AuthSession,
    payload: {
      project_code: string;
      name: string;
      client_name: string;
      location?: string;
      description?: string;
      estimated_tons: number;
      start_date: string;
      end_date?: string;
      status: ProjectStatus;
      assigned_employee_ids: string[];
    }
  ): Promise<Project> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      if (store.projects.some((p) => p.project_code === payload.project_code.trim().toUpperCase())) {
        throw new Error('Project code already exists.');
      }
      const proj: Project = {
        id: uid('proj'),
        project_code: payload.project_code.trim().toUpperCase(),
        name: payload.name.trim(),
        client_name: payload.client_name.trim(),
        location: payload.location?.trim() || null,
        description: payload.description?.trim() || null,
        estimated_tons: Number(payload.estimated_tons) || 0,
        start_date: payload.start_date,
        end_date: payload.end_date || null,
        status: payload.status,
        created_by: session.profile.id,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.projects.unshift(proj);
      for (const empId of payload.assigned_employee_ids) {
        store.employee_projects.push({
          id: uid('ep'),
          employee_id: empId,
          project_id: proj.id,
          assigned_at: nowIso,
          assigned_by: session.profile.id,
          is_active: true,
        });
      }
      await appendAuditLogDemo(store, session.profile, 'PROJECT_CREATED', 'projects', proj.id, {
        project_code: proj.project_code,
        name: proj.name,
      });
      saveDemoStore(store);
      return proj;
    }

    const { data, error } = await supabase
      .from('projects')
      .insert({
        project_code: payload.project_code.trim().toUpperCase(),
        name: payload.name.trim(),
        client_name: payload.client_name.trim(),
        location: payload.location?.trim() || null,
        description: payload.description?.trim() || null,
        estimated_tons: payload.estimated_tons,
        start_date: payload.start_date,
        end_date: payload.end_date || null,
        status: payload.status,
        created_by: session.profile.id,
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to create project.');

    if (payload.assigned_employee_ids.length > 0) {
      await supabase.from('employee_projects').insert(
        payload.assigned_employee_ids.map((empId) => ({
          employee_id: empId,
          project_id: data.id,
          assigned_by: session.profile.id,
          is_active: true,
        }))
      );
    }

    await appendAuditLogSupabase(session.profile, 'PROJECT_CREATED', 'projects', data.id, {
      project_code: data.project_code,
    });
    return data as Project;
  },

  async updateProjectAndAssignments(
    session: AuthSession,
    projectId: string,
    updates: Partial<
      Pick<
        Project,
        'name' | 'client_name' | 'location' | 'description' | 'estimated_tons' | 'start_date' | 'end_date' | 'status'
      >
    >,
    assignedEmployeeIds?: string[]
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.projects.findIndex((p) => p.id === projectId);
      if (idx === -1) throw new Error('Project not found.');
      store.projects[idx] = { ...store.projects[idx], ...updates, updated_at: nowIso };

      if (assignedEmployeeIds) {
        store.employee_projects = store.employee_projects.filter((ep) => ep.project_id !== projectId);
        for (const empId of assignedEmployeeIds) {
          store.employee_projects.push({
            id: uid('ep'),
            employee_id: empId,
            project_id: projectId,
            assigned_at: nowIso,
            assigned_by: session.profile.id,
            is_active: true,
          });
        }
      }
      await appendAuditLogDemo(store, session.profile, 'PROJECT_UPDATED', 'projects', projectId, {
        updates,
        assigned_count: assignedEmployeeIds?.length,
      });
      saveDemoStore(store);
      return;
    }

    const { error } = await supabase.from('projects').update(updates).eq('id', projectId);
    if (error) throw new Error(error.message);

    if (assignedEmployeeIds) {
      await supabase.from('employee_projects').delete().eq('project_id', projectId);
      if (assignedEmployeeIds.length > 0) {
        await supabase.from('employee_projects').insert(
          assignedEmployeeIds.map((empId) => ({
            employee_id: empId,
            project_id: projectId,
            assigned_by: session.profile.id,
            is_active: true,
          }))
        );
      }
    }
    await appendAuditLogSupabase(session.profile, 'PROJECT_UPDATED', 'projects', projectId, { updates });
  },

  async assignEmployeeToProject(
    session: AuthSession,
    employeeId: string,
    projectId: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const exists = store.employee_projects.find(
        (ep) => ep.employee_id === employeeId && ep.project_id === projectId
      );
      if (exists) {
        exists.is_active = true;
      } else {
        store.employee_projects.push({
          id: uid('ep'),
          employee_id: employeeId,
          project_id: projectId,
          assigned_at: nowIso,
          assigned_by: session.profile.id,
          is_active: true,
        });
      }
      await appendAuditLogDemo(store, session.profile, 'PROJECT_EMPLOYEE_ASSIGNED', 'employee_projects', projectId, {
        employee_id: employeeId,
        project_id: projectId,
      });
      saveDemoStore(store);
      return;
    }

    const { error } = await supabase
      .from('employee_projects')
      .upsert(
        {
          employee_id: employeeId,
          project_id: projectId,
          assigned_by: session.profile.id,
          is_active: true,
        },
        { onConflict: 'employee_id,project_id' }
      );
    if (error) throw new Error(error.message);
    await appendAuditLogSupabase(session.profile, 'PROJECT_EMPLOYEE_ASSIGNED', 'employee_projects', projectId, {
      employee_id: employeeId,
      project_id: projectId,
    });
  },

  async removeEmployeeFromProject(
    session: AuthSession,
    employeeId: string,
    projectId: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      store.employee_projects = store.employee_projects.filter(
        (ep) => !(ep.employee_id === employeeId && ep.project_id === projectId)
      );
      await appendAuditLogDemo(store, session.profile, 'PROJECT_EMPLOYEE_REMOVED', 'employee_projects', projectId, {
        employee_id: employeeId,
        project_id: projectId,
      });
      saveDemoStore(store);
      return;
    }

    const { error } = await supabase
      .from('employee_projects')
      .delete()
      .eq('employee_id', employeeId)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);
    await appendAuditLogSupabase(session.profile, 'PROJECT_EMPLOYEE_REMOVED', 'employee_projects', projectId, {
      employee_id: employeeId,
      project_id: projectId,
    });
  },

  async correctAttendance(
    session: AuthSession,
    payload: {
      attendanceId?: string;
      employeeId: string;
      workDate: string; // YYYY-MM-DD
      checkInTime: string; // HH:mm
      checkOutTime?: string; // HH:mm
      breakMinutes: number;
      reason: string;
    }
  ): Promise<AttendanceRecord> {
    if (session.profile.role !== 'admin') {
      throw new Error('Only administrators can correct attendance records.');
    }
    if (!payload.reason.trim()) {
      throw new Error('A correction reason is mandatory.');
    }
    if (payload.breakMinutes < 0 || payload.breakMinutes > 480) {
      throw new Error('Break minutes must be between 0 and 480.');
    }

    const checkInIso = new Date(`${payload.workDate}T${payload.checkInTime}:00+05:30`).toISOString();
    const checkOutIso = payload.checkOutTime
      ? new Date(`${payload.workDate}T${payload.checkOutTime}:00+05:30`).toISOString()
      : null;

    if (checkOutIso && new Date(checkOutIso) <= new Date(checkInIso)) {
      throw new Error('Check-out time must be after check-in time.');
    }

    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const emp = store.employees.find((e) => e.id === payload.employeeId);
      if (!emp) throw new Error('Employee not found.');

      const late = computeLateArrival(checkInIso, emp.shift_start_time);
      const early = checkOutIso
        ? computeEarlyDeparture(checkOutIso, emp.shift_end_time)
        : { isEarly: false, earlyMinutes: 0 };

      const totalWorkingMinutes = checkOutIso
        ? Math.max(
            0,
            Math.floor((new Date(checkOutIso).getTime() - new Date(checkInIso).getTime()) / 60000) -
              payload.breakMinutes
          )
        : 0;

      const existingIdx = store.attendance.findIndex(
        (a) =>
          (payload.attendanceId && a.id === payload.attendanceId) ||
          (a.employee_id === payload.employeeId && a.work_date === payload.workDate)
      );

      let saved: AttendanceRecord;
      if (existingIdx !== -1) {
        saved = {
          ...store.attendance[existingIdx],
          check_in_at: checkInIso,
          check_out_at: checkOutIso,
          break_minutes: payload.breakMinutes,
          total_working_minutes: totalWorkingMinutes,
          is_late: late.isLate,
          late_minutes: late.lateMinutes,
          is_early_departure: early.isEarly,
          early_departure_minutes: early.earlyMinutes,
          notes: payload.reason.trim(),
          updated_at: nowIso,
        };
        store.attendance[existingIdx] = saved;
      } else {
        saved = {
          id: uid('att'),
          employee_id: payload.employeeId,
          work_date: payload.workDate,
          check_in_at: checkInIso,
          check_out_at: checkOutIso,
          break_minutes: payload.breakMinutes,
          total_working_minutes: totalWorkingMinutes,
          is_late: late.isLate,
          late_minutes: late.lateMinutes,
          is_early_departure: early.isEarly,
          early_departure_minutes: early.earlyMinutes,
          notes: payload.reason.trim(),
          created_at: nowIso,
          updated_at: nowIso,
        };
        store.attendance.unshift(saved);
      }

      await appendAuditLogDemo(store, session.profile, 'ATTENDANCE_CORRECTED', 'attendance', saved.id, {
        employee_code: emp.employee_code,
        work_date: payload.workDate,
        check_in: payload.checkInTime,
        check_out: payload.checkOutTime || null,
        break_minutes: payload.breakMinutes,
        reason: payload.reason.trim(),
      });
      saveDemoStore(store);
      return saved;
    }

    const { data: emp } = await supabase
      .from('employees')
      .select('employee_code, shift_start_time, shift_end_time')
      .eq('id', payload.employeeId)
      .single();

    if (!emp) throw new Error('Employee not found.');
    const late = computeLateArrival(checkInIso, emp.shift_start_time);
    const early = checkOutIso
      ? computeEarlyDeparture(checkOutIso, emp.shift_end_time)
      : { isEarly: false, earlyMinutes: 0 };

    const { data, error } = await supabase
      .from('attendance')
      .upsert(
        {
          employee_id: payload.employeeId,
          work_date: payload.workDate,
          check_in_at: checkInIso,
          check_out_at: checkOutIso,
          break_minutes: payload.breakMinutes,
          is_late: late.isLate,
          late_minutes: late.lateMinutes,
          is_early_departure: early.isEarly,
          early_departure_minutes: early.earlyMinutes,
          notes: payload.reason.trim(),
        },
        { onConflict: 'employee_id,work_date' }
      )
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to correct attendance.');

    await appendAuditLogSupabase(session.profile, 'ATTENDANCE_CORRECTED', 'attendance', data.id, {
      employee_code: emp.employee_code,
      work_date: payload.workDate,
      reason: payload.reason.trim(),
    });
    return data as AttendanceRecord;
  },

  // --------------------------------------------------------------------------
  // LEAVE REQUESTS
  // --------------------------------------------------------------------------
  async submitLeaveRequest(
    session: AuthSession,
    payload: {
      leave_type: LeaveType;
      start_date: string;
      end_date: string;
      reason: string;
    }
  ): Promise<LeaveRequest> {
    if (!session.employee) throw new Error('Employee profile required.');
    if (payload.end_date < payload.start_date) {
      throw new Error('End date cannot be earlier than start date.');
    }
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const lv: LeaveRequest = {
        id: uid('lv'),
        employee_id: session.employee.id,
        leave_type: payload.leave_type,
        start_date: payload.start_date,
        end_date: payload.end_date,
        reason: payload.reason.trim(),
        status: 'PENDING',
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.leave_requests.unshift(lv);
      await appendAuditLogDemo(store, session.profile, 'LEAVE_SUBMITTED', 'leave_requests', lv.id, {
        leave_type: lv.leave_type,
        start_date: lv.start_date,
        end_date: lv.end_date,
      });
      saveDemoStore(store);
      return lv;
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .insert({
        employee_id: session.employee.id,
        leave_type: payload.leave_type,
        start_date: payload.start_date,
        end_date: payload.end_date,
        reason: payload.reason.trim(),
        status: 'PENDING',
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to submit leave request.');
    await appendAuditLogSupabase(session.profile, 'LEAVE_SUBMITTED', 'leave_requests', data.id, {
      leave_type: data.leave_type,
    });
    return data as LeaveRequest;
  },

  async reviewLeaveRequest(
    session: AuthSession,
    leaveId: string,
    status: Exclude<LeaveStatus, 'PENDING'>,
    remarks?: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      const store = loadDemoStore();
      const idx = store.leave_requests.findIndex((l) => l.id === leaveId);
      if (idx === -1) throw new Error('Leave request not found.');
      store.leave_requests[idx] = {
        ...store.leave_requests[idx],
        status,
        admin_remarks: remarks?.trim() || null,
        reviewed_by: session.profile.id,
        reviewed_at: nowIso,
        updated_at: nowIso,
      };
      await appendAuditLogDemo(
        store,
        session.profile,
        status === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
        'leave_requests',
        leaveId,
        { remarks: remarks?.trim() || null }
      );
      saveDemoStore(store);
      return;
    }

    const { error } = await supabase
      .from('leave_requests')
      .update({
        status,
        admin_remarks: remarks?.trim() || null,
        reviewed_by: session.profile.id,
        reviewed_at: nowIso,
      })
      .eq('id', leaveId);

    if (error) throw new Error(error.message);
    await appendAuditLogSupabase(
      session.profile,
      status === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      'leave_requests',
      leaveId,
      { remarks: remarks?.trim() || null }
    );
  },
};
