import React, { useEffect, useState } from 'react';
import { Ban, DoorClosed, DoorOpen, KeyRound, Lock, Power, Search, Shield, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { PublicPlayerSession, RoomSummary } from '../shared/types';
import { GAME_CATALOG } from '../shared/awaisBoardData';
import { IdentityBadge, RoleInlineTag } from '../components/IdentityBadge';

export const AdminDashboardPage: React.FC = () => {
  const { session, apiFetch, joinRoom, kickFromPlatform, kickFromRoom, terminateRoom } = usePlatform();
  const [players, setPlayers] = useState<PublicPlayerSession[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [globalLimit, setGlobalLimit] = useState(12);
  const [canChangePassword, setCanChangePassword] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmKick, setConfirmKick] = useState<{
    mode: 'platform' | 'room';
    target: PublicPlayerSession;
    roomId?: string;
  } | null>(null);
  const [confirmEndRoom, setConfirmEndRoom] = useState<RoomSummary | null>(null);
  const [endingRoom, setEndingRoom] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadOverview = async () => {
    try {
      const data = await apiFetch('/api/admin/overview');
      setPlayers(data.players || []);
      setRooms(data.rooms || []);
      setGlobalLimit(data.globalLimit || 12);
      setCanChangePassword(Boolean(data.canChangeOwnPassword));
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to load Admin overview.');
    }
  };

  useEffect(() => {
    if (session && (session.role === 'admin' || session.role === 'owner')) {
      loadOverview();
      const id = setInterval(loadOverview, 5000);
      return () => clearInterval(id);
    }
  }, [session?.sessionId]);

  if (!session || (session.role !== 'admin' && session.role !== 'owner')) {
    return (
      <div className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-6 text-sm text-red-700 dark:text-red-300">
        Access Denied: Admin authorization required.
      </div>
    );
  }

  const filteredPlayers = players.filter((p) =>
    p.username.toLowerCase().includes(search.trim().toLowerCase())
  );

  const executeKick = async () => {
    if (!confirmKick) return;
    setErrMsg(null);
    setStatusMsg(null);
    try {
      if (confirmKick.mode === 'platform') {
        await kickFromPlatform(confirmKick.target.sessionId);
        setStatusMsg(`${confirmKick.target.username} was removed from AWAIS WORLD.`);
      } else if (confirmKick.roomId) {
        await kickFromRoom(confirmKick.target.sessionId, confirmKick.roomId);
        setStatusMsg(`${confirmKick.target.username} was removed from room ${confirmKick.roomId}.`);
      }
      setConfirmKick(null);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err?.message || 'Kick action failed.');
      setConfirmKick(null);
    }
  };

  const handleAdminPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await apiFetch('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg('Admin password updated.');
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to update password.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-pink-600 dark:text-pink-400">
            <Shield className="w-4 h-4" />
            <span>Private Admin Moderation Console</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Admin Dashboard
          </h1>
        </div>
        <div className="font-mono text-xs px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {players.length} / {globalLimit} Active Users
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3.5 text-xs font-medium text-red-700 dark:text-red-300">
          {errMsg}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmKick && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-bold">Confirm Player Removal</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {confirmKick.mode === 'platform'
                ? `Kick "${confirmKick.target.username}" from the entire AWAIS WORLD platform? Their session will end immediately and their slot will be freed.`
                : `Kick "${confirmKick.target.username}" from room ${confirmKick.roomId}?`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmKick(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={executeKick}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Confirm Kick
              </button>
            </div>
          </div>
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
              End Room <strong>{confirmEndRoom.roomId}</strong> immediately? All occupants will be
              removed and old invite links or room codes will be permanently invalidated.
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
                  setErrMsg(null);
                  setStatusMsg(null);
                  try {
                    await terminateRoom(confirmEndRoom.roomId);
                    setStatusMsg(`Room ${confirmEndRoom.roomId} terminated.`);
                    setConfirmEndRoom(null);
                    await loadOverview();
                  } catch (e: any) {
                    setErrMsg(e?.message || 'Unable to terminate room.');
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

      {/* Connected Players Moderation */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            <span>Connected Players</span>
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search username..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredPlayers.map((p) => {
            const canKickThisUser =
              p.role === 'player' || (session.role === 'owner' && p.role === 'admin');
            return (
              <div
                key={p.sessionId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IdentityBadge role={p.role} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{p.username}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      <RoleInlineTag role={p.role} />
                      {' · '}
                      {p.currentRoomId
                        ? `Room ${p.currentRoomId} (${GAME_CATALOG.find((g) => g.id === p.currentGameId)?.title})`
                        : 'Lobby'}
                    </p>
                  </div>
                </div>

                {canKickThisUser && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {p.currentRoomId && (
                      <button
                        onClick={() =>
                          setConfirmKick({ mode: 'room', target: p, roomId: p.currentRoomId! })
                        }
                        className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-1"
                      >
                        <DoorClosed className="w-3.5 h-3.5" />
                        <span>Kick From Room</span>
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmKick({ mode: 'platform', target: p })}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Kick Sitewide</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Game Rooms */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold">Active Game Rooms ({rooms.length})</h2>
        {rooms.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No active rooms right now.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rooms.map((r) => (
              <div
                key={r.roomId}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold flex items-center gap-1.5">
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
                          setErrMsg(e?.message || 'Unable to enter room.')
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
                <div className="space-y-1.5">
                  {r.players.map((rp) => {
                    const fullTarget = players.find((pl) => pl.sessionId === rp.sessionId);
                    const canKick =
                      fullTarget &&
                      (rp.role === 'player' || (session.role === 'owner' && rp.role === 'admin'));
                    return (
                      <div key={rp.sessionId} className="flex items-center justify-between text-xs">
                        <span>
                          {rp.username} · <RoleInlineTag role={rp.role} />
                        </span>
                        {canKick && fullTarget && (
                          <button
                            onClick={() =>
                              setConfirmKick({ mode: 'room', target: fullTarget, roomId: r.roomId })
                            }
                            className="text-red-600 dark:text-red-400 hover:underline font-semibold"
                          >
                            Kick
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Admin Self-Password Change (Only if Owner enabled permission) */}
      {session.role === 'admin' && canChangePassword && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 max-w-md space-y-4">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-pink-500" />
            <span>Change Admin Password</span>
          </h2>
          <form onSubmit={handleAdminPasswordChange} className="space-y-3">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              required
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              required
              minLength={8}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold"
            >
              Update Password
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
