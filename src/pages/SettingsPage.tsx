import React from 'react';
import { Accessibility, LogOut, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { IdentityBadge } from '../components/IdentityBadge';

export const SettingsPage: React.FC = () => {
  const {
    session,
    theme,
    setTheme,
    soundEnabled,
    setSoundEnabled,
    reducedMotion,
    setReducedMotion,
    logout,
  } = usePlatform();

  if (!session) return null;

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Personal display, audio, accessibility, and session preferences.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {theme === 'dark' ? (
              <Moon className="w-5 h-5 text-amber-500 shrink-0" />
            ) : (
              <Sun className="w-5 h-5 text-amber-500 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold">Color Theme</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between Dark Mode and Light Mode across all pages.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 self-start sm:self-auto">
            <button
              onClick={() => setTheme('light')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Light
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                theme === 'dark'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Dark
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {soundEnabled ? (
              <Volume2 className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <VolumeX className="w-5 h-5 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold">Game &amp; Notification Sound Effects</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synthesized audio cues for dice rolls, coin transfers, entries, and victories.
              </p>
            </div>
          </div>

          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto ${
              soundEnabled
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {soundEnabled ? 'Sound On' : 'Muted'}
          </button>
        </div>

        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Accessibility className="w-5 h-5 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Reduced Motion</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Minimize entrance animations on overlays and popups.
              </p>
            </div>
          </div>

          <button
            onClick={() => setReducedMotion(!reducedMotion)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto ${
              reducedMotion
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {reducedMotion ? 'Enabled' : 'Standard'}
          </button>
        </div>
      </section>

      {/* Session Info */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <IdentityBadge role={session.role} size="md" />
          <div>
            <p className="text-sm font-semibold">{session.username}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active Session · Leaving releases your username and global slot immediately.
            </p>
          </div>
        </div>

        <button
          onClick={logout}
          className="px-4 py-2 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>End Session</span>
        </button>
      </section>
    </div>
  );
};
