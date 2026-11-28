import React, { useEffect, useRef, useState } from 'react';
import { Ban, Check, Copy, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { GoldenCrownIcon, RoleInlineTag, SilverCrownIcon } from '../components/IdentityBadge';
import {
  buildRoomInviteLink,
  RoomStatusBanners,
  RoomSyncFallback,
} from '../components/RoomControlBanner';
import { soundFx } from '../utils/sound';

export const TicTacToeGame: React.FC = () => {
  const { session, currentRoom, tttState, leaveRoom, sendGameAction, kickFromRoom } = usePlatform();
  const [copied, setCopied] = useState(false);
  const prevMoveCount = useRef<number>(0);

  useEffect(() => {
    if (!tttState) return;
    if (tttState.moveCount > prevMoveCount.current) {
      soundFx.playTap();
    }
    prevMoveCount.current = tttState.moveCount;
  }, [tttState?.moveCount]);

  if (!session || !currentRoom) return null;
  if (!tttState) return <RoomSyncFallback gameTitle="Tic Tac Toe with Awais" />;

  const mySeat = tttState.players.find((p) => p.sessionId === session.sessionId) || null;
  const xSeat = tttState.players.find((p) => p.mark === 'X') || null;
  const oSeat = tttState.players.find((p) => p.mark === 'O') || null;
  const isStaff = session.role === 'owner' || session.role === 'admin';
  const isMyTurn = Boolean(mySeat && tttState.status === 'playing' && mySeat.mark === tttState.turn);

  const copyInvite = () => {
    const link = buildRoomInviteLink(currentRoom);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderSeatCard = (seat: typeof xSeat, mark: 'X' | 'O') => {
    if (!seat) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
          Waiting for Player {mark} to join Room {currentRoom.roomId}...
        </div>
      );
    }
    const isOwner = seat.role === 'owner';
    const isAdmin = seat.role === 'admin';
    const activeTurn = tttState.status === 'playing' && tttState.turn === mark;
    const canKick =
      isStaff &&
      seat.sessionId !== session.sessionId &&
      seat.role !== 'owner' &&
      !(session.role === 'admin' && seat.role === 'admin');

    const cardClasses = isOwner
      ? 'bg-gradient-to-r from-slate-200 via-amber-100 to-amber-200 dark:from-slate-800 dark:via-amber-950/60 dark:to-slate-800 border-amber-400'
      : isAdmin
      ? 'bg-gradient-to-r from-amber-100 via-amber-50 to-slate-200 dark:from-amber-950/50 dark:via-slate-900 dark:to-slate-800 border-slate-300 dark:border-amber-500/50'
      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';

    return (
      <div
        className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${cardClasses} ${
          activeTurn ? 'ring-2 ring-emerald-500' : ''
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center font-display text-xl font-extrabold shrink-0 border ${
              mark === 'X'
                ? 'bg-sky-500/15 border-sky-400/50 text-sky-600 dark:text-sky-300'
                : 'bg-amber-500/15 border-amber-400/50 text-amber-600 dark:text-amber-300'
            }`}
          >
            {isOwner ? (
              <GoldenCrownIcon className="w-6 h-6" />
            ) : isAdmin ? (
              <SilverCrownIcon className="w-6 h-6" />
            ) : (
              mark
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold truncate">
                {seat.username}
                {seat.sessionId === session.sessionId && ' (You)'}
              </p>
              <RoleInlineTag role={seat.role} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Playing as <strong className="font-mono">{mark}</strong>
              {activeTurn && (
                <span className="ml-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  · Active Turn
                </span>
              )}
            </p>
          </div>
        </div>

        {canKick && (
          <button
            onClick={() => kickFromRoom(seat.sessionId, currentRoom.roomId).catch(() => {})}
            className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
            title={`Kick ${seat.username}`}
          >
            <Ban className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-xl font-extrabold">Tic Tac Toe with Awais</h1>
            <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
              Room {currentRoom.roomId}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tttState.status === 'waiting'
              ? 'Waiting for a second player to join...'
              : tttState.status === 'playing'
              ? isMyTurn
                ? `Your turn (${mySeat?.mark})`
                : `Waiting for ${tttState.turn}'s move`
              : tttState.isDraw
              ? 'Match ended in a Draw!'
              : `Winner: ${tttState.winnerUsername} (${tttState.winnerMark})`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={copyInvite}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Invite Copied' : 'Copy Invite Link'}</span>
          </button>
          <button
            onClick={leaveRoom}
            className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      <RoomStatusBanners />

      {/* Player Seats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {renderSeatCard(xSeat, 'X')}
        {renderSeatCard(oSeat, 'O')}
      </div>

      {/* Match Result Banner */}
      {tttState.status === 'finished' && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Trophy className="w-6 h-6 text-amber-500 shrink-0" />
            <div>
              <p className="font-display text-lg font-extrabold">
                {tttState.isDraw
                  ? 'Round Drawn!'
                  : `${tttState.winnerUsername} Wins (${tttState.winnerMark})!`}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Vote rematch to swap X and O and play again.
              </p>
            </div>
          </div>

          {mySeat && tttState.players.length === 2 && (
            <button
              onClick={() => sendGameAction({ type: 'vote_rematch' })}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {tttState.rematchVotes.includes(session.sessionId)
                  ? `Waiting Opponent (${tttState.rematchVotes.length}/2)`
                  : `Rematch (${tttState.rematchVotes.length}/2)`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 3x3 Board */}
      <div className="w-full max-w-sm mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 sm:p-5 shadow-lg">
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3 aspect-square">
          {tttState.board.map((cell, idx) => {
            const isWinCell = tttState.winningLine?.includes(idx) ?? false;
            const clickable = isMyTurn && cell === null;
            return (
              <button
                key={idx}
                type="button"
                disabled={!clickable}
                onClick={() => sendGameAction({ type: 'make_move', index: idx })}
                className={`rounded-2xl border-2 flex items-center justify-center font-display text-[clamp(2.1rem,11vw,3rem)] font-extrabold transition-all ${
                  isWinCell
                    ? 'bg-emerald-500/20 border-emerald-500 scale-[1.02]'
                    : clickable
                    ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-amber-400 cursor-pointer'
                    : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 cursor-default'
                }`}
                aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ''}`}
              >
                {cell === 'X' && <span className="text-sky-500">X</span>}
                {cell === 'O' && <span className="text-amber-500">O</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
