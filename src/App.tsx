import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './contexts/AppContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { Skeleton } from './components/ui/StatCard';
import type { UserRole } from './types/database';

const AdminDashboard = lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const EmployeeDashboard = lazy(() =>
  import('./pages/EmployeeDashboard').then((m) => ({ default: m.EmployeeDashboard }))
);
const AttendancePage = lazy(() =>
  import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage }))
);
const ProductionPage = lazy(() =>
  import('./pages/ProductionPage').then((m) => ({ default: m.ProductionPage }))
);
const ApprovalsPage = lazy(() =>
  import('./pages/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
);
const EmployeesPage = lazy(() =>
  import('./pages/EmployeesPage').then((m) => ({ default: m.EmployeesPage }))
);
const LeavesPage = lazy(() =>
  import('./pages/LeavesPage').then((m) => ({ default: m.LeavesPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const TeamProductivityPage = lazy(() =>
  import('./pages/TeamProductivityPage').then((m) => ({ default: m.TeamProductivityPage }))
);
const MyPerformancePage = lazy(() =>
  import('./pages/MyPerformancePage').then((m) => ({ default: m.MyPerformancePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const ProjectAssignmentsPage = lazy(() =>
  import('./pages/ProjectAssignmentsPage').then((m) => ({ default: m.ProjectAssignmentsPage }))
);
const EmployeeAttendanceDetailPage = lazy(() =>
  import('./pages/EmployeeAttendanceDetailPage').then((m) => ({
    default: m.EmployeeAttendanceDetailPage,
  }))
);

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { session, loadingAuth } = useApp();

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-xs text-[#64748B]">
        Loading workspace...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(session.profile.role)) {
    return <Navigate to={session.profile.role === 'admin' ? '/admin' : '/employee'} replace />;
  }

  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

function RootRedirect() {
  const { session, loadingAuth } = useApp();
  if (loadingAuth) return null;
  if (!session) return <Navigate to="/login" replace />;
  return <Navigate to={session.profile.role === 'admin' ? '/admin' : '/employee'} replace />;
}

export function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Admin Routes */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/approvals"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <ApprovalsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/production-log"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <ApprovalsPage
                      defaultFilter="ALL"
                      pageTitle="Production"
                      pageSubtitle="All submitted rebar detailing entries across projects and employees."
                    />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employees"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <EmployeesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/audit-logs"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/project-assignments"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <ProjectAssignmentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendance/:employeeId"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <EmployeeAttendanceDetailPage />
                  </ProtectedRoute>
                }
              />

              {/* Employee Routes */}
              <Route
                path="/employee"
                element={
                  <ProtectedRoute allowedRoles={['employee']}>
                    <EmployeeDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/production"
                element={
                  <ProtectedRoute allowedRoles={['employee']}>
                    <ProductionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-performance"
                element={
                  <ProtectedRoute allowedRoles={['employee']}>
                    <MyPerformancePage />
                  </ProtectedRoute>
                }
              />

              {/* Shared Role-Scoped Routes */}
              <Route path="/team-productivity" element={<TeamProductivityPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/leaves" element={<LeavesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ToastProvider>
  );
}

export default App;
