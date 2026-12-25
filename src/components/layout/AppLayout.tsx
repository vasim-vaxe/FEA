import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Users,
  Clock,
  FolderKanban,
  Layers,
  CheckCircle2,
  BarChart3,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  Bell,
  RefreshCw,
  Home,
  Trophy,
  User,
  Plus,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { isFirebaseConfigured } from '../../lib/firebase';
import { resetDemoStore } from '../../services/dataService';
import { useToast } from '../../contexts/ToastContext';

interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AppLayout() {
  const { session, dataset, signOut, refreshData } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!session) return null;

  const isAdmin = session.profile.role === 'admin';
  const pendingApprovalsCount = dataset.productionEntries.filter((p) => p.status === 'PENDING').length;
  const pendingLeavesCount = dataset.leaveRequests.filter((l) => l.status === 'PENDING').length;
  const rejectedCount = dataset.productionEntries.filter((p) => p.status === 'REJECTED').length;

  const adminNav: NavItem[] = [
    { to: '/admin', label: 'Overview', icon: LayoutGrid },
    { to: '/projects', label: 'Projects', icon: FolderKanban },
    { to: '/project-assignments', label: 'Assignments', icon: UserPlus },
    { to: '/attendance', label: 'Attendance', icon: Clock },
    { to: '/production-log', label: 'Production', icon: Layers },
    { to: '/approvals', label: 'Approvals', icon: CheckCircle2, badge: pendingApprovalsCount },
    { to: '/employees', label: 'Employees', icon: Users },
    { to: '/team-productivity', label: 'Team', icon: BarChart3 },
    { to: '/reports', label: 'Reports', icon: FileText },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const employeeNav: NavItem[] = [
    { to: '/employee', label: 'Overview', icon: LayoutGrid },
    { to: '/attendance', label: 'Attendance', icon: Clock },
    { to: '/production', label: 'Production', icon: Layers, badge: rejectedCount },
    { to: '/projects', label: 'Projects', icon: FolderKanban },
    { to: '/team-productivity', label: 'Leaderboard', icon: Trophy },
    { to: '/my-performance', label: 'Performance', icon: BarChart3 },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const mobileBottomNav: NavItem[] = isAdmin
    ? [
        { to: '/admin', label: 'Home', icon: Home },
        { to: '/approvals', label: 'Approvals', icon: CheckCircle2, badge: pendingApprovalsCount },
        { to: '/attendance', label: 'Attendance', icon: Clock },
        { to: '/team-productivity', label: 'Team', icon: Trophy },
        { to: '/settings', label: 'Profile', icon: User },
      ]
    : [
        { to: '/employee', label: 'Home', icon: Home },
        { to: '/attendance', label: 'Attendance', icon: Clock },
        { to: '/production', label: 'Production', icon: Layers, badge: rejectedCount },
        { to: '/team-productivity', label: 'Team', icon: Trophy },
        { to: '/settings', label: 'Profile', icon: User },
      ];

  const navItems = isAdmin ? adminNav : employeeNav;
  const railItems = navItems.slice(0, 6);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; sub: string; to: string }[] = [];
    for (const item of navItems) {
      if (item.label.toLowerCase().includes(q)) {
        results.push({ label: item.label, sub: 'Page', to: item.to });
      }
    }
    for (const p of dataset.projects) {
      if (p.name.toLowerCase().includes(q) || p.project_code.toLowerCase().includes(q)) {
        results.push({ label: `${p.project_code} — ${p.name}`, sub: 'Project', to: '/projects' });
      }
    }
    if (isAdmin) {
      for (const e of dataset.employees) {
        if (e.full_name.toLowerCase().includes(q) || e.employee_code.toLowerCase().includes(q)) {
          results.push({ label: `${e.full_name} (${e.employee_code})`, sub: 'Employee', to: '/employees' });
        }
      }
    }
    return results.slice(0, 6);
  }, [searchQuery, navItems, dataset.projects, dataset.employees, isAdmin]);

  const notifications = useMemo(() => {
    const list: { id: string; title: string; to: string }[] = [];
    if (isAdmin) {
      if (pendingApprovalsCount > 0) {
        list.push({
          id: 'n-appr',
          title: `${pendingApprovalsCount} production submission(s) awaiting approval`,
          to: '/approvals',
        });
      }
      if (pendingLeavesCount > 0) {
        list.push({
          id: 'n-lv',
          title: `${pendingLeavesCount} leave request(s) awaiting review`,
          to: '/settings',
        });
      }
    } else {
      if (rejectedCount > 0) {
        list.push({
          id: 'n-rej',
          title: `${rejectedCount} rejected entry needs correction & resubmission`,
          to: '/production',
        });
      }
      if (pendingApprovalsCount > 0) {
        list.push({
          id: 'n-pend',
          title: `${pendingApprovalsCount} production entry(s) pending admin review`,
          to: '/production',
        });
      }
    }
    return list;
  }, [isAdmin, pendingApprovalsCount, pendingLeavesCount, rejectedCount]);

  const initials = session.profile.full_name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const handleResetDemo = async () => {
    resetDemoStore();
    await refreshData();
    setProfileOpen(false);
    showToast('Demo data reset to initial state.', 'info');
  };

  return (
    <div className="min-h-screen flex bg-white text-[#111827]">
      {/* Slim Icon-Only Left Rail (Desktop) */}
      <aside className="hidden lg:flex flex-col items-center w-14 shrink-0 border-r border-[#EAECEF] bg-white fixed inset-y-0 left-0 z-30 py-3 justify-between">
        <div className="flex flex-col items-center gap-2 w-full">
          <nav className="flex flex-col items-center gap-1.5 w-full px-2 pt-1">
            {railItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/admin' || item.to === '/employee'}
                title={item.label}
                className={({ isActive }) =>
                  `relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-[#F4F6F8] text-[#111827]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827]'
                  }`
                }
              >
                <item.icon className="w-4 h-4" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <button
          onClick={() => navigate(isAdmin ? '/projects' : '/production')}
          title={isAdmin ? 'New Project' : 'Submit Production'}
          className="w-9 h-9 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F8FAFC] text-[#64748B] hover:text-[#111827] flex items-center justify-center transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
      </aside>

      {/* Mobile Slide-out Menu */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111827]/25 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] h-full bg-white border-r border-[#EAECEF] z-10 flex flex-col">
            <div className="h-14 flex items-center justify-between px-4 border-b border-[#EAECEF]">
              <img src="/logo.png" alt="Falah" className="h-9 w-auto object-contain" />
              <button
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-md text-[#64748B]"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/admin' || item.to === '/employee'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] font-medium min-h-[44px] ${
                      isActive ? 'bg-[#F4F6F8] text-[#111827]' : 'text-[#64748B]'
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <item.icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#FEF3C7] text-[#B45309]">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-14">
        {/* Clean Horizontal Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-xs border-b border-[#EAECEF] px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Mobile Left */}
          <div className="flex lg:hidden items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-[#64748B]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img src="/logo.png" alt="Falah" className="h-8 w-auto object-contain" />
          </div>

          {/* Desktop Brand Logo + Horizontal Navigation Tabs */}
          <div className="hidden lg:flex items-center gap-6 h-full min-w-0">
            <NavLink
              to={isAdmin ? '/admin' : '/employee'}
              className="flex items-center shrink-0 pr-5 border-r border-[#EAECEF] h-7"
              title="Falah"
            >
              <img src="/logo.png" alt="Falah" className="h-8 w-auto object-contain" />
            </NavLink>

            <nav className="flex items-center gap-5 h-full overflow-x-auto no-scrollbar">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/admin' || item.to === '/employee'}
                className={({ isActive }) =>
                  `relative h-full inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap transition-colors ${
                    isActive
                      ? 'font-medium text-[#111827] after:absolute after:bottom-0 after:inset-x-0 after:h-[2px] after:bg-[#111827]'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`
                }
              >
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#FEF3C7] text-[#B45309] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
          </div>

          {/* Right Utilities: Search (⌘K), Quick Action, Notifications, Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative hidden md:block w-56">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full pl-8 pr-11 py-1.5 text-xs bg-[#F8FAFC] border border-[#EAECEF] rounded-lg text-[#111827] placeholder-[#64748B] focus:outline-none focus:bg-white focus:border-[#2563EB] transition-colors"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#94A3B8] bg-white border border-[#EAECEF] px-1.5 py-0.5 rounded">
                ⌘K
              </span>
              {searchResults.length > 0 && (
                <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#EAECEF] rounded-lg shadow-lg py-1 z-40">
                  {searchResults.map((res, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        navigate(res.to);
                        setSearchQuery('');
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F8FAFC] flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-[#111827] truncate">{res.label}</span>
                      <span className="text-[10px] font-medium text-[#64748B] uppercase shrink-0">
                        {res.sub}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isAdmin && (
              <button
                onClick={() => navigate('/reports')}
                className="hidden xl:inline-flex items-center px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#111827] transition-colors"
              >
                Export
              </button>
            )}

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 lg:w-8 lg:h-8 flex items-center justify-center rounded-lg lg:border lg:border-[#EAECEF] bg-white text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-2.5 right-2.5 lg:top-1.5 lg:right-1.5 w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#EAECEF] rounded-xl shadow-lg py-2 z-40">
                  <div className="px-3 py-1.5 border-b border-[#EAECEF] text-xs font-semibold text-[#111827]">
                    Notifications
                  </div>
                  {notifications.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-[#64748B]">All caught up.</div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          navigate(n.to);
                          setNotifOpen(false);
                        }}
                        className="w-full px-3 py-2.5 text-left text-xs text-[#111827] hover:bg-[#F8FAFC] border-b border-[#EAECEF]/60 last:border-0"
                      >
                        {n.title}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Profile Avatar */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0"
                aria-label="Profile menu"
              >
                {session.profile.avatar_url ? (
                  <img
                    src={session.profile.avatar_url}
                    alt={session.profile.full_name}
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-white shadow-xs"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#111827] to-[#334155] text-white text-[11px] font-semibold flex items-center justify-center ring-2 ring-white shadow-xs">
                    {initials}
                  </div>
                )}
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white border border-[#EAECEF] rounded-xl shadow-lg py-1.5 z-40">
                  <div className="px-3 py-2 border-b border-[#EAECEF]">
                    <p className="text-xs font-semibold text-[#111827] truncate">
                      {session.profile.full_name}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {isAdmin ? 'Administrator' : session.employee?.employee_code} •{' '}
                      {isFirebaseConfigured ? 'Firebase' : 'Demo Mode'}
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      navigate('/settings');
                      setProfileOpen(false);
                    }}
                    className="w-full px-3 py-2.5 text-left text-xs text-[#111827] hover:bg-[#F8FAFC] flex items-center gap-2"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                    Settings
                  </button>

                  {!isFirebaseConfigured && (
                    <button
                      onClick={handleResetDemo}
                      className="w-full px-3 py-2.5 text-left text-xs text-[#111827] hover:bg-[#F8FAFC] flex items-center gap-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#64748B]" />
                      Reset Demo Data
                    </button>
                  )}

                  <div className="my-1 border-t border-[#EAECEF]" />

                  <button
                    onClick={handleSignOut}
                    className="w-full px-3 py-2.5 text-left text-xs text-[#DC2626] hover:bg-[#FEF2F2] flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          key={location.pathname}
          className="flex-1 px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:py-7 max-w-[1360px] w-full mx-auto animate-page-in"
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EAECEF] pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {mobileBottomNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/admin' || item.to === '/employee'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  isActive ? 'text-[#2563EB]' : 'text-[#64748B] active:text-[#111827]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className="relative">
                    <item.icon className="w-5 h-5" />
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="absolute -top-1 -right-2 px-1 min-w-[14px] h-[14px] flex items-center justify-center rounded-full bg-[#D97706] text-white text-[9px] font-bold tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] leading-none ${isActive ? 'font-semibold' : 'font-medium'}`}>
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
