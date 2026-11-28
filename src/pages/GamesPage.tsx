import React, { useState } from 'react';
import { DoorOpen, Lock, Plus, Users } from 'lucide-react';
import { GAME_CATALOG } from '../shared/awaisBoardData';
import { GameId } from '../shared/types';
import { usePlatform } from '../context/PlatformContext';
import { SnakeArenaGame } from '../games/SnakeArenaGame';
import { AwaisWorldBoardGame } from '../games/AwaisWorldBoardGame';
import { ChessGame } from '../games/ChessGame';
import { TicTacToeGame } from '../games/TicTacToeGame';

export const GamesPage: React.FC = () => {
  const {
    currentRoom,
    rooms,
    platformStatus,
    createRoom,
    joinRoom,
    openGameDetails,
  } = usePlatform();

  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<GameId | null>(null);

  // Render each game completely independently when seated in its room!
  if (currentRoom) {
    if (currentRoom.gameId === 'chess') {
      return <ChessGame />;
    }
    if (currentRoom.gameId === 'tic-tac-toe') {
      return <TicTacToeGame />;
    }
    if (currentRoom.gameId === 'snake-arena') {
      return <SnakeArenaGame />;
    }
    if (currentRoom.gameId === 'awais-world') {
      return <AwaisWorldBoardGame />;
    }
  }

  const handlePlay = async (gameId: GameId, isPrivate: boolean) => {
    setError(null);
    setBusyId(gameId);
    try {
      await createRoom(gameId, isPrivate);
    } catch (err: any) {
      setError(err?.message || 'Unable to start room.');
    } finally {
      setBusyId(null);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!joinCode.trim()) return;
    try {
      await joinRoom(joinCode);
    } catch (err: any) {
      setError(err?.message || 'Unable to join room.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Game Library
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Four independent real-time multiplayer games inside AWAIS WORLD.
          </p>
        </div>

        <form onSubmit={handleJoin} className="flex flex-col sm:flex-row gap-2 w-full md:w-auto min-w-0">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Code or invite link..."
            className="w-full min-w-0 flex-1 md:w-64 px-3.5 py-2.5 sm:py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <DoorOpen className="w-4 h-4" />
            <span>Join Room</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 4 Approved Independent Games Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {GAME_CATALOG.map((game) => {
          const isEnabled = platformStatus?.gameAvailability?.[game.id] ?? true;
          const isPlayable = game.status === 'playable' && isEnabled;

          return (
            <article
              key={game.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
            >
              <div
                onClick={() => openGameDetails(game.id)}
                className="relative aspect-[4/3] bg-slate-800 cursor-pointer group overflow-hidden"
              >
                <img
                  src={game.artworkUrl}
                  alt={game.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <div className="absolute bottom-3.5 left-4 right-4 text-white">
                  <p className="text-xs text-slate-200">
                    {game.category} · {game.capacityLabel}
                  </p>
                  <h2 className="font-display text-xl font-bold tracking-tight mt-0.5">
                    {game.title}
                  </h2>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`font-semibold ${
                        isPlayable
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {!isEnabled
                        ? 'Disabled by Owner'
                        : game.status === 'playable'
                        ? 'Live Multiplayer Ready'
                        : 'Coming Soon'}
                    </span>
                    {game.featured && (
                      <span className="text-slate-500 dark:text-slate-400">Featured</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {game.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {game.status === 'playable' ? (
                    <>
                      <button
                        onClick={() => handlePlay(game.id, false)}
                        disabled={!isEnabled || busyId === game.id}
                        className="flex-1 min-w-[115px] py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Play Public</span>
                      </button>
                      <button
                        onClick={() => handlePlay(game.id, true)}
                        disabled={!isEnabled || busyId === game.id}
                        className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                        title="Create Private Invite Room"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Private</span>
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => openGameDetails(game.id)}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                    >
                      Coming Soon · View Details
                    </button>
                  )}
                  <button
                    onClick={() => openGameDetails(game.id)}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Details
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Active Public Rooms */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Open Multiplayer Rooms</h2>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {rooms.length} Active
          </span>
        </div>

        {rooms.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No active rooms right now. Create a Public or Private room above to start playing.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {rooms.map((room) => (
              <div
                key={room.roomId}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-sm font-bold flex items-center gap-1.5">
                    {room.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                    <span>{room.roomId}</span>
                    <span className="text-[11px] font-sans font-semibold text-slate-500 dark:text-slate-400">
                      ({room.isPrivate ? 'Private' : 'Public'})
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                    {GAME_CATALOG.find((g) => g.id === room.gameId)?.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                    <Users className="w-3 h-3" />
                    <span>
                      {room.playerCount}/{room.maxPlayers} · Host: {room.hostUsername}
                    </span>
                  </p>
                </div>
                <button
                  onClick={() => joinRoom(room.roomId).catch((e) => setError(e.message))}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
