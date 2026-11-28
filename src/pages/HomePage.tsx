import React, { useState } from 'react';
import { ArrowRight, DoorOpen, Gamepad2, Lock, Plus, Users } from 'lucide-react';
import { GAME_CATALOG } from '../shared/awaisBoardData';
import { usePlatform } from '../context/PlatformContext';
import { IdentityBadge, RoleInlineTag } from '../components/IdentityBadge';

export const HomePage: React.FC = () => {
  const {
    session,
    platformStatus,
    activePlayers,
    rooms,
    notifications,
    setActiveNav,
    openGameDetails,
    createRoom,
    joinRoom,
  } = usePlatform();

  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [busyGameId, setBusyGameId] = useState<string | null>(null);

  if (!session) return null;

  const featuredGames = GAME_CATALOG.filter((g) => g.featured);

  const handleQuickCreate = async (gameId: typeof GAME_CATALOG[number]['id']) => {
    setJoinError(null);
    setBusyGameId(gameId);
    try {
      await createRoom(gameId, false);
      setActiveNav('games');
    } catch (err: any) {
      setJoinError(err?.message || 'Unable to create room.');
    } finally {
      setBusyGameId(null);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    if (!joinCode.trim()) return;
    try {
      await joinRoom(joinCode);
      setActiveNav('games');
    } catch (err: any) {
      setJoinError(err?.message || 'Room not found.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Welcome & Quick Join Header */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-3">
              <IdentityBadge role={session.role} size="lg" />
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Welcome to AWAIS WORLD
                </p>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-balance">
                    {session.username}
                  </h1>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <RoleInlineTag role={session.role} />
                </div>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Launch real-time multiplayer rooms across four separate games: Chess with Awais, Tic Tac Toe with Awais, Snake IO, and the 40-space AWAIS WORLD property trading game.
            </p>
          </div>

          <form onSubmit={handleJoinByCode} className="w-full lg:w-auto lg:min-w-[340px] min-w-0 space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Join Room by Code or Invite Link
            </label>
            <div className="flex flex-col sm:flex-row gap-2 w-full">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="e.g. AW4K9M or paste invite link"
                className="w-full min-w-0 flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
              >
                <DoorOpen className="w-4 h-4" />
                <span>Join</span>
              </button>
            </div>
            {joinError && (
              <p className="text-xs text-red-600 dark:text-red-400">{joinError}</p>
            )}
          </form>
        </div>
      </section>

      {/* Featured Playable Titles */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight">Multiplayer Games</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Four independent real-time multiplayer arenas ready to play now
            </p>
          </div>
          <button
            onClick={() => setActiveNav('games')}
            className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Open Game Library</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {featuredGames.map((game) => {
            const enabled = platformStatus?.gameAvailability?.[game.id] ?? true;
            return (
              <article
                key={game.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
              >
                <div
                  onClick={() => openGameDetails(game.id)}
                  className="relative aspect-[4/3] bg-slate-800 overflow-hidden cursor-pointer group"
                >
                  <img
                    src={game.artworkUrl}
                    alt={game.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <p className="text-xs text-slate-200">
                      {game.category} · {game.capacityLabel}
                    </p>
                    <h3 className="font-display text-2xl font-extrabold tracking-tight mt-0.5">
                      {game.title}
                    </h3>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {game.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      onClick={() => handleQuickCreate(game.id)}
                      disabled={!enabled || busyGameId === game.id}
                      className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{enabled ? 'Create Room' : 'Disabled by Owner'}</span>
                    </button>
                    <button
                      onClick={() => openGameDetails(game.id)}
                      className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Complete Approved Library Preview + Live Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* All 6 Games Summary */}
        <section className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Approved Game Library</h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {GAME_CATALOG.length} Titles
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {GAME_CATALOG.map((game) => (
              <div
                key={game.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={game.artworkUrl}
                    alt={game.title}
                    referrerPolicy="no-referrer"
                    className="w-14 h-11 rounded-lg object-cover bg-slate-800 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{game.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {game.category} · {game.capacityLabel} ·{' '}
                      {game.status === 'playable' ? 'Live Multiplayer' : 'Coming Soon'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => openGameDetails(game.id)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Open
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Live Rooms & Connected Players */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold">Live Rooms</h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {rooms.length} Active
              </span>
            </div>

            {rooms.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No public rooms open right now. Create a room from any playable game to begin.
              </p>
            ) : (
              <div className="space-y-2">
                {rooms.map((room) => (
                  <div
                    key={room.roomId}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold flex items-center gap-1.5">
                        {room.isPrivate && <Lock className="w-3 h-3 text-amber-500" />}
                        <span>{room.roomId}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {GAME_CATALOG.find((g) => g.id === room.gameId)?.title} · {room.playerCount}/{room.maxPlayers}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setJoinError(null);
                        joinRoom(room.roomId)
                          .then(() => setActiveNav('games'))
                          .catch((err: any) =>
                            setJoinError(err?.message || 'Unable to join room.')
                          );
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-slate-400" />
                <span>Connected Players</span>
              </h3>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {activePlayers.length}/{platformStatus?.globalLimit ?? 12}
              </span>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {activePlayers.map((p) => (
                <div key={p.sessionId} className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium truncate">{p.username}</span>
                  <RoleInlineTag role={p.role} />
                </div>
              ))}
            </div>
          </div>

          {notifications.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Gamepad2 className="w-4 h-4 text-slate-400" />
                  <span>Recent Activity</span>
                </h3>
                <button
                  onClick={() => setActiveNav('notifications')}
                  className="text-xs text-amber-600 dark:text-amber-400 hover:underline"
                >
                  All
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {notifications[0].title}: {notifications[0].message}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
