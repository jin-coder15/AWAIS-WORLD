import React, { useEffect, useState } from 'react';
import { Ban, Crown, DoorOpen, Eye, EyeOff, KeyRound, Lock, Power, Save, Shield, Sliders, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { GameId, PublicPlayerSession, RoomSummary } from '../shared/types';
import { GAME_CATALOG } from '../shared/awaisBoardData';
import { IdentityBadge, RoleInlineTag } from '../components/IdentityBadge';

export const OwnerDashboardPage: React.FC = () => {
  const { session, apiFetch, joinRoom, kickFromPlatform, kickFromRoom, terminateRoom, refreshStatus } = usePlatform();

  const [players, setPlayers] = useState<PublicPlayerSession[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [globalPlayerLimit, setGlobalPlayerLimit] = useState(12);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [allowPrivateRooms, setAllowPrivateRooms] = useState(true);
  const [announcementBanner, setAnnouncementBanner] = useState('');
  const [adminCanChangePassword, setAdminCanChangePassword] = useState(false);
  const [gameAvailability, setGameAvailability] = useState<Record<GameId, boolean>>({
    chess: true,
    'tic-tac-toe': true,
    'snake-arena': true,
    'awais-world': true,
  });
  const [adminUsernameDisplay, setAdminUsernameDisplay] = useState<string | null>(null);
  const [ownerEnvManaged, setOwnerEnvManaged] = useState(false);
  const [adminEnvManaged, setAdminEnvManaged] = useState(false);

  // Forms
  const [adminUserInput, setAdminUserInput] = useState('');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [newAdminUsernameInput, setNewAdminUsernameInput] = useState('');
  const [resetAdminPassInput, setResetAdminPassInput] = useState('');
  const [showResetAdminPass, setShowResetAdminPass] = useState(false);
  const [ownerCurrentPass, setOwnerCurrentPass] = useState('');
  const [ownerNewPass, setOwnerNewPass] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmEndRoom, setConfirmEndRoom] = useState<RoomSummary | null>(null);
  const [endingRoom, setEndingRoom] = useState(false);

  const loadOverview = async () => {
    try {
      const data = await apiFetch('/api/owner/overview');
      setPlayers(data.players || []);
      setRooms(data.rooms || []);
      setOwnerEnvManaged(Boolean(data.ownerEnvManaged));
      setAdminEnvManaged(Boolean(data.adminEnvManaged));
      if (data.settings) {
        setGlobalPlayerLimit(data.settings.globalPlayerLimit);
        setMaintenanceMode(data.settings.maintenanceMode);
        setAllowPrivateRooms(data.settings.allowPrivateRooms);
        setAnnouncementBanner(data.settings.announcementBanner || '');
        setAdminCanChangePassword(Boolean(data.settings.adminCanChangePassword));
        setGameAvailability(data.settings.gameAvailability);
        setAdminUsernameDisplay(data.settings.adminUsername || null);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Owner overview.');
    }
  };

  useEffect(() => {
    if (session?.role === 'owner') {
      loadOverview();
    }
  }, [session?.sessionId]);

  if (!session || session.role !== 'owner') {
    return (
      <div className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-6 text-sm text-red-700 dark:text-red-300">
        Access Denied: Owner authentication required.
      </div>
    );
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/api/owner/settings', {
        method: 'POST',
        body: JSON.stringify({
          globalPlayerLimit,
          maintenanceMode,
          allowPrivateRooms,
          announcementBanner,
          adminCanChangePassword,
          gameAvailability,
        }),
      });
      setNotice('Platform settings saved and broadcast.');
      await refreshStatus();
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings.');
    }
  };

  const handleSetAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const data = await apiFetch('/api/owner/set-admin', {
        method: 'POST',
        body: JSON.stringify({ username: adminUserInput, password: adminPassInput }),
      });
      setAdminUsernameDisplay(data.adminUsername);
      setAdminUserInput('');
      setAdminPassInput('');
      const revoked = Number(data.revokedAdminSessions || 0);
      setNotice(
        `Admin account configured for "${data.adminUsername}".${
          revoked > 0 ? ` Revoked ${revoked} active Admin session(s).` : ''
        }`
      );
      await refreshStatus();
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to configure Admin account.');
    }
  };

  const handleUpdateAdminUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const data = await apiFetch('/api/owner/update-admin-username', {
        method: 'POST',
        body: JSON.stringify({ newUsername: newAdminUsernameInput }),
      });
      setAdminUsernameDisplay(data.adminUsername);
      setNewAdminUsernameInput('');
      const revoked = Number(data.revokedAdminSessions || 0);
      setNotice(
        `Admin username updated to "${data.adminUsername}".${
          revoked > 0 ? ` Revoked ${revoked} active Admin session(s).` : ''
        }`
      );
      await refreshStatus();
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update Admin username.');
    }
  };

  const handleResetAdminPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const data = await apiFetch('/api/owner/reset-admin-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetAdminPassInput }),
      });
      setResetAdminPassInput('');
      const revoked = Number(data.revokedAdminSessions || 0);
      setNotice(
        `Admin password reset successfully.${
          revoked > 0 ? ` Revoked ${revoked} active Admin session(s).` : ''
        }`
      );
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to reset Admin password.');
    }
  };

  const handleRevokeAdminSessions = async () => {
    setNotice(null);
    setError(null);
    try {
      const data = await apiFetch('/api/owner/revoke-admin-sessions', {
        method: 'POST',
      });
      const revoked = Number(data.revokedAdminSessions || 0);
      setNotice(
        revoked > 0
          ? `Revoked ${revoked} active Admin session(s).`
          : 'No active Admin sessions to revoke.'
      );
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke Admin sessions.');
    }
  };

  const handleChangeOwnerPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/api/owner/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: ownerCurrentPass, newPassword: ownerNewPass }),
      });
      setOwnerCurrentPass('');
      setOwnerNewPass('');
      setNotice('Owner password updated securely.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update Owner password.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <Crown className="w-4 h-4" />
            <span>Highest Platform Authority</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Owner Dashboard
          </h1>
        </div>
        <div className="font-mono text-xs px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {players.length} / {globalPlayerLimit} Connected Globally
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3.5 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {confirmEndRoom && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!endingRoom) setConfirmEndRoom(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold text-red-600 dark:text-red-400">
              Terminate Room {confirmEndRoom.roomId}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              End Room <strong>{confirmEndRoom.roomId}</strong> now? All seated players and
              observers will be removed and old room codes/invite links will stop working permanently.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={endingRoom}
                onClick={() => setConfirmEndRoom(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={endingRoom}
                onClick={async () => {
                  setEndingRoom(true);
                  setError(null);
                  setNotice(null);
                  try {
                    await terminateRoom(confirmEndRoom.roomId);
                    setNotice(`Room ${confirmEndRoom.roomId} terminated.`);
                    setConfirmEndRoom(null);
                    await loadOverview();
                  } catch (e: any) {
                    setError(e?.message || 'Unable to terminate room.');
                    setConfirmEndRoom(null);
                  } finally {
                    setEndingRoom(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {endingRoom ? 'Terminating...' : 'Confirm End Room'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Platform Controls & Global Limit */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Platform Configuration &amp; Game Availability</span>
          </h2>
          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Configuration</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Global Simultaneous User Limit (Default: 12 = 1 Owner + 1 Admin + 10 Players)
            </label>
            <input
              type="number"
              min={2}
              max={100}
              value={globalPlayerLimit}
              onChange={(e) => setGlobalPlayerLimit(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Platform Announcement Banner
            </label>
            <input
              type="text"
              maxLength={200}
              value={announcementBanner}
              onChange={(e) => setAnnouncementBanner(e.target.value)}
              placeholder="Optional banner shown to all connected players..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="text-xs font-semibold">Maintenance Mode</span>
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="text-xs font-semibold">Allow Private Rooms</span>
            <input
              type="checkbox"
              checked={allowPrivateRooms}
              onChange={(e) => setAllowPrivateRooms(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="text-xs font-semibold">Admin Self-Password Reset</span>
            <input
              type="checkbox"
              checked={adminCanChangePassword}
              onChange={(e) => setAdminCanChangePassword(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>
        </div>

        <div>
          <p className="text-xs font-semibold mb-2.5">Approved Game Availability</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {GAME_CATALOG.map((g) => (
              <label
                key={g.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                <span className="text-xs font-medium">{g.title}</span>
                <input
                  type="checkbox"
                  checked={gameAvailability[g.id] ?? true}
                  onChange={(e) =>
                    setGameAvailability((prev) => ({ ...prev, [g.id]: e.target.checked }))
                  }
                  className="w-4 h-4 accent-amber-500"
                />
              </label>
            ))}
          </div>
        </div>
      </form>

      {/* Active Players & Rooms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-400" />
              <span>Active Connected Sessions</span>
            </h2>
            <button onClick={loadOverview} className="text-xs text-amber-600 dark:text-amber-400 hover:underline">
              Refresh
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {players.map((p) => (
              <div key={p.sessionId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IdentityBadge role={p.role} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{p.username}</p>
                    <p className="text-xs text-slate-500 truncate">
                      <RoleInlineTag role={p.role} />
                      {p.currentRoomId ? ` · Room ${p.currentRoomId}` : ' · Lobby'}
                    </p>
                  </div>
                </div>
                {p.role !== 'owner' && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {p.currentRoomId && (
                      <button
                        onClick={() =>
                          kickFromRoom(p.sessionId, p.currentRoomId!).then(loadOverview).catch((e) => setError(e.message))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-semibold text-amber-700 dark:text-amber-300"
                      >
                        Kick Room
                      </button>
                    )}
                    <button
                      onClick={() =>
                        kickFromPlatform(p.sessionId).then(loadOverview).catch((e) => setError(e.message))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Kick</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Active Rooms ({rooms.length})</h2>
          {rooms.length === 0 ? (
            <p className="text-xs text-slate-500">No rooms open.</p>
          ) : (
            <div className="space-y-3">
              {rooms.map((r) => (
                <div key={r.roomId} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold flex items-center gap-1.5">
                      {r.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                      <span>
                        {r.roomId} · {GAME_CATALOG.find((g) => g.id === r.gameId)?.title}
                      </span>
                      <span className="text-[11px] font-sans font-semibold text-slate-500">
                        ({r.isPrivate ? 'Private' : 'Public'})
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500">
                        {r.playerCount}/{r.maxPlayers} · {r.status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          joinRoom(r.roomId, undefined, { observe: true }).catch((e: any) =>
                            setError(e?.message || 'Unable to enter room.')
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center gap-1"
                      >
                        <DoorOpen className="w-3.5 h-3.5" />
                        <span>Enter Room</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEndRoom(r)}
                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>End Room</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Host: <span className="font-semibold text-slate-700 dark:text-slate-200">{r.hostUsername}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {r.players.map((rp) => (
                      <span
                        key={rp.sessionId}
                        className="text-xs px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <span>{rp.username}</span>
                        {rp.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() =>
                              kickFromRoom(rp.sessionId, r.roomId)
                                .then(loadOverview)
                                .catch((e: any) => setError(e?.message || 'Unable to kick from room.'))
                            }
                            className="text-red-600 dark:text-red-400 hover:underline font-semibold"
                          >
                            Kick
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Admin Credentials & Owner Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Shield className="w-4 h-4 text-pink-500 shrink-0" />
              <span>Admin Account Management</span>
            </h2>
            <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 max-w-full truncate">
              {adminUsernameDisplay ? `Current Admin: ${adminUsernameDisplay}` : 'Admin Not Configured'}
            </span>
          </div>

          {adminEnvManaged ? (
            <p className="text-xs text-slate-500">
              Admin credentials are managed via environment variables (ADMIN_USERNAME / ADMIN_PASSWORD).
            </p>
          ) : (
            <>
              <form onSubmit={handleSetAdmin} className="space-y-3">
                <p className="text-xs text-slate-500">
                  {adminUsernameDisplay
                    ? 'Replace Admin username and password together (or update individually below):'
                    : 'Create the single Admin account (username & password):'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={adminUserInput}
                    onChange={(e) => setAdminUserInput(e.target.value)}
                    placeholder="Admin username (3-24 chars)"
                    required
                    minLength={3}
                    maxLength={24}
                    autoComplete="off"
                    className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <div className="relative">
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      value={adminPassInput}
                      onChange={(e) => setAdminPassInput(e.target.value)}
                      placeholder="Admin password (8+ chars)"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="w-full min-w-0 pl-3.5 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((prev) => !prev)}
                      aria-label={showAdminPass ? 'Hide Admin password' : 'Show Admin password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                    >
                      {showAdminPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Username: 3–24 characters (letters, numbers, spaces, dots, underscores, or hyphens).
                </p>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  {adminUsernameDisplay ? 'Replace Admin Account' : 'Set Admin Account'}
                </button>
              </form>

              {adminUsernameDisplay && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                  <form onSubmit={handleUpdateAdminUsername} className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Change Admin Username
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2 w-full">
                      <input
                        type="text"
                        value={newAdminUsernameInput}
                        onChange={(e) => setNewAdminUsernameInput(e.target.value)}
                        placeholder={`New username (current: ${adminUsernameDisplay})`}
                        required
                        minLength={3}
                        maxLength={24}
                        autoComplete="off"
                        className="w-full min-w-0 flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                      <button
                        type="submit"
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Change Username
                      </button>
                    </div>
                  </form>

                  <form onSubmit={handleResetAdminPass} className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Reset Admin Password (Owner Override · No Previous Password Required)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2 w-full">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type={showResetAdminPass ? 'text' : 'password'}
                          value={resetAdminPassInput}
                          onChange={(e) => setResetAdminPassInput(e.target.value)}
                          placeholder="New Admin password (8+ chars)"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          className="w-full min-w-0 pl-3.5 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetAdminPass((prev) => !prev)}
                          aria-label={showResetAdminPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                        >
                          {showResetAdminPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Reset Password
                      </button>
                    </div>
                  </form>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    <span className="text-[11px] text-slate-500">
                      Any username or password update automatically signs out active Admin sessions.
                    </span>
                    <button
                      type="button"
                      onClick={handleRevokeAdminSessions}
                      className="w-full sm:w-auto px-3 py-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-600 dark:text-red-400 border border-red-500/20 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Revoke Admin Sessions
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-500" />
            <span>Owner Account Security</span>
          </h2>
          {ownerEnvManaged ? (
            <p className="text-xs text-slate-500">
              Owner credentials are managed by environment secrets (OWNER_USERNAME / OWNER_PASSWORD).
            </p>
          ) : (
            <form onSubmit={handleChangeOwnerPass} className="space-y-3">
              <input
                type="password"
                value={ownerCurrentPass}
                onChange={(e) => setOwnerCurrentPass(e.target.value)}
                placeholder="Current Owner password"
                required
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <input
                type="password"
                value={ownerNewPass}
                onChange={(e) => setOwnerNewPass(e.target.value)}
                placeholder="New Owner password (8+ chars)"
                required
                minLength={8}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold"
              >
                Update Owner Password
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
