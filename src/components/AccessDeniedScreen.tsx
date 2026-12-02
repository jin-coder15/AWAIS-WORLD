import React from 'react';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import { EntrancePath, usePlatform } from '../context/PlatformContext';

interface AccessDeniedScreenProps {
  attemptedPath: EntrancePath;
}

export const AccessDeniedScreen: React.FC<AccessDeniedScreenProps> = ({ attemptedPath }) => {
  const { session, navigateTo, setActiveNav, logout } = usePlatform();

  const handleReturn = () => {
    if (session?.role === 'admin') {
      setActiveNav('admin-dashboard');
      navigateTo('/admin');
    } else {
      setActiveNav('home');
      navigateTo('/play');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--awais-bg-canvas)] text-[var(--awais-text-primary)] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--awais-surface)] border border-red-500/35 rounded-3xl p-7 shadow-[var(--awais-shadow)] space-y-5 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/35 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-red-500 dark:text-red-400" />
        </div>

        <div className="space-y-1.5">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-red-600 dark:text-red-400">
            403 · Access Denied
          </p>
          <h1 className="font-display text-2xl font-extrabold text-[var(--awais-text-primary)]">
            Restricted Portal
          </h1>
          <p className="text-xs text-[var(--awais-text-secondary)] leading-relaxed">
            Your active session ({session?.username || 'Guest'}) does not have permission to access{' '}
            <span className="font-mono text-[var(--awais-text-primary)] font-semibold">
              {attemptedPath}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleReturn}
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {session?.role === 'admin' ? 'Return to Admin Portal' : 'Return to Player Arena'}
            </span>
          </button>

          <button
            type="button"
            onClick={logout}
            className="py-2.5 px-4 rounded-xl border border-[var(--awais-border-strong)] hover:bg-[var(--awais-surface-elevated)] text-[var(--awais-text-secondary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Session</span>
          </button>
        </div>
      </div>
    </div>
  );
};
