import React, { useState } from 'react';
import { Check, Copy, Link2, Lock, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { IdentityBadge, RoleInlineTag } from '../components/IdentityBadge';
import { GAME_CATALOG } from '../shared/awaisBoardData';

export const FriendsPage: React.FC = () => {
  const { session, activePlayers, currentRoom, createRoom, joinRoom, setActiveNav } = usePlatform();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!session) return null;

  const inviteUrl = currentRoom
    ? `${window.location.origin}/?room=${encodeURIComponent(currentRoom.roomId)}`
    : null;

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleQuickPrivateRoom = async (
    gameId: 'chess' | 'tic-tac-toe' | 'snake-arena' | 'awais-world'
  ) => {
    setError(null);
    try {
      await createRoom(gameId, true);
    } catch (err: any) {
      setError(err?.message || 'Unable to create private room.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Friends &amp; Invitations
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Find currently connected players and share private room invitations across devices.
        </p>
      </div>

      {/* Private Room Invite Box */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-amber-500" />
              <span>Private Room Invitation</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Share your room code or invite link so friends on other devices and networks can join directly.
            </p>
          </div>
          {!currentRoom && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => handleQuickPrivateRoom('chess')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                New Chess Room
              </button>
              <button
                onClick={() => handleQuickPrivateRoom('tic-tac-toe')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                New Tic Tac Toe Room
              </button>
              <button
                onClick={() => handleQuickPrivateRoom('snake-arena')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                New Snake IO Room
              </button>
              <button
                onClick={() => handleQuickPrivateRoom('awais-world')}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold whitespace-nowrap"
              >
                New AWAIS WORLD Room
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        {currentRoom && inviteUrl ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Room Code</p>
                <p className="font-mono text-lg font-bold flex items-center gap-1.5 truncate">
                  {currentRoom.isPrivate && <Lock className="w-4 h-4 text-amber-500 shrink-0" />}
                  <span>{currentRoom.roomId}</span>
                </p>
              </div>
              <button
                onClick={() => copyText('code', currentRoom.roomId)}
                className="w-full sm:w-auto px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'code' ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Invitation Link</p>
                <p className="font-mono text-xs truncate">{inviteUrl}</p>
              </div>
              <button
                onClick={() => copyText('link', inviteUrl)}
                className="w-full sm:w-auto px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
              >
                {copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'link' ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            You are not currently in a room. Create a private room above to generate a live invitation link and room code.
          </p>
        )}
      </section>

      {/* Currently Connected Players (Real Backend Sessions Only) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            <span>Currently Connected Players</span>
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {activePlayers.length} Online
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {activePlayers.map((p) => (
            <div
              key={p.sessionId}
              className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <IdentityBadge role={p.role} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {p.username}
                    {p.sessionId === session.sessionId && (
                      <span className="ml-1.5 text-xs font-normal text-slate-500">(You)</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    <RoleInlineTag role={p.role} />
                    {p.currentGameId && (
                      <>
                        {' · '}
                        {GAME_CATALOG.find((g) => g.id === p.currentGameId)?.title} ({p.currentRoomId})
                      </>
                    )}
                  </p>
                </div>
              </div>

              {p.currentRoomId && p.currentRoomId !== currentRoom?.roomId && (
                <button
                  onClick={() => joinRoom(p.currentRoomId!).then(() => setActiveNav('games')).catch(() => {})}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Join Room
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Honest Availability Notice for Permanent Friend Lists */}
      <section className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        <strong className="text-slate-800 dark:text-slate-200">Privacy &amp; Friend List Status:</strong>{' '}
        Persistent friend requests and saved contact lists are Not Connected, as AWAIS WORLD uses temporary session usernames without permanent player accounts or relationship databases. Use room codes and shareable links above to invite friends across any device.
      </section>
    </div>
  );
};
