import React, { useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Crown,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  X,
} from 'lucide-react';
import { RoomSummary } from '../shared/types';
import { usePlatform } from '../context/PlatformContext';

export function buildRoomInviteLink(room: RoomSummary): string {
  if (room.isPrivate && room.privateInvite?.token) {
    return `${window.location.origin}/?room=${encodeURIComponent(room.roomId)}&invite=${encodeURIComponent(room.privateInvite.token)}`;
  }
  return `${window.location.origin}/?room=${encodeURIComponent(room.roomId)}`;
}

export const RoomSyncFallback: React.FC<{ gameTitle: string }> = ({ gameTitle }) => {
  const { currentRoom, wsConnected, syncCurrentRoom, leaveRoom } = usePlatform();
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const handleRetry = async () => {
    setSyncError(null);
    setSyncing(true);
    try {
      await syncCurrentRoom();
    } catch (err: any) {
      setSyncError(err?.message || 'Unable to retrieve room state from server.');
    } finally {
      setSyncing(false);
    }
  };

  React.useEffect(() => {
    handleRetry();
  }, [currentRoom?.roomId]);

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 max-w-lg mx-auto text-center space-y-4">
      <h2 className="font-display text-xl font-bold">{gameTitle}</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {wsConnected
          ? `Synchronizing Room ${currentRoom?.roomId || ''} state with server...`
          : `Reconnecting live socket and loading Room ${currentRoom?.roomId || ''} state...`}
      </p>
      {syncError && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
          {syncError}
        </div>
      )}
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleRetry}
          disabled={syncing}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing...' : 'Retry Sync'}</span>
        </button>
        <button
          type="button"
          onClick={leaveRoom}
          className="px-4 py-2 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Leave Room</span>
        </button>
      </div>
    </div>
  );
};

export const RoomStatusBanners: React.FC = () => {
  const {
    session,
    currentRoom,
    revokeRoomInvite,
    regenerateRoomInvite,
    terminateRoom,
  } = usePlatform();

  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showTerminateConfirm, setShowTerminateConfirm] = useState(false);
  const [terminating, setTerminating] = useState(false);

  if (!session || !currentRoom) return null;

  const isObserver = Boolean(
    currentRoom.observers?.some((o) => o.sessionId === session.sessionId)
  );
  const isHost = currentRoom.hostSessionId === session.sessionId;
  const isStaff = session.role === 'owner' || session.role === 'admin';
  const invite = currentRoom.privateInvite;
  const inviteExpired = invite ? Date.now() > invite.expiresAt : false;
  const showInvitePanel = Boolean(currentRoom.isPrivate && (isHost || isStaff) && invite);

  if (!isObserver && !showInvitePanel && !isStaff) {
    return null;
  }

  const inviteCodeCombined = invite ? `${currentRoom.roomId}:${invite.token}` : currentRoom.roomId;

  const copyCombinedCode = () => {
    navigator.clipboard?.writeText(inviteCodeCombined).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleRevoke = async () => {
    setErr(null);
    setBusy(true);
    try {
      await revokeRoomInvite(currentRoom.roomId);
    } catch (e: any) {
      setErr(e?.message || 'Unable to revoke invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    setErr(null);
    setBusy(true);
    try {
      await regenerateRoomInvite(currentRoom.roomId);
    } catch (e: any) {
      setErr(e?.message || 'Unable to regenerate invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleTerminateConfirm = async () => {
    setErr(null);
    setTerminating(true);
    try {
      await terminateRoom(currentRoom.roomId);
      setShowTerminateConfirm(false);
    } catch (e: any) {
      setErr(e?.message || 'Unable to terminate room.');
    } finally {
      setTerminating(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {isStaff && (
        <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/30 px-4 py-2.5 text-xs text-indigo-800 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {isObserver ? (
              <Eye className="w-4 h-4 text-indigo-500 shrink-0" />
            ) : (
              <Crown className="w-4 h-4 text-amber-500 shrink-0" />
            )}
            <span>
              {isObserver ? (
                <>
                  <strong>Staff Inspector Mode:</strong> Viewing Room {currentRoom.roomId} (Host:{' '}
                  <strong>{currentRoom.hostUsername}</strong>). Leaving will not disrupt the match.
                </>
              ) : (
                <>
                  <strong>Staff Host Authority:</strong> You hold active host control for Room{' '}
                  {currentRoom.roomId}.
                </>
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setErr(null);
              setShowTerminateConfirm(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Power className="w-3.5 h-3.5" />
            <span>End Room</span>
          </button>
        </div>
      )}

      {showInvitePanel && invite && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Private Room Invitation</span>
              <span
                className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                  invite.revoked || inviteExpired
                    ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                    : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {invite.revoked ? 'REVOKED' : inviteExpired ? 'EXPIRED' : 'ACTIVE'}
              </span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono truncate">
              Invite Code: {inviteCodeCombined}
            </p>
            {err && <p className="text-[11px] text-red-600 dark:text-red-400">{err}</p>}
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={copyCombinedCode}
              disabled={invite.revoked || inviteExpired}
              className="px-3 py-1.5 rounded-lg border border-amber-400/50 text-xs font-semibold hover:bg-amber-500/15 disabled:opacity-50 flex items-center gap-1.5"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCode ? 'Code Copied' : 'Copy Invite Code'}</span>
            </button>

            {!invite.revoked && (
              <button
                type="button"
                onClick={handleRevoke}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 flex items-center gap-1"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Revoke</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRegenerate}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>New Invite</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirm Room Termination Modal */}
      {showTerminateConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!terminating) setShowTerminateConfirm(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold text-red-600 dark:text-red-400">
                  Terminate Room {currentRoom.roomId}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Permanent Room Closure
                </p>
              </div>
              <button
                type="button"
                disabled={terminating}
                onClick={() => setShowTerminateConfirm(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will immediately end the match, remove all players from Room{' '}
              <strong>{currentRoom.roomId}</strong>, and permanently invalidate its room code and
              invitation links.
            </p>
            {err && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">{err}</p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={terminating}
                onClick={() => setShowTerminateConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={terminating}
                onClick={handleTerminateConfirm}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {terminating ? 'Ending Room...' : 'Confirm End Room'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

