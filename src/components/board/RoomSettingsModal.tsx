import React, { useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Copy,
  Crown,
  KeyRound,
  Lock,
  Power,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { RoomSummary, UserRole } from '../../shared/types';
import { buildRoomInviteLink } from '../RoomControlBanner';

interface RoomSettingsModalProps {
  open: boolean;
  room: RoomSummary;
  mySessionId: string;
  myRole: UserRole;
  onClose: () => void;
  onRevokeInvite: (roomId: string) => Promise<RoomSummary>;
  onRegenerateInvite: (roomId: string) => Promise<RoomSummary>;
  onTerminateRoom: (roomId: string) => Promise<void>;
}

export const RoomSettingsModal: React.FC<RoomSettingsModalProps> = ({
  open,
  room,
  mySessionId,
  myRole,
  onClose,
  onRevokeInvite,
  onRegenerateInvite,
  onTerminateRoom,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isHost = room.hostSessionId === mySessionId;
  const isStaff = myRole === 'owner' || myRole === 'admin';
  const invite = room.privateInvite;
  const inviteExpired = invite ? Date.now() > invite.expiresAt : false;
  const canManageInvite = Boolean(room.isPrivate && (isHost || isStaff) && invite);

  const copyLink = () => {
    const link = buildRoomInviteLink(room);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const copyCode = () => {
    const code = invite ? `${room.roomId}:${invite.token}` : room.roomId;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleRevoke = async () => {
    setError(null);
    setBusy(true);
    try {
      await onRevokeInvite(room.roomId);
    } catch (e: any) {
      setError(e?.message || 'Unable to revoke invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    setError(null);
    setBusy(true);
    try {
      await onRegenerateInvite(room.roomId);
    } catch (e: any) {
      setError(e?.message || 'Unable to generate new invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleTerminate = async () => {
    setError(null);
    setBusy(true);
    try {
      await onTerminateRoom(room.roomId);
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Unable to terminate room.');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto card-reveal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Settings className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold truncate">Room Settings</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                Room {room.roomId} · {room.isPrivate ? 'Private' : 'Public'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close room settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Host & Capacity Summary */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-500" />
              <span>Active Room Host</span>
            </span>
            <span className="font-bold text-slate-900 dark:text-white truncate">
              {room.hostUsername} {isHost && '(You)'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-500" />
              <span>Seated Players</span>
            </span>
            <span className="font-mono font-bold">
              {room.playerCount}/{room.maxPlayers}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-indigo-500" />
              <span>Host Priority</span>
            </span>
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Owner &gt; Admin &gt; Player
            </span>
          </div>
        </div>

        {/* Invitation Controls */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-500" />
              <span>Room Invitation</span>
            </span>
            {room.isPrivate && invite && (
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  invite.revoked || inviteExpired
                    ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {invite.revoked ? 'REVOKED' : inviteExpired ? 'EXPIRED' : 'ACTIVE'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={copyLink}
              disabled={Boolean(room.isPrivate && (invite?.revoked || inviteExpired))}
              className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={copyCode}
              disabled={Boolean(room.isPrivate && (invite?.revoked || inviteExpired))}
              className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Code Copied' : 'Copy Code'}</span>
            </button>
          </div>

          {canManageInvite && invite && (
            <div className="flex gap-2 pt-1">
              {!invite.revoked && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRevoke}
                  className="flex-1 py-1.5 px-3 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleRegenerate}
                className="flex-1 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center justify-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>New Invite</span>
              </button>
            </div>
          )}
        </div>

        {/* Tabletop Rules Summary */}
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3.5 space-y-1.5 text-xs">
          <p className="font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>AWAIS WORLD Rules</span>
          </p>
          <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
            <li>• 60s server-authoritative timer per turn phase; +60s vote unlocks at &le;20s.</li>
            <li>• Passing or landing on GO awards $200. Rolling 3 doubles in a row sends you to Jail.</li>
            <li>• Unbought properties enter live table auction. Full color groups unlock houses &amp; hotels.</li>
          </ul>
        </div>

        {error && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {/* Owner/Admin Permanent Termination */}
        {isStaff && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            {!confirmTerminate ? (
              <button
                type="button"
                onClick={() => setConfirmTerminate(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-red-600/10 hover:bg-red-600/20 text-red-600 dark:text-red-400 border border-red-500/30 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Terminate Room Permanently</span>
              </button>
            ) : (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-red-800 dark:text-red-200">
                  Confirm terminating Room {room.roomId}? All players will be removed and old invite
                  links will be permanently blocked.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmTerminate(false)}
                    className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleTerminate}
                    className="flex-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold"
                  >
                    {busy ? 'Ending...' : 'Confirm End Room'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
