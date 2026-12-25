import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { dataService, type AppDataset, type AuthSession } from '../services/dataService';

interface AppContextValue {
  session: AuthSession | null;
  loadingAuth: boolean;
  loadingData: boolean;
  dataset: AppDataset;
  signIn: (email: string, password: string) => Promise<AuthSession>;
  initializeWorkspaceAdmin: (payload: {
    full_name: string;
    email: string;
    password: string;
  }) => Promise<AuthSession>;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
  updateAvatar: (avatarUrl: string | null) => Promise<void>;
}

const emptyDataset: AppDataset = {
  employees: [],
  projects: [],
  employeeProjects: [],
  attendance: [],
  productionEntries: [],
  productionApprovals: [],
  leaveRequests: [],
  auditLogs: [],
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [dataset, setDataset] = useState<AppDataset>(emptyDataset);

  const loadDatasetForSession = useCallback(async (activeSession: AuthSession | null) => {
    if (!activeSession) {
      setDataset(emptyDataset);
      return;
    }
    setLoadingData(true);
    try {
      const data = await dataService.fetchDataset(activeSession);
      setDataset(data);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const s = await dataService.getSession();
        if (!mounted) return;
        setSession(s);
        await loadDatasetForSession(s);
      } finally {
        if (mounted) setLoadingAuth(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadDatasetForSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const s = await dataService.signIn(email, password);
      setSession(s);
      await loadDatasetForSession(s);
      return s;
    },
    [loadDatasetForSession]
  );

  const initializeWorkspaceAdmin = useCallback(
    async (payload: { full_name: string; email: string; password: string }) => {
      const s = await dataService.initializeWorkspaceAdmin(payload);
      setSession(s);
      await loadDatasetForSession(s);
      return s;
    },
    [loadDatasetForSession]
  );

  const signOut = useCallback(async () => {
    await dataService.signOut();
    setSession(null);
    setDataset(emptyDataset);
  }, []);

  const refreshData = useCallback(async () => {
    await loadDatasetForSession(session);
  }, [loadDatasetForSession, session]);

  const updateAvatar = useCallback(
    async (avatarUrl: string | null) => {
      if (!session) return;
      const updatedProfile = await dataService.updateProfileAvatar(session, avatarUrl);
      setSession((prev) => (prev ? { ...prev, profile: updatedProfile } : prev));
    },
    [session]
  );

  return (
    <AppContext.Provider
      value={{
        session,
        loadingAuth,
        loadingData,
        dataset,
        signIn,
        initializeWorkspaceAdmin,
        signOut,
        refreshData,
        updateAvatar,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
