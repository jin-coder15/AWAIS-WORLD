import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Gamepad2,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { EntrancePath, usePlatform } from '../context/PlatformContext';
import { GoldenCrownIcon, SilverCrownIcon } from './IdentityBadge';

type EntryMode = 'hub' | 'owner' | 'admin' | 'player';

const AVATAR_OPTIONS = [
  { id: 'dragon-gold', label: 'Dragon Crest', badge: 'DRG' },
  { id: 'neon-fox', label: 'Arcade Fox', badge: 'FOX' },
  { id: 'cyber-owl', label: 'Arena Owl', badge: 'OWL' },
  { id: 'royal-knight', label: 'Arena Knight', badge: 'KNT' },
];

function initialModeFromPath(path: EntrancePath): EntryMode {
  if (path === '/owner') return 'owner';
  if (path === '/admin') return 'admin';
  return 'hub';
}

export const CommonEntranceScreen: React.FC = () => {
  const {
    currentPath,
    navigateTo,
    theme,
    setTheme,
    platformStatus,
    statusLoaded,
    statusError,
    refreshStatus,
    kickedMessage,
    clearKickedMessage,
    pendingInviteRoomCode,
    enterAsPlayer,
    bootstrapOwner,
    loginStaffPortal,
  } = usePlatform();

  const [mode, setMode] = useState<EntryMode>(() =>
    pendingInviteRoomCode ? 'player' : initialModeFromPath(currentPath)
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatarId, setAvatarId] = useState(AVATAR_OPTIONS[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingInviteRoomCode) {
      setMode('player');
    } else if (currentPath === '/owner') {
      setMode('owner');
    } else if (currentPath === '/admin') {
      setMode('admin');
    } else {
      setMode((prev) => (prev === 'owner' || prev === 'admin' ? 'hub' : prev));
    }
  }, [currentPath, pendingInviteRoomCode]);

  const activeUsers = platformStatus?.activeUsers ?? 0;
  const globalLimit = platformStatus?.globalLimit ?? 12;
  const isFull = Boolean(platformStatus?.isFull);
  const maintenanceMode = Boolean(platformStatus?.maintenanceMode);
  const ownerConfigured = Boolean(platformStatus?.ownerConfigured);
  const ownerEnvManaged = Boolean(platformStatus?.ownerEnvManaged);
  const adminConfigured = Boolean(platformStatus?.adminConfigured);
  const adminEnvManaged = Boolean(platformStatus?.adminEnvManaged);
  const statusPending = !statusLoaded && !platformStatus;
  const statusFailed = Boolean(statusError && !platformStatus);

  const switchMode = (next: EntryMode) => {
    setError(null);
    clearKickedMessage();
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setMode(next);
    if (next === 'owner') {
      navigateTo('/owner');
    } else if (next === 'admin') {
      navigateTo('/admin');
    } else {
      navigateTo('/play');
    }
  };

  const handlePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearKickedMessage();
    setSubmitting(true);
    try {
      await enterAsPlayer(username, avatarId);
    } catch (err: any) {
      setError(err?.message || 'Unable to enter AWAIS WORLD.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platformStatus) return;
    setError(null);
    clearKickedMessage();
    setSubmitting(true);
    try {
      if (!ownerConfigured) {
        await bootstrapOwner(username, password);
      } else {
        await loginStaffPortal('owner', username, password);
      }
    } catch (err: any) {
      setError(err?.message || 'Owner authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platformStatus || !adminConfigured) return;
    setError(null);
    clearKickedMessage();
    setSubmitting(true);
    try {
      await loginStaffPortal('admin', username, password);
    } catch (err: any) {
      setError(err?.message || 'Admin authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--awais-bg-canvas)] text-[var(--awais-text-primary)] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-x-clip transition-colors duration-200">
      {/* Gaming Hub Ambient Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-45 dark:opacity-90">
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[900px] h-[440px] rounded-full bg-amber-500/12 blur-[140px]" />
        <div className="absolute bottom-0 left-1/4 w-[520px] h-[320px] rounded-full bg-indigo-500/12 blur-[130px]" />
        <div className="absolute top-1/3 right-1/6 w-[420px] h-[280px] rounded-full bg-emerald-500/10 blur-[130px]" />
      </div>

      <div className="w-full max-w-4xl relative z-10 space-y-6">
        {/* Shared Brand, Capacity & Theme Switcher Header */}
        <header className="rounded-3xl bg-[var(--awais-surface)] border border-[var(--awais-border)] px-5 py-4 sm:px-8 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[var(--awais-shadow)]">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-gradient-to-br from-slate-200 via-amber-300 to-amber-500 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
              <GoldenCrownIcon className="w-7 h-7 sm:w-8 sm:h-8" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--awais-text-primary)] truncate">
                AWAIS WORLD
              </h1>
              <p className="text-xs sm:text-sm text-[var(--awais-text-muted)]">
                Real-Time Multiplayer Gaming Hub · 4 Independent Games
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0">
            <div className="text-left sm:text-right">
              <div className="inline-flex items-center gap-2 font-mono text-sm font-bold text-[var(--awais-text-primary)]">
                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {activeUsers} / {globalLimit} Connected
                </span>
              </div>
              <p className="text-[11px] text-[var(--awais-text-muted)]">
                1 Owner · 1 Admin · {platformStatus?.maxNormalPlayers ?? 10} Players
              </p>
            </div>

            {/* Entrance Theme Switcher (Dark Default / Optional Light) */}
            <div
              role="group"
              aria-label="Color theme"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--awais-surface-muted)] border border-[var(--awais-border)]"
            >
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  theme === 'dark'
                    ? 'bg-[var(--awais-surface-elevated)] text-white border border-[var(--awais-border-strong)] shadow-xs'
                    : 'text-[var(--awais-text-muted)] hover:text-[var(--awais-text-primary)]'
                }`}
              >
                <Moon className="w-3.5 h-3.5 text-amber-500" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 border border-slate-300 shadow-xs'
                    : 'text-[var(--awais-text-muted)] hover:text-[var(--awais-text-primary)]'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>Light</span>
              </button>
            </div>
          </div>
        </header>

        {pendingInviteRoomCode && (
          <div className="rounded-2xl bg-indigo-500/12 dark:bg-indigo-500/15 border border-indigo-500/35 px-5 py-3.5 text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
            <span>
              Room invite detected for{' '}
              <strong className="font-mono text-[var(--awais-text-primary)]">
                {pendingInviteRoomCode}
              </strong>
              . Choose a temporary player username below to join directly.
            </span>
          </div>
        )}

        {kickedMessage && (
          <div className="rounded-2xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-4 text-xs text-red-800 dark:text-red-200 font-medium">
            {kickedMessage}
          </div>
        )}

        {/* VIEW 1: COMMON STARTUP SELECTION (3 CLEAR ENTRY OPTIONS) */}
        {mode === 'hub' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {/* ENTRY OPTION 1 — OWNER LOGIN */}
            <section className="rounded-3xl p-[1px] bg-gradient-to-b from-slate-300/90 via-amber-400/75 to-amber-500/55 dark:from-slate-200/70 dark:via-amber-300/60 dark:to-amber-500/40 shadow-[var(--awais-shadow)] flex flex-col">
              <div className="flex-1 rounded-[23px] bg-[var(--awais-surface)] p-6 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-slate-200 via-amber-200 to-amber-500 flex items-center justify-center shadow-md shadow-amber-500/20 border border-amber-300/60">
                    <GoldenCrownIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                      Silver &amp; Gold Authority
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)] mt-1">
                      Owner Access
                    </h2>
                    <p className="text-xs text-[var(--awais-text-secondary)] leading-relaxed mt-2">
                      Private sovereign entrance for the AWAIS WORLD Owner. Full platform, game,
                      capacity, and Admin account control.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => switchMode('owner')}
                  className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-slate-200 via-amber-300 to-amber-500 hover:brightness-105 text-slate-950 font-display font-bold text-xs tracking-wide uppercase flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 border border-amber-400/40"
                >
                  <span>OWNER LOGIN</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* ENTRY OPTION 2 — ADMIN LOGIN */}
            <section className="rounded-3xl border border-amber-500/45 dark:border-amber-400/40 bg-[var(--awais-surface)] p-6 flex flex-col justify-between gap-6 shadow-[var(--awais-shadow)]">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 border border-amber-200/80 flex items-center justify-center shadow-md shadow-amber-500/20">
                  <Shield className="w-6 h-6 text-slate-950" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                    Moderation Security
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)] mt-1">
                    Admin Access
                  </h2>
                  <p className="text-xs text-[var(--awais-text-secondary)] leading-relaxed mt-2">
                    Dedicated moderation portal for the configured AWAIS WORLD Admin. Manage live
                    rooms and normal player sessions.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => switchMode('admin')}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-display font-bold text-xs tracking-wide uppercase flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20"
              >
                <span>ADMIN LOGIN</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </section>

            {/* ENTRY OPTION 3 — PLAYERS */}
            <section className="rounded-3xl border border-emerald-500/40 dark:border-emerald-400/35 bg-[var(--awais-surface)] dark:bg-gradient-to-br dark:from-[#1b2436] dark:via-[#1c263a] dark:to-[#1e2c48] p-6 flex flex-col justify-between gap-6 shadow-[var(--awais-shadow)]">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-sky-500 to-indigo-500 flex items-center justify-center shadow-md shadow-sky-500/20">
                  <Gamepad2 className="w-6 h-6 text-white" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                    Gaming Arena
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)] mt-1">
                    Players Arena
                  </h2>
                  <p className="text-xs text-[var(--awais-text-secondary)] leading-relaxed mt-2">
                    Jump into Chess, Tic Tac Toe, Snake IO, or AWAIS WORLD with a temporary
                    session username. No password or email required.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => switchMode('player')}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 via-sky-400 to-indigo-400 hover:brightness-105 text-slate-950 font-display font-bold text-xs tracking-wide uppercase flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/20"
              >
                <span>PLAYERS</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </section>
          </div>
        )}

        {/* VIEW 2: OWNER LOGIN / CLAIM FORM */}
        {mode === 'owner' && (
          <div className="max-w-md mx-auto rounded-3xl p-[1px] bg-gradient-to-b from-slate-300/90 via-amber-400/75 to-amber-500/55 dark:from-slate-200/70 dark:via-amber-300/60 dark:to-amber-500/40 shadow-[var(--awais-shadow)]">
            <div className="bg-[var(--awais-surface)] rounded-[23px] p-6 sm:p-8 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-slate-200 via-amber-200 to-amber-500 flex items-center justify-center border border-amber-300/60 shrink-0">
                    <GoldenCrownIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                      Silver &amp; Gold Portal
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)]">
                      {statusPending
                        ? 'Checking Owner Portal'
                        : statusFailed
                        ? 'Server Status Unavailable'
                        : ownerConfigured
                        ? 'Owner Login'
                        : 'Claim Owner Account'}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('hub')}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--awais-border)] bg-[var(--awais-surface-elevated)] text-xs font-semibold text-[var(--awais-text-secondary)] hover:text-[var(--awais-text-primary)] hover:border-[var(--awais-border-strong)] inline-flex items-center gap-1 transition-colors shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              </div>

              {statusPending && (
                <div className="rounded-xl bg-[var(--awais-surface-muted)] border border-[var(--awais-border)] p-4 text-xs text-[var(--awais-text-secondary)]">
                  Connecting to AWAIS WORLD backend...
                </div>
              )}

              {statusFailed && (
                <div className="rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-4 text-xs text-red-800 dark:text-red-200 space-y-3">
                  <p className="font-semibold">Unable to check Owner configuration:</p>
                  <p className="opacity-90">{statusError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshStatus()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 font-semibold transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {platformStatus && (
                <>
                  <p className="text-xs text-[var(--awais-text-muted)]">
                    {ownerConfigured
                      ? 'Enter your configured Owner username and password to open the private Owner Dashboard.'
                      : 'First-time setup: claim the sole Owner account for this AWAIS WORLD server.'}
                  </p>

                  {ownerConfigured && ownerEnvManaged && (
                    <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                      Owner access is currently controlled by server environment variables (
                      <span className="font-mono font-semibold">OWNER_USERNAME</span> &amp;{' '}
                      <span className="font-mono font-semibold">OWNER_PASSWORD</span>).
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-3.5 text-xs text-red-800 dark:text-red-200 space-y-1.5">
                      <p className="font-semibold">{error}</p>
                      {error === 'Invalid credentials.' && (
                        <p className="text-[11px] opacity-90 leading-relaxed">
                          {ownerEnvManaged
                            ? 'Check that your username and password match the OWNER_USERNAME and OWNER_PASSWORD variables configured on the server.'
                            : 'Verify both the exact Owner username (check if browser autofill filled a different name) and password saved in your database.'}
                        </p>
                      )}
                    </div>
                  )}

                  <form onSubmit={handleOwnerSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="awais_owner_username"
                        className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-1.5"
                      >
                        Owner Username
                      </label>
                      <input
                        id="awais_owner_username"
                        type="text"
                        name="awais_owner_username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Enter Owner username"
                        minLength={3}
                        maxLength={ownerConfigured ? 64 : 24}
                        required
                        autoComplete="off"
                        autoFocus
                        className="w-full px-4 py-3 rounded-xl border border-[var(--awais-border-strong)] bg-[var(--awais-input-bg)] text-sm text-[var(--awais-text-primary)] placeholder:text-[var(--awais-placeholder)] focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="awais_owner_password"
                        className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-1.5"
                      >
                        Owner Password
                      </label>
                      <div className="relative">
                        <input
                          id="awais_owner_password"
                          type={showPassword ? 'text' : 'password'}
                          name="awais_owner_password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            ownerConfigured ? 'Enter Owner password' : 'Minimum 8 characters'
                          }
                          minLength={ownerConfigured ? 1 : 8}
                          required
                          autoComplete={
                            ownerConfigured ? 'section-owner current-password' : 'new-password'
                          }
                          className="w-full pl-4 pr-11 py-3 rounded-xl border border-[var(--awais-border-strong)] bg-[var(--awais-input-bg)] text-sm text-[var(--awais-text-primary)] placeholder:text-[var(--awais-placeholder)] focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--awais-text-muted)] hover:text-[var(--awais-text-primary)] p-1 transition-colors"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-slate-200 via-amber-300 to-amber-500 hover:brightness-105 disabled:opacity-50 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'Authenticating...'
                          : ownerConfigured
                          ? 'Verify & Open Owner Dashboard'
                          : 'Claim Owner & Enter'}
                      </span>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* VIEW 3: ADMIN LOGIN FORM */}
        {mode === 'admin' && (
          <div className="max-w-md mx-auto rounded-3xl border border-amber-500/45 dark:border-amber-400/40 bg-[var(--awais-surface)] p-6 sm:p-8 space-y-5 shadow-[var(--awais-shadow)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 border border-amber-200/80 flex items-center justify-center shrink-0">
                  <SilverCrownIcon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                    Security Portal
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)]">
                    {statusPending
                      ? 'Checking Admin Portal'
                      : statusFailed
                      ? 'Server Status Unavailable'
                      : 'Admin Login'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode('hub')}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--awais-border)] bg-[var(--awais-surface-elevated)] text-xs font-semibold text-[var(--awais-text-secondary)] hover:text-[var(--awais-text-primary)] hover:border-[var(--awais-border-strong)] inline-flex items-center gap-1 transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            </div>

            {statusPending && (
              <div className="rounded-xl bg-[var(--awais-surface-muted)] border border-[var(--awais-border)] p-4 text-xs text-[var(--awais-text-secondary)]">
                Connecting to AWAIS WORLD backend...
              </div>
            )}

            {statusFailed && (
              <div className="rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-4 text-xs text-red-800 dark:text-red-200 space-y-3">
                <p className="font-semibold">Unable to check Admin configuration:</p>
                <p className="opacity-90">{statusError}</p>
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 font-semibold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {platformStatus && (
              <>
                <p className="text-xs text-[var(--awais-text-muted)]">
                  Sign in with the configured single Admin username and password.
                </p>

                {adminConfigured && adminEnvManaged && (
                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                    Admin access is currently controlled by server environment variables (
                    <span className="font-mono font-semibold">ADMIN_USERNAME</span> &amp;{' '}
                    <span className="font-mono font-semibold">ADMIN_PASSWORD</span>).
                  </div>
                )}

                {!adminConfigured && (
                  <div className="rounded-xl bg-[var(--awais-surface-muted)] border border-[var(--awais-border)] p-4 text-xs text-[var(--awais-text-secondary)] space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1.5">
                        <p className="font-semibold text-[var(--awais-text-primary)]">
                          Admin account is not initialized yet.
                        </p>
                        <p className="leading-relaxed">
                          Configure the single Admin username and password inside the{' '}
                          <strong>Owner Dashboard</strong>, or set{' '}
                          <span className="font-mono font-semibold">ADMIN_USERNAME</span> and{' '}
                          <span className="font-mono font-semibold">ADMIN_PASSWORD</span> in your
                          Vercel Environment Variables.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchMode('owner')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-900 dark:text-amber-200 font-semibold transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Go to Owner Access</span>
                    </button>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-3.5 text-xs text-red-800 dark:text-red-200 space-y-1.5">
                    <p className="font-semibold">{error}</p>
                    {error === 'Invalid credentials.' && (
                      <p className="text-[11px] opacity-90 leading-relaxed">
                        {adminEnvManaged
                          ? 'Check that your username and password match the ADMIN_USERNAME and ADMIN_PASSWORD variables configured on the server.'
                          : 'Verify both the exact Admin username and password saved in the Owner Dashboard (and check that browser autofill did not fill Owner credentials).'}
                      </p>
                    )}
                  </div>
                )}

                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="awais_admin_username"
                      className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-1.5"
                    >
                      Admin Username
                    </label>
                    <input
                      id="awais_admin_username"
                      type="text"
                      name="awais_admin_username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter Admin username"
                      maxLength={64}
                      required
                      disabled={!adminConfigured || submitting}
                      autoComplete="off"
                      autoFocus={adminConfigured}
                      className="w-full px-4 py-3 rounded-xl border border-[var(--awais-border-strong)] bg-[var(--awais-input-bg)] text-sm text-[var(--awais-text-primary)] placeholder:text-[var(--awais-placeholder)] focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-55"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="awais_admin_password"
                      className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-1.5"
                    >
                      Admin Password
                    </label>
                    <div className="relative">
                      <input
                        id="awais_admin_password"
                        type={showPassword ? 'text' : 'password'}
                        name="awais_admin_password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter Admin password"
                        required
                        disabled={!adminConfigured || submitting}
                        autoComplete="new-password"
                        className="w-full pl-4 pr-11 py-3 rounded-xl border border-[var(--awais-border-strong)] bg-[var(--awais-input-bg)] text-sm text-[var(--awais-text-primary)] placeholder:text-[var(--awais-placeholder)] focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-55"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        disabled={!adminConfigured}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--awais-text-muted)] hover:text-[var(--awais-text-primary)] disabled:opacity-40 p-1 transition-colors"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!adminConfigured || submitting}
                    className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 disabled:opacity-50 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20"
                  >
                    <Shield className="w-4 h-4" />
                    <span>{submitting ? 'Verifying...' : 'Verify & Open Admin Dashboard'}</span>
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        {/* VIEW 4: NORMAL PLAYERS TEMPORARY USERNAME ENTRY */}
        {mode === 'player' && (
          <div className="max-w-lg mx-auto rounded-3xl border border-emerald-500/40 dark:border-emerald-400/35 bg-[var(--awais-surface)] p-6 sm:p-8 space-y-5 shadow-[var(--awais-shadow)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 via-sky-500 to-indigo-500 flex items-center justify-center shrink-0">
                  <Gamepad2 className="w-6 h-6 text-white" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                    Players Arena
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-[var(--awais-text-primary)]">
                    Choose Temporary Username
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode('hub')}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--awais-border)] bg-[var(--awais-surface-elevated)] text-xs font-semibold text-[var(--awais-text-secondary)] hover:text-[var(--awais-text-primary)] hover:border-[var(--awais-border-strong)] inline-flex items-center gap-1 transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            </div>

            {maintenanceMode && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 p-3.5 text-xs text-amber-900 dark:text-amber-200 font-medium">
                AWAIS WORLD is currently in maintenance mode. Player entry is temporarily paused.
              </div>
            )}

            {isFull && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 p-3.5 text-xs text-amber-900 dark:text-amber-200 font-medium">
                AWAIS WORLD is currently full. Please try again later.
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-500/35 p-3.5 text-xs text-red-800 dark:text-red-200 font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handlePlayerSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="awais_player_username"
                  className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-1.5"
                >
                  Temporary Username
                </label>
                <input
                  id="awais_player_username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. AceStriker99"
                  minLength={2}
                  maxLength={20}
                  required
                  autoFocus
                  disabled={isFull || maintenanceMode}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--awais-border-strong)] bg-[var(--awais-input-bg)] text-sm text-[var(--awais-text-primary)] placeholder:text-[var(--awais-placeholder)] focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50"
                />
                <p className="mt-1.5 text-[11px] text-[var(--awais-text-muted)]">
                  2–20 characters. No password, email, or phone number required.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--awais-text-secondary)] mb-2">
                  Session Crest
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AVATAR_OPTIONS.map((av) => {
                    const selected = avatarId === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setAvatarId(av.id)}
                        aria-pressed={selected}
                        className={`p-2.5 rounded-xl border text-center transition-all ${
                          selected
                            ? 'border-emerald-500 dark:border-emerald-400 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 shadow-xs'
                            : 'border-[var(--awais-border)] bg-[var(--awais-surface-muted)] text-[var(--awais-text-secondary)] hover:border-[var(--awais-border-strong)] hover:text-[var(--awais-text-primary)]'
                        }`}
                      >
                        <span className="block font-mono text-xs font-bold">{av.badge}</span>
                        <span className="block text-[11px] mt-0.5 truncate">{av.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-[var(--awais-surface-muted)] border border-[var(--awais-border)] px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[var(--awais-text-secondary)]">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Temporary session only. Your username stays active across all 4 games while
                  connected and is automatically released when you leave.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting || isFull || maintenanceMode}
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-emerald-400 via-sky-400 to-indigo-400 hover:brightness-105 disabled:opacity-50 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/20"
              >
                <span>{submitting ? 'Entering Hub...' : 'Enter Gaming Hub'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
