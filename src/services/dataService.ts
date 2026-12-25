import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type QuerySnapshot,
  type WriteBatch,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  getSecondaryFirebaseAuth,
  isFirebaseConfigured,
} from '../lib/firebase';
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

function requireFirebase(): { auth: Auth; db: Firestore } {
  if (!isFirebaseConfigured || !firebaseAuth || !firestoreDb) {
    throw new Error('Firebase is not configured.');
  }
  return { auth: firebaseAuth, db: firestoreDb };
}

function mapDocs<T>(snap: QuerySnapshot): T[] {
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
}

function toFriendlyAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is disabled in Firebase Console (Authentication → Sign-in method).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

function waitForInitialAuthUser(auth: Auth): Promise<User | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        unsub();
        resolve(user);
      },
      () => {
        unsub();
        resolve(null);
      }
    );
  });
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = stripUndefined(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function queueAuditLogFirestore(
  batch: WriteBatch,
  db: Firestore,
  actor: Profile,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
): void {
  const logId = uid('aud');
  batch.set(doc(db, 'audit_logs', logId), {
    id: logId,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: stripUndefined(details),
    created_at: new Date().toISOString(),
  });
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

async function resolveFirebaseSession(user: User, auth: Auth, db: Firestore): Promise<AuthSession | null> {
  const profRef = doc(db, 'profiles', user.uid);
  const profSnap = await getDoc(profRef);
  if (!profSnap.exists()) return null;

  const profile = { id: profSnap.id, ...(profSnap.data() as Omit<Profile, 'id'>) };
  const empSnap = await getDocs(
    query(collection(db, 'employees'), where('profile_id', '==', profile.id), limit(1))
  );
  const employee = empSnap.empty ? null : mapDocs<Employee>(empSnap)[0];
  if (employee && employee.status === 'inactive') {
    await signOut(auth);
    return null;
  }
  return { profile, employee };
}

export const dataService = {
  // --------------------------------------------------------------------------
  // AUTHENTICATION
  // --------------------------------------------------------------------------
  async getSession(): Promise<AuthSession | null> {
    if (!isFirebaseConfigured) {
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

    const { auth, db } = requireFirebase();
    const user = await waitForInitialAuthUser(auth);
    if (!user) return null;
    try {
      return await resolveFirebaseSession(user, auth, db);
    } catch {
      return null;
    }
  },

  async signIn(email: string, password: string): Promise<AuthSession> {
    const cleanEmail = email.trim().toLowerCase();
    if (!isFirebaseConfigured) {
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

    const { auth, db } = requireFirebase();
    let user: User;
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      user = cred.user;
    } catch (err) {
      throw new Error(toFriendlyAuthError(err));
    }

    const session = await resolveFirebaseSession(user, auth, db);
    if (!session) {
      await signOut(auth);
      throw new Error('User profile not found or account deactivated.');
    }
    return session;
  },

  async initializeWorkspaceAdmin(payload: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<AuthSession> {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanName = payload.full_name.trim();
    if (!cleanName || !cleanEmail || payload.password.length < 6) {
      throw new Error('Full name, valid email, and password (min 6 characters) are required.');
    }
    const { auth, db } = requireFirebase();

    let user: User;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
      user = cred.user;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/email-already-in-use') {
        try {
          const cred = await signInWithEmailAndPassword(auth, cleanEmail, payload.password);
          user = cred.user;
        } catch (signInErr) {
          throw new Error(toFriendlyAuthError(signInErr));
        }
      } else {
        throw new Error(toFriendlyAuthError(err));
      }
    }

    const metaRef = doc(db, 'system', 'meta');
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists()) {
      const existing = await resolveFirebaseSession(user, auth, db);
      if (existing && existing.profile.role === 'admin') {
        return existing;
      }
      await signOut(auth);
      throw new Error('Workspace admin already exists. Please sign in or contact your administrator.');
    }

    const nowIso = new Date().toISOString();
    const profile: Profile = {
      id: user.uid,
      email: cleanEmail,
      full_name: cleanName,
      role: 'admin',
      employee_id: null,
      avatar_url: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.set(metaRef, {
      initialized: true,
      admin_uid: user.uid,
      created_at: nowIso,
    });
    batch.set(doc(db, 'profiles', user.uid), profile);
    queueAuditLogFirestore(batch, db, profile, 'WORKSPACE_INITIALIZED', 'profiles', user.uid, {
      email: cleanEmail,
    });
    await batch.commit();

    return { profile, employee: null };
  },

  async signOut(): Promise<void> {
    if (!isFirebaseConfigured) {
      localStorage.removeItem(DEMO_SESSION_KEY);
      return;
    }
    const { auth } = requireFirebase();
    await signOut(auth);
  },

  async updateProfileAvatar(session: AuthSession, avatarUrl: string | null): Promise<Profile> {
    const nowIso = new Date().toISOString();
    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', session.profile.id), {
      avatar_url: avatarUrl,
      updated_at: nowIso,
    });
    if (session.employee) {
      batch.update(doc(db, 'team_roster', session.employee.id), {
        avatar_url: avatarUrl,
        updated_at: nowIso,
      });
    }
    queueAuditLogFirestore(batch, db, session.profile, 'PROFILE_AVATAR_UPDATED', 'profiles', session.profile.id, {
      has_avatar: Boolean(avatarUrl),
    });
    await batch.commit();

    return {
      ...session.profile,
      avatar_url: avatarUrl,
      updated_at: nowIso,
    };
  },

  // --------------------------------------------------------------------------
  // FETCH ALL SCOPED DATA
  // --------------------------------------------------------------------------
  async fetchDataset(session: AuthSession): Promise<AppDataset> {
    const isAdmin = session.profile.role === 'admin';
    const empId = session.employee?.id;

    if (!isFirebaseConfigured) {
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
        auditLogs: [],
      };
    }

    const { db } = requireFirebase();

    if (isAdmin) {
      const [
        empSnap,
        projSnap,
        epSnap,
        attSnap,
        prodSnap,
        paSnap,
        lvSnap,
        audSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'employees'), orderBy('employee_code', 'asc'))),
        getDocs(query(collection(db, 'projects'), orderBy('project_code', 'asc'))),
        getDocs(collection(db, 'employee_projects')),
        getDocs(query(collection(db, 'attendance'), orderBy('work_date', 'desc'))),
        getDocs(query(collection(db, 'production_entries'), orderBy('submitted_at', 'desc'))),
        getDocs(query(collection(db, 'production_approvals'), orderBy('acted_at', 'desc'))),
        getDocs(query(collection(db, 'leave_requests'), orderBy('created_at', 'desc'))),
        getDocs(query(collection(db, 'audit_logs'), orderBy('created_at', 'desc'), limit(200))),
      ]);

      return {
        employees: mapDocs<Employee>(empSnap),
        projects: mapDocs<Project>(projSnap),
        employeeProjects: mapDocs<EmployeeProject>(epSnap),
        attendance: mapDocs<AttendanceRecord>(attSnap),
        productionEntries: mapDocs<ProductionEntry>(prodSnap).map((e) => ({
          ...e,
          tons_completed: Number(e.tons_completed),
        })),
        productionApprovals: mapDocs<ProductionApproval>(paSnap),
        leaveRequests: mapDocs<LeaveRequest>(lvSnap),
        auditLogs: mapDocs<AuditLog>(audSnap),
      };
    }

    if (!empId) {
      return {
        employees: [],
        projects: [],
        employeeProjects: [],
        attendance: [],
        productionEntries: [],
        productionApprovals: [],
        leaveRequests: [],
        auditLogs: [],
      };
    }

    const [
      empSnap,
      epSnap,
      attSnap,
      prodSnap,
      paSnap,
      lvSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'employees'), where('profile_id', '==', session.profile.id))),
      getDocs(query(collection(db, 'employee_projects'), where('employee_id', '==', empId))),
      getDocs(
        query(
          collection(db, 'attendance'),
          where('employee_id', '==', empId),
          orderBy('work_date', 'desc')
        )
      ),
      getDocs(
        query(
          collection(db, 'production_entries'),
          where('employee_id', '==', empId),
          orderBy('submitted_at', 'desc')
        )
      ),
      getDocs(
        query(
          collection(db, 'production_approvals'),
          where('employee_id', '==', empId),
          orderBy('acted_at', 'desc')
        )
      ),
      getDocs(
        query(
          collection(db, 'leave_requests'),
          where('employee_id', '==', empId),
          orderBy('created_at', 'desc')
        )
      ),
    ]);

    const employeeProjects = mapDocs<EmployeeProject>(epSnap);
    const activeProjIds = Array.from(
      new Set(employeeProjects.filter((ep) => ep.is_active).map((ep) => ep.project_id))
    );

    const projSnaps = await Promise.all(activeProjIds.map((id) => getDoc(doc(db, 'projects', id))));
    const projects = projSnaps
      .filter((s) => s.exists())
      .map((s) => ({ id: s.id, ...(s.data() as Omit<Project, 'id'>) }))
      .sort((a, b) => a.project_code.localeCompare(b.project_code));

    return {
      employees: mapDocs<Employee>(empSnap),
      projects,
      employeeProjects,
      attendance: mapDocs<AttendanceRecord>(attSnap),
      productionEntries: mapDocs<ProductionEntry>(prodSnap).map((e) => ({
        ...e,
        tons_completed: Number(e.tons_completed),
      })),
      productionApprovals: mapDocs<ProductionApproval>(paSnap),
      leaveRequests: mapDocs<LeaveRequest>(lvSnap),
      auditLogs: [],
    };
  },

  // --------------------------------------------------------------------------
  // TEAM PRODUCTIVITY LEADERBOARD (APPROVED PRODUCTION ONLY, NO PRIVATE PII)
  // --------------------------------------------------------------------------
  async fetchTeamLeaderboardData(): Promise<TeamLeaderboardData> {
    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const [rosterSnap, approvedSnap] = await Promise.all([
      getDocs(query(collection(db, 'team_roster'), where('status', '==', 'active'))),
      getDocs(
        query(
          collection(db, 'production_entries'),
          where('status', '==', 'APPROVED'),
          orderBy('work_date', 'desc')
        )
      ),
    ]);

    const roster = mapDocs<TeamRosterMember>(rosterSnap).sort((a, b) =>
      a.employee_code.localeCompare(b.employee_code)
    );

    const approvedEntries: TeamApprovedEntry[] = mapDocs<ProductionEntry>(approvedSnap).map((row) => ({
      id: row.id,
      employee_id: row.employee_id,
      project_id: row.project_id,
      project_code: row.project_code ?? 'PRJ',
      project_name: row.project_name ?? 'Project',
      work_date: row.work_date,
      tons_completed: Number(row.tons_completed),
      category: row.category,
    }));

    return { roster, approvedEntries };
  },

  // --------------------------------------------------------------------------
  // ATTENDANCE: CHECK-IN, CHECK-OUT, BREAK TIME
  // --------------------------------------------------------------------------
  async checkIn(session: AuthSession): Promise<AttendanceRecord> {
    if (!session.employee) throw new Error('Employee profile is required to check in.');
    const today = getISTDateString();
    const nowIso = new Date().toISOString();
    const { isLate, lateMinutes } = computeLateArrival(nowIso, session.employee.shift_start_time);

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const docId = `${session.employee.id}__${today}`;
    const attRef = doc(db, 'attendance', docId);

    const record: AttendanceRecord = {
      id: docId,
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
      notes: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    await runTransaction(db, async (tx) => {
      const existing = await tx.get(attRef);
      if (existing.exists()) {
        throw new Error('Duplicate check-in prevented: you have already checked in today.');
      }
      tx.set(attRef, record);
      const logId = uid('aud');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actor_id: session.profile.id,
        actor_name: session.profile.full_name,
        actor_role: session.profile.role,
        action: 'ATTENDANCE_CHECK_IN',
        entity_type: 'attendance',
        entity_id: docId,
        details: { work_date: today, is_late: isLate, late_minutes: lateMinutes },
        created_at: nowIso,
      });
    });

    return record;
  },

  async checkOut(session: AuthSession, attendanceId: string, breakMinutes: number): Promise<AttendanceRecord> {
    if (!session.employee) throw new Error('Employee profile is required to check out.');
    if (breakMinutes < 0 || breakMinutes > 480) {
      throw new Error('Break time must be between 0 and 480 minutes.');
    }
    const nowIso = new Date().toISOString();
    const { isEarly, earlyMinutes } = computeEarlyDeparture(nowIso, session.employee.shift_end_time);

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const attRef = doc(db, 'attendance', attendanceId);

    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(attRef);
      if (!snap.exists()) throw new Error('Attendance record not found.');
      const rec = { id: snap.id, ...(snap.data() as Omit<AttendanceRecord, 'id'>) };
      if (rec.employee_id !== session.employee!.id) throw new Error('Unauthorized.');
      if (rec.check_out_at) throw new Error('You have already checked out for today.');

      const elapsedMins = Math.floor(
        (new Date(nowIso).getTime() - new Date(rec.check_in_at).getTime()) / 60000
      );
      const totalWorkingMinutes = Math.max(0, elapsedMins - breakMinutes);

      const next: AttendanceRecord = {
        ...rec,
        check_out_at: nowIso,
        break_minutes: breakMinutes,
        total_working_minutes: totalWorkingMinutes,
        is_early_departure: isEarly,
        early_departure_minutes: earlyMinutes,
        updated_at: nowIso,
      };

      tx.update(attRef, {
        check_out_at: nowIso,
        break_minutes: breakMinutes,
        total_working_minutes: totalWorkingMinutes,
        is_early_departure: isEarly,
        early_departure_minutes: earlyMinutes,
        updated_at: nowIso,
      });

      const logId = uid('aud');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actor_id: session.profile.id,
        actor_name: session.profile.full_name,
        actor_role: session.profile.role,
        action: 'ATTENDANCE_CHECK_OUT',
        entity_type: 'attendance',
        entity_id: attendanceId,
        details: { total_working_minutes: totalWorkingMinutes, break_minutes: breakMinutes },
        created_at: nowIso,
      });

      return next;
    });

    return updated;
  },

  async updateBreakMinutes(session: AuthSession, attendanceId: string, breakMinutes: number): Promise<void> {
    if (breakMinutes < 0 || breakMinutes > 480) {
      throw new Error('Break minutes must be between 0 and 480.');
    }
    const nowIso = new Date().toISOString();

    if (!isFirebaseConfigured) {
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
        updated_at: nowIso,
      };
      saveDemoStore(store);
      return;
    }

    const { db } = requireFirebase();
    const attRef = doc(db, 'attendance', attendanceId);
    const snap = await getDoc(attRef);
    if (!snap.exists()) throw new Error('Record not found.');
    const rec = snap.data() as AttendanceRecord;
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

    await updateDoc(attRef, {
      break_minutes: breakMinutes,
      total_working_minutes: totalWorkingMinutes,
      updated_at: nowIso,
    });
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

    if (!isFirebaseConfigured) {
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
        employee_id: entry.employee_id,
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

    const { db } = requireFirebase();
    const projSnap = await getDoc(doc(db, 'projects', payload.project_id));
    const proj = projSnap.exists() ? (projSnap.data() as Project) : null;

    const entryId = uid('prod');
    const approvalId = uid('pa');
    const entry: ProductionEntry = {
      id: entryId,
      employee_id: session.employee.id,
      project_id: payload.project_id,
      project_code: proj?.project_code ?? 'PRJ',
      project_name: proj?.name ?? 'Project',
      work_date: payload.work_date,
      tons_completed: Number(payload.tons_completed),
      category: payload.category,
      description: payload.description.trim(),
      attachment_name: payload.attachment_name ?? null,
      attachment_url: payload.attachment_url ?? null,
      status: 'PENDING',
      rejection_reason: null,
      revision_number: 1,
      submitted_at: nowIso,
      reviewed_at: null,
      reviewed_by: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'production_entries', entryId), entry);
    batch.set(doc(db, 'production_approvals', approvalId), {
      id: approvalId,
      production_entry_id: entryId,
      employee_id: session.employee.id,
      action: 'SUBMITTED',
      previous_status: null,
      new_status: 'PENDING',
      tons_snapshot: entry.tons_completed,
      reason: null,
      acted_by: session.profile.id,
      acted_by_name: session.profile.full_name,
      acted_at: nowIso,
    });
    queueAuditLogFirestore(batch, db, session.profile, 'PRODUCTION_SUBMITTED', 'production_entries', entryId, {
      tons: entry.tons_completed,
      category: entry.category,
      work_date: entry.work_date,
    });
    await batch.commit();

    return entry;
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

    if (!isFirebaseConfigured) {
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
        employee_id: updated.employee_id,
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

    const { db } = requireFirebase();
    const entryRef = doc(db, 'production_entries', entryId);
    const [snap, projSnap] = await Promise.all([
      getDoc(entryRef),
      getDoc(doc(db, 'projects', payload.project_id)),
    ]);

    if (!snap.exists()) throw new Error('Production entry not found.');
    const existing = { id: snap.id, ...(snap.data() as Omit<ProductionEntry, 'id'>) };
    if (existing.employee_id !== session.employee.id) throw new Error('Unauthorized.');
    if (existing.status !== 'REJECTED') {
      throw new Error('Only REJECTED entries can be corrected and resubmitted.');
    }

    const proj = projSnap.exists() ? (projSnap.data() as Project) : null;
    const updated: ProductionEntry = {
      ...existing,
      project_id: payload.project_id,
      project_code: proj?.project_code ?? existing.project_code ?? 'PRJ',
      project_name: proj?.name ?? existing.project_name ?? 'Project',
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

    const approvalId = uid('pa');
    const batch = writeBatch(db);
    batch.update(entryRef, {
      project_id: updated.project_id,
      project_code: updated.project_code,
      project_name: updated.project_name,
      work_date: updated.work_date,
      tons_completed: updated.tons_completed,
      category: updated.category,
      description: updated.description,
      status: 'PENDING',
      rejection_reason: null,
      reviewed_at: null,
      reviewed_by: null,
      revision_number: updated.revision_number,
      submitted_at: nowIso,
      updated_at: nowIso,
    });
    batch.set(doc(db, 'production_approvals', approvalId), {
      id: approvalId,
      production_entry_id: updated.id,
      employee_id: updated.employee_id,
      action: 'RESUBMITTED',
      previous_status: 'REJECTED',
      new_status: 'PENDING',
      tons_snapshot: updated.tons_completed,
      reason: `Revision #${updated.revision_number}`,
      acted_by: session.profile.id,
      acted_by_name: session.profile.full_name,
      acted_at: nowIso,
    });
    queueAuditLogFirestore(batch, db, session.profile, 'PRODUCTION_RESUBMITTED', 'production_entries', updated.id, {
      revision: updated.revision_number,
      tons: updated.tons_completed,
    });
    await batch.commit();

    return updated;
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

    if (!isFirebaseConfigured) {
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
        employee_id: updated.employee_id,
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

    const { db } = requireFirebase();
    const entryRef = doc(db, 'production_entries', entryId);
    const snap = await getDoc(entryRef);
    if (!snap.exists()) throw new Error('Production entry not found.');
    const existing = { id: snap.id, ...(snap.data() as Omit<ProductionEntry, 'id'>) };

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

    const approvalId = uid('pa');
    const batch = writeBatch(db);
    batch.update(entryRef, {
      status: decision,
      rejection_reason: updated.rejection_reason,
      reviewed_at: nowIso,
      reviewed_by: session.profile.id,
      updated_at: nowIso,
    });
    batch.set(doc(db, 'production_approvals', approvalId), {
      id: approvalId,
      production_entry_id: updated.id,
      employee_id: updated.employee_id,
      action: decision,
      previous_status: existing.status,
      new_status: decision,
      tons_snapshot: updated.tons_completed,
      reason: decision === 'REJECTED' ? reason!.trim() : null,
      acted_by: session.profile.id,
      acted_by_name: session.profile.full_name,
      acted_at: nowIso,
    });
    queueAuditLogFirestore(
      batch,
      db,
      session.profile,
      decision === 'APPROVED' ? 'PRODUCTION_APPROVED' : 'PRODUCTION_REJECTED',
      'production_entries',
      updated.id,
      { tons: updated.tons_completed, reason: reason?.trim() || null }
    );
    await batch.commit();

    return updated;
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
    const cleanCode = payload.employee_code.trim().toUpperCase();

    if (!isFirebaseConfigured) {
      const store = loadDemoStore();
      if (store.employees.some((e) => e.employee_code === cleanCode)) {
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
        employee_code: cleanCode,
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

    const { db } = requireFirebase();
    const [dupCode, dupEmail] = await Promise.all([
      getDocs(query(collection(db, 'employees'), where('employee_code', '==', cleanCode), limit(1))),
      getDocs(query(collection(db, 'employees'), where('email', '==', cleanEmail), limit(1))),
    ]);
    if (!dupCode.empty) throw new Error('Employee ID already exists.');
    if (!dupEmail.empty) throw new Error('Email already exists.');

    // Provision Firebase Auth login via isolated secondary Auth app so Admin stays signed in
    const secondaryAuth = getSecondaryFirebaseAuth();
    let profileId: string;
    try {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        cleanEmail,
        payload.password?.trim() || 'Employee@123'
      );
      profileId = cred.user.uid;
      await signOut(secondaryAuth);
    } catch (err) {
      throw new Error(toFriendlyAuthError(err));
    }

    const empId = uid('emp');
    const profile: Profile = {
      id: profileId,
      email: cleanEmail,
      full_name: payload.full_name.trim(),
      role: 'employee',
      employee_id: empId,
      avatar_url: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    const emp: Employee = {
      id: empId,
      profile_id: profileId,
      employee_code: cleanCode,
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
    const rosterEntry: TeamRosterMember & { updated_at: string } = {
      id: empId,
      employee_code: cleanCode,
      full_name: emp.full_name,
      designation: emp.designation,
      status: 'active',
      avatar_url: null,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'profiles', profileId), profile);
    batch.set(doc(db, 'employees', empId), emp);
    batch.set(doc(db, 'team_roster', empId), rosterEntry);
    queueAuditLogFirestore(batch, db, session.profile, 'EMPLOYEE_CREATED', 'employees', empId, {
      employee_code: cleanCode,
      full_name: emp.full_name,
    });
    await batch.commit();

    return emp;
  },

  async updateEmployee(
    session: AuthSession,
    employeeId: string,
    updates: Partial<
      Pick<
        Employee,
        'full_name' | 'phone' | 'designation' | 'joining_date' | 'shift_start_time' | 'shift_end_time' | 'status'
      >
    >
  ): Promise<Employee> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isFirebaseConfigured) {
      const store = loadDemoStore();
      const idx = store.employees.findIndex((e) => e.id === employeeId);
      if (idx === -1) throw new Error('Employee not found.');
      const updated: Employee = {
        ...store.employees[idx],
        ...updates,
        updated_at: nowIso,
      };
      store.employees[idx] = updated;
      await appendAuditLogDemo(store, session.profile, 'EMPLOYEE_UPDATED', 'employees', employeeId, {
        updates,
      });
      saveDemoStore(store);
      return updated;
    }

    const { db } = requireFirebase();
    const empRef = doc(db, 'employees', employeeId);
    const snap = await getDoc(empRef);
    if (!snap.exists()) throw new Error('Employee not found.');
    const existing = { id: snap.id, ...(snap.data() as Omit<Employee, 'id'>) };

    const cleanUpdates = stripUndefined({
      ...updates,
      ...('full_name' in updates && updates.full_name !== undefined
        ? { full_name: updates.full_name.trim() }
        : {}),
      ...('phone' in updates && updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
      ...('designation' in updates && updates.designation !== undefined
        ? { designation: updates.designation.trim() }
        : {}),
    });

    const updated: Employee = {
      ...existing,
      ...cleanUpdates,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.update(empRef, { ...cleanUpdates, updated_at: nowIso });
    batch.set(
      doc(db, 'team_roster', employeeId),
      {
        id: employeeId,
        employee_code: updated.employee_code,
        full_name: updated.full_name,
        designation: updated.designation,
        status: updated.status,
        updated_at: nowIso,
      },
      { merge: true }
    );
    if (updated.profile_id && updates.full_name) {
      batch.set(
        doc(db, 'profiles', updated.profile_id),
        { full_name: updated.full_name, updated_at: nowIso },
        { merge: true }
      );
    }
    queueAuditLogFirestore(batch, db, session.profile, 'EMPLOYEE_UPDATED', 'employees', employeeId, {
      updates,
    });
    await batch.commit();

    return updated;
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
    const cleanCode = payload.project_code.trim().toUpperCase();

    if (!isFirebaseConfigured) {
      const store = loadDemoStore();
      if (store.projects.some((p) => p.project_code === cleanCode)) {
        throw new Error('Project code already exists.');
      }
      const proj: Project = {
        id: uid('proj'),
        project_code: cleanCode,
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

    const { db } = requireFirebase();
    const dupProj = await getDocs(
      query(collection(db, 'projects'), where('project_code', '==', cleanCode), limit(1))
    );
    if (!dupProj.empty) throw new Error('Project code already exists.');

    const projId = uid('proj');
    const proj: Project = {
      id: projId,
      project_code: cleanCode,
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

    const batch = writeBatch(db);
    batch.set(doc(db, 'projects', projId), proj);
    for (const empId of payload.assigned_employee_ids) {
      const epId = `${empId}__${projId}`;
      batch.set(doc(db, 'employee_projects', epId), {
        id: epId,
        employee_id: empId,
        project_id: projId,
        assigned_at: nowIso,
        assigned_by: session.profile.id,
        is_active: true,
      });
    }
    queueAuditLogFirestore(batch, db, session.profile, 'PROJECT_CREATED', 'projects', projId, {
      project_code: cleanCode,
      name: proj.name,
    });
    await batch.commit();

    return proj;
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

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const cleanUpdates = stripUndefined({
      ...updates,
      ...('name' in updates && updates.name !== undefined ? { name: updates.name.trim() } : {}),
      ...('client_name' in updates && updates.client_name !== undefined
        ? { client_name: updates.client_name.trim() }
        : {}),
      ...('location' in updates ? { location: updates.location?.trim() || null } : {}),
      ...('description' in updates ? { description: updates.description?.trim() || null } : {}),
      ...('end_date' in updates ? { end_date: updates.end_date || null } : {}),
    });

    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', projectId), {
      ...cleanUpdates,
      updated_at: nowIso,
    });

    if (assignedEmployeeIds) {
      const existingEps = await getDocs(
        query(collection(db, 'employee_projects'), where('project_id', '==', projectId))
      );
      for (const epDoc of existingEps.docs) {
        batch.delete(epDoc.ref);
      }
      for (const empId of assignedEmployeeIds) {
        const epId = `${empId}__${projectId}`;
        batch.set(doc(db, 'employee_projects', epId), {
          id: epId,
          employee_id: empId,
          project_id: projectId,
          assigned_at: nowIso,
          assigned_by: session.profile.id,
          is_active: true,
        });
      }
    }

    queueAuditLogFirestore(batch, db, session.profile, 'PROJECT_UPDATED', 'projects', projectId, {
      updates: cleanUpdates,
      assigned_count: assignedEmployeeIds?.length ?? null,
    });
    await batch.commit();
  },

  async assignEmployeeToProject(
    session: AuthSession,
    employeeId: string,
    projectId: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const epId = `${employeeId}__${projectId}`;
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'employee_projects', epId),
      {
        id: epId,
        employee_id: employeeId,
        project_id: projectId,
        assigned_at: nowIso,
        assigned_by: session.profile.id,
        is_active: true,
      },
      { merge: true }
    );
    queueAuditLogFirestore(batch, db, session.profile, 'PROJECT_EMPLOYEE_ASSIGNED', 'employee_projects', projectId, {
      employee_id: employeeId,
      project_id: projectId,
    });
    await batch.commit();
  },

  async removeEmployeeFromProject(
    session: AuthSession,
    employeeId: string,
    projectId: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const epId = `${employeeId}__${projectId}`;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'employee_projects', epId));
    queueAuditLogFirestore(batch, db, session.profile, 'PROJECT_EMPLOYEE_REMOVED', 'employee_projects', projectId, {
      employee_id: employeeId,
      project_id: projectId,
    });
    await batch.commit();
  },

  async correctAttendance(
    session: AuthSession,
    payload: {
      attendanceId?: string;
      employeeId: string;
      workDate: string;
      checkInTime: string;
      checkOutTime?: string;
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

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const empSnap = await getDoc(doc(db, 'employees', payload.employeeId));
    if (!empSnap.exists()) throw new Error('Employee not found.');
    const emp = empSnap.data() as Employee;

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

    const docId = payload.attendanceId || `${payload.employeeId}__${payload.workDate}`;
    const existingSnap = await getDoc(doc(db, 'attendance', docId));
    const createdAt = existingSnap.exists()
      ? ((existingSnap.data() as AttendanceRecord).created_at ?? nowIso)
      : nowIso;

    const saved: AttendanceRecord = {
      id: docId,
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
      created_at: createdAt,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'attendance', docId), saved, { merge: true });
    queueAuditLogFirestore(batch, db, session.profile, 'ATTENDANCE_CORRECTED', 'attendance', docId, {
      employee_code: emp.employee_code,
      work_date: payload.workDate,
      check_in: payload.checkInTime,
      check_out: payload.checkOutTime || null,
      break_minutes: payload.breakMinutes,
      reason: payload.reason.trim(),
    });
    await batch.commit();

    return saved;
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

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const lvId = uid('lv');
    const lv: LeaveRequest = {
      id: lvId,
      employee_id: session.employee.id,
      leave_type: payload.leave_type,
      start_date: payload.start_date,
      end_date: payload.end_date,
      reason: payload.reason.trim(),
      status: 'PENDING',
      admin_remarks: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'leave_requests', lvId), lv);
    queueAuditLogFirestore(batch, db, session.profile, 'LEAVE_SUBMITTED', 'leave_requests', lvId, {
      leave_type: lv.leave_type,
      start_date: lv.start_date,
      end_date: lv.end_date,
    });
    await batch.commit();

    return lv;
  },

  async reviewLeaveRequest(
    session: AuthSession,
    leaveId: string,
    status: Exclude<LeaveStatus, 'PENDING'>,
    remarks?: string
  ): Promise<void> {
    if (session.profile.role !== 'admin') throw new Error('Unauthorized.');
    const nowIso = new Date().toISOString();

    if (!isFirebaseConfigured) {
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

    const { db } = requireFirebase();
    const batch = writeBatch(db);
    batch.update(doc(db, 'leave_requests', leaveId), {
      status,
      admin_remarks: remarks?.trim() || null,
      reviewed_by: session.profile.id,
      reviewed_at: nowIso,
      updated_at: nowIso,
    });
    queueAuditLogFirestore(
      batch,
      db,
      session.profile,
      status === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      'leave_requests',
      leaveId,
      { remarks: remarks?.trim() || null }
    );
    await batch.commit();
  },
};
