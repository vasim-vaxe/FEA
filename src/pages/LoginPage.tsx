import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { isFirebaseConfigured, firebaseProjectId } from '../lib/firebase';

export function LoginPage() {
  const { signIn, initializeWorkspaceAdmin } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'setup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session =
        mode === 'setup'
          ? await initializeWorkspaceAdmin({ full_name: fullName, email, password })
          : await signIn(email, password);
      navigate(session.profile.role === 'admin' ? '/admin' : '/employee', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div
      className="min-h-screen relative flex flex-col justify-center items-center p-6 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
    >
      {/* Subtle light overlay for crisp readability */}
      <div className="absolute inset-0 bg-white/45 backdrop-blur-[2px]" />

      <div className="relative z-10 w-full max-w-[390px] space-y-5 animate-page-in">
        {/* Auth Card */}
        <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-[#E5E7EB] p-6 sm:p-7 shadow-lg space-y-5">
          {/* Brand Header */}
          <div className="flex flex-col items-center text-center">
            <img
              src="/logo.png"
              alt="Falah"
              className="h-14 w-auto object-contain mb-3.5"
            />
            <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
              Sign in to Falah
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              Rebar detailing attendance &amp; metric-ton productivity
            </p>
          </div>

          {!isFirebaseConfigured && (
            <div className="rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#111827]">Demo Workspace</span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                  Local Storage
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('admin@rebarflow.in', 'Admin@123')}
                  className="px-2.5 py-1.5 rounded-md bg-white border border-[#E5E7EB] text-[11px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
                >
                  Admin Demo
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('arjun.mehta@rebarflow.in', 'Employee@123')}
                  className="px-2.5 py-1.5 rounded-md bg-white border border-[#E5E7EB] text-[11px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
                >
                  Employee Demo
                </button>
              </div>
            </div>
          )}

          {isFirebaseConfigured && (
            <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] px-3 py-2 text-[11px]">
              <span className="text-[#64748B]">
                Firebase:{' '}
                <strong className="font-mono text-[#111827]">{firebaseProjectId}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode((m) => (m === 'signin' ? 'setup' : 'signin'));
                  setError('');
                }}
                className="font-medium text-[#2563EB] hover:underline"
              >
                {mode === 'signin' ? 'First-time admin setup' : 'Back to sign in'}
              </button>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs text-[#DC2626]">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'setup' && (
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Admin Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rajesh Sharma"
                  className="w-full px-3 min-h-[42px] rounded-lg border border-[#E5E7EB] bg-white text-sm text-[#111827] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] transition-colors"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 min-h-[42px] rounded-lg border border-[#E5E7EB] bg-white text-sm text-[#111827] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'setup' ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 min-h-[42px] rounded-lg border border-[#E5E7EB] bg-white text-sm text-[#111827] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-[#111827] hover:bg-black text-white text-xs font-medium transition-colors disabled:opacity-50"
            >
              <span>
                {loading
                  ? mode === 'setup'
                    ? 'Creating admin...'
                    : 'Signing in...'
                  : mode === 'setup'
                    ? 'Create Workspace Admin'
                    : 'Continue'}
              </span>
              {!loading && <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] font-medium text-[#111827]/80">
          Timezone: Asia/Kolkata (IST) • Role-based access enabled
        </p>
      </div>
    </div>
  );
}
