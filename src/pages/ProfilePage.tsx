import React from 'react';
import { Clock, ShieldAlert } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { IdentityBadge, RoleInlineTag } from '../components/IdentityBadge';
import { GAME_CATALOG } from '../shared/awaisBoardData';

export const ProfilePage: React.FC = () => {
  const { session, currentRoom, wsConnected } = usePlatform();

  if (!session) return null;

  const gameTitle = currentRoom
    ? GAME_CATALOG.find((g) => g.id === currentRoom.gameId)?.title
    : null;

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Player Profile
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Current active session identity and room status.
        </p>
      </div>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex items-center gap-4">
          <IdentityBadge role={session.role} size="lg" />
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold truncate">{session.username}</h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <RoleInlineTag role={session.role} />
              <span aria-hidden="true">·</span>
              <span>{wsConnected ? 'Connected' : 'Reconnecting'}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-sm">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Session Started</p>
            <p className="font-mono text-sm font-medium mt-0.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{new Date(session.connectedAt).toLocaleTimeString()}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Current Room / Game</p>
            <p className="text-sm font-medium mt-0.5">
              {currentRoom ? `${gameTitle} (${currentRoom.roomId})` : 'In Platform Lobby'}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-5 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
          <p className="font-semibold text-slate-800 dark:text-slate-100">
            Temporary Identity &amp; Zero Match History Policy
          </p>
          {session.role === 'player' ? (
            <p>
              Normal player usernames are temporary and passwordless. They are not permanently verified accounts—when your session expires or disconnects, this username is released and another player may use it in a later session.
            </p>
          ) : (
            <p>
              Your staff identity ({session.role === 'owner' ? 'Owner Golden Crown' : 'Admin Silver Crown'}) is verified on the backend.
            </p>
          )}
          <p>
            AWAIS WORLD does not store permanent wins, losses, draws, match history, or player performance statistics.
          </p>
        </div>
      </section>
    </div>
  );
};
