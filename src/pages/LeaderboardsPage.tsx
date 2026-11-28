import React from 'react';
import { Info, Trophy } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { RoleInlineTag } from '../components/IdentityBadge';

export const LeaderboardsPage: React.FC = () => {
  const { snakeState, boardState, currentRoom } = usePlatform();

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Leaderboards
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Non-persistent preview · Live active-match standings only.
        </p>
      </div>

      {/* Mandatory Privacy Disclosure */}
      <section className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-5 flex items-start gap-3">
        <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1">
          <p className="font-semibold">Non-Persistent Leaderboard Placeholder</p>
          <p>
            Per AWAIS WORLD&apos;s strict privacy policy, permanent rankings, historical scores, wins, losses, and match histories are never stored or collected. Only temporary, real-time standings from your currently active match (if seated in a room) appear below and are erased when the room closes.
          </p>
        </div>
      </section>

      {/* Live Snake IO Standings if in Snake IO */}
      {currentRoom?.gameId === 'snake-arena' && snakeState ? (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              <span>Live Snake IO Standings (Room {currentRoom.roomId})</span>
            </h2>
            <span className="text-xs font-mono text-slate-500">Temporary Session Data</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...snakeState.snakes]
              .sort((a, b) => b.score - a.score)
              .map((s, idx) => (
                <div key={s.sessionId} className="py-3 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400 w-5">{idx + 1}.</span>
                    <span className="font-semibold">{s.username}</span>
                    <RoleInlineTag role={s.role} />
                  </div>
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                    Length {s.segments.length} · Score {s.score} · {s.alive ? 'Alive' : 'Eliminated'}
                  </div>
                </div>
              ))}
          </div>
        </section>
      ) : currentRoom?.gameId === 'awais-world' && boardState ? (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              <span>Live AWAIS WORLD Balances (Room {currentRoom.roomId})</span>
            </h2>
            <span className="text-xs font-mono text-slate-500">Temporary Session Data</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...boardState.players]
              .sort((a, b) => b.cash - a.cash)
              .map((p, idx) => (
                <div key={p.sessionId} className="py-3 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400 w-5">{idx + 1}.</span>
                    <span className="font-semibold">{p.username}</span>
                    <RoleInlineTag role={p.role} />
                  </div>
                  <div className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {p.bankrupt ? 'Bankrupt' : `$${p.cash.toLocaleString()}`}
                  </div>
                </div>
              ))}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm font-semibold">No Active Match Standings</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Join an active Snake IO or AWAIS WORLD match to view temporary live session standings here. Permanent rankings are intentionally disabled.
          </p>
        </section>
      )}
    </div>
  );
};
