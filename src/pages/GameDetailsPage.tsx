import React, { useState } from 'react';
import { ArrowLeft, Lock, Plus, Users } from 'lucide-react';
import {
  AWAIS_BOARD_SPACES,
  BOARD_VALIDATION_SUMMARY,
  GAME_CATALOG,
  PROPERTY_GROUP_META,
} from '../shared/awaisBoardData';
import { PropertyGroupId } from '../shared/types';
import { usePlatform } from '../context/PlatformContext';

export const GameDetailsPage: React.FC = () => {
  const {
    selectedGameId,
    platformStatus,
    rooms,
    setActiveNav,
    createRoom,
    joinRoom,
  } = usePlatform();

  const game = GAME_CATALOG.find((g) => g.id === selectedGameId) || GAME_CATALOG[0];
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(game.maxPlayers);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isEnabled = platformStatus?.gameAvailability?.[game.id] ?? true;
  const gameRooms = rooms.filter((r) => r.gameId === game.id);

  const handleCreate = async () => {
    setError(null);
    setBusy(true);
    try {
      await createRoom(game.id, isPrivate, maxPlayers);
      setActiveNav('games');
    } catch (err: any) {
      setError(err?.message || 'Unable to create room.');
    } finally {
      setBusy(false);
    }
  };

  const groupKeys: PropertyGroupId[] = [
    'golden',
    'light_blue',
    'pink',
    'orange',
    'red',
    'yellow',
    'green',
    'dark_blue',
  ];

  return (
    <div className="space-y-8">
      <button
        onClick={() => setActiveNav('games')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Game Library</span>
      </button>

      {/* Hero Split */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-2 items-stretch">
        <div className="aspect-[4/3] lg:aspect-auto lg:h-full bg-slate-800">
          <img
            src={game.artworkUrl}
            alt={game.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {game.category} · {game.capacityLabel} ·{' '}
              {!isEnabled
                ? 'Disabled by Owner'
                : game.status === 'playable'
                ? 'Live Multiplayer'
                : 'Coming Soon'}
            </p>
            <h1 className="font-display text-3xl font-extrabold tracking-tight">
              {game.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {game.description}
            </p>

            <div className="space-y-2 pt-2">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Game Overview
              </h2>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                {game.rulesSummary.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </div>

          {game.status === 'playable' ? (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Room Privacy
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsPrivate(!isPrivate)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                    <span>{isPrivate ? 'Private (Code/Link)' : 'Public Lobby'}</span>
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Room Capacity
                  </label>
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    {Array.from(
                      { length: game.maxPlayers - game.minPlayers + 1 },
                      (_, i) => game.minPlayers + i
                    ).map((n) => (
                      <option key={n} value={n}>
                        Up to {n} Players
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
              )}

              <button
                onClick={handleCreate}
                disabled={!isEnabled || busy}
                className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{isEnabled ? `Launch ${game.title} Room` : 'Disabled by Owner'}</span>
              </button>
            </div>
          ) : (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300">
                This game is part of the approved AWAIS WORLD library and is currently marked Coming Soon. Its multiplayer ruleset and server engine will be connected in a dedicated release.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Rooms for this Game */}
      {game.status === 'playable' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="font-display text-lg font-bold">Active {game.title} Rooms</h2>
          {gameRooms.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active rooms for {game.title}. Launch a new room above.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {gameRooms.map((r) => (
                <div
                  key={r.roomId}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <p className="font-mono text-sm font-bold">{r.roomId}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      <span>
                        {r.playerCount}/{r.maxPlayers} · {r.hostUsername}
                      </span>
                    </p>
                  </div>
                  <button
                    onClick={() => joinRoom(r.roomId).then(() => setActiveNav('games')).catch((e) => setError(e.message))}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold"
                  >
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* AWAIS WORLD Property Groups & Board Specification */}
      {game.id === 'awais-world' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold">
                Board & Property Specification
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {BOARD_VALIDATION_SUMMARY.totalSpaces} Board Spaces · {BOARD_VALIDATION_SUMMARY.totalProperties} Cities · {BOARD_VALIDATION_SUMMARY.totalGroups} Color Groups · {BOARD_VALIDATION_SUMMARY.railways} Railways · {BOARD_VALIDATION_SUMMARY.utilities} Utilities
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {groupKeys.map((gKey) => {
              const meta = PROPERTY_GROUP_META[gKey];
              const cities = AWAIS_BOARD_SPACES.filter((s) => s.group === gKey);
              return (
                <div
                  key={gKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div
                    className="h-2.5 w-full"
                    style={{ backgroundColor: meta.hex }}
                  />
                  <div className="p-4 space-y-2">
                    <h3 className="text-sm font-bold">{meta.name}</h3>
                    {gKey === 'golden' && (
                      <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                        Awais&apos;s Most Favourite Places
                      </p>
                    )}
                    <ul className="space-y-1.5 text-xs">
                      {cities.map((c) => (
                        <li
                          key={c.index}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className={gKey === 'golden' ? 'font-bold text-sm' : 'font-medium'}>
                            {c.name}
                            {c.specialCategory === 'best_linked' && (
                              <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                Best Linked Places
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            ${c.price}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
