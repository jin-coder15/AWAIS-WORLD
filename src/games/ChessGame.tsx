import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Flag,
  Handshake,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { ChessColor, ChessPiece, ChessPieceType } from '../shared/types';
import { GoldenCrownIcon, RoleInlineTag, SilverCrownIcon } from '../components/IdentityBadge';
import {
  buildRoomInviteLink,
  RoomStatusBanners,
  RoomSyncFallback,
} from '../components/RoomControlBanner';
import { soundFx } from '../utils/sound';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const PIECE_UNICODE: Record<ChessColor, Record<ChessPieceType, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const ChessPieceSvg: React.FC<{ piece: ChessPiece }> = ({ piece }) => {
  const isWhite = piece.color === 'w';
  return (
    <span
      className={`select-none text-[clamp(1.35rem,6.5vw,2.25rem)] leading-none transition-transform ${
        isWhite
          ? 'text-white drop-shadow-[0_2px_2px_rgba(15,23,42,0.85)]'
          : 'text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]'
      }`}
      aria-label={`${isWhite ? 'White' : 'Black'} ${piece.type}`}
    >
      {PIECE_UNICODE[piece.color][piece.type]}
    </span>
  );
};

export const ChessGame: React.FC = () => {
  const { session, currentRoom, chessState, leaveRoom, sendGameAction, kickFromRoom } = usePlatform();

  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [promotionChoice, setPromotionChoice] = useState<{ from: string; to: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const prevMoveCount = useRef<number>(0);

  useEffect(() => {
    if (!chessState) return;
    if (chessState.moveHistory.length > prevMoveCount.current && prevMoveCount.current >= 0) {
      if (chessState.moveHistory.length > 0) soundFx.playTap();
    }
    prevMoveCount.current = chessState.moveHistory.length;
    // Clear local selection when turn/board updates
    setSelectedSq(null);
    setPromotionChoice(null);
  }, [chessState?.moveHistory.length, chessState?.status]);

  if (!session || !currentRoom) return null;
  if (!chessState) return <RoomSyncFallback gameTitle="Chess with Awais" />;

  const mySeat = chessState.players.find((p) => p.sessionId === session.sessionId) || null;
  const whiteSeat = chessState.players.find((p) => p.color === 'w') || null;
  const blackSeat = chessState.players.find((p) => p.color === 'b') || null;
  const isStaff = session.role === 'owner' || session.role === 'admin';
  const isMyTurn = Boolean(mySeat && chessState.status === 'playing' && mySeat.color === chessState.turn);
  const flipped = mySeat?.color === 'b';

  const rowOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const legalForSelected = selectedSq ? chessState.legalMoves[selectedSq] || [] : [];

  const handleSquareClick = (sq: string, piece: ChessPiece | null) => {
    if (!isMyTurn || !mySeat) return;

    // Check if clicking a legal move destination for the selected piece
    if (selectedSq) {
      const hint = legalForSelected.find((h) => h.to === sq);
      if (hint) {
        if (hint.promotionRequired) {
          setPromotionChoice({ from: selectedSq, to: sq });
          return;
        }
        sendGameAction({ type: 'make_move', from: selectedSq, to: sq });
        setSelectedSq(null);
        return;
      }
    }

    // Select own piece if it has legal moves (or highlight own piece)
    if (piece && piece.color === mySeat.color) {
      setSelectedSq(sq === selectedSq ? null : sq);
      return;
    }

    setSelectedSq(null);
  };

  const handlePromote = (promo: ChessPieceType) => {
    if (!promotionChoice) return;
    sendGameAction({
      type: 'make_move',
      from: promotionChoice.from,
      to: promotionChoice.to,
      promotion: promo,
    });
    setPromotionChoice(null);
    setSelectedSq(null);
  };

  const copyInvite = () => {
    const link = buildRoomInviteLink(currentRoom);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderPlayerCard = (seat: typeof whiteSeat, colorLabel: 'White' | 'Black') => {
    if (!seat) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-3.5 text-xs text-slate-500">
          Waiting for {colorLabel} player to join room {currentRoom.roomId}...
        </div>
      );
    }

    const isOwner = seat.role === 'owner';
    const isAdmin = seat.role === 'admin';
    const isActiveTurn = chessState.status === 'playing' && chessState.turn === seat.color;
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

    const captured = seat.color === 'w' ? chessState.capturedByWhite : chessState.capturedByBlack;
    const capturedColor: ChessColor = seat.color === 'w' ? 'b' : 'w';

    return (
      <div
        className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-all ${cardClasses} ${
          isActiveTurn ? 'ring-2 ring-emerald-500' : ''
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              seat.color === 'w'
                ? 'bg-white text-slate-900 border-slate-300'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {isOwner ? (
              <GoldenCrownIcon className="w-6 h-6" />
            ) : isAdmin ? (
              <SilverCrownIcon className="w-6 h-6" />
            ) : (
              <span className="text-xl leading-none">{seat.color === 'w' ? '♔' : '♚'}</span>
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
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>{colorLabel} Pieces</span>
              {isActiveTurn && (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  · Active Turn
                </span>
              )}
            </p>
            {captured.length > 0 && (
              <div className="flex items-center gap-0.5 text-sm mt-1">
                {captured.map((pt, i) => (
                  <span key={i}>{PIECE_UNICODE[capturedColor][pt]}</span>
                ))}
              </div>
            )}
          </div>
        </div>

        {canKick && (
          <button
            onClick={() => kickFromRoom(seat.sessionId, currentRoom.roomId).catch(() => {})}
            className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
            title={`Remove ${seat.username} from room`}
          >
            <Ban className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  const topSeat = flipped ? whiteSeat : blackSeat;
  const topLabel = flipped ? 'White' : 'Black';
  const bottomSeat = flipped ? blackSeat : whiteSeat;
  const bottomLabel = flipped ? 'Black' : 'White';

  const resultHeadline = (() => {
    if (chessState.status !== 'finished') return null;
    if (chessState.resultReason === 'checkmate') {
      return `Checkmate! ${chessState.winnerUsername} Wins`;
    }
    if (chessState.resultReason === 'resignation') {
      return `${chessState.winnerUsername} Wins by Resignation`;
    }
    if (chessState.resultReason === 'opponent_left') {
      return `${chessState.winnerUsername} Wins (Opponent Left)`;
    }
    if (chessState.result === 'draw') {
      const map: Record<string, string> = {
        stalemate: 'Draw by Stalemate',
        insufficient_material: 'Draw by Insufficient Material',
        fifty_move_rule: 'Draw by 50-Move Rule',
        threefold_repetition: 'Draw by Threefold Repetition',
        agreement: 'Draw by Mutual Agreement',
      };
      return map[chessState.resultReason || ''] || 'Match Drawn';
    }
    return 'Match Complete';
  })();

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-xl font-extrabold">Chess with Awais</h1>
            <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
              Room {currentRoom.roomId}
            </span>
            {chessState.inCheck && chessState.status === 'playing' && (
              <span className="text-xs font-bold text-red-600 dark:text-red-400">
                · {chessState.inCheck === 'w' ? 'White' : 'Black'} King in Check!
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Select a piece to view legal destination dots · Server-validated FIDE rules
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

      {chessState.status === 'waiting' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 font-medium">
          Waiting for a second player to join Room {currentRoom.roomId}. The full Chess board is ready and will activate automatically when your opponent enters.
        </div>
      )}

      {/* Main Board + Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-3">
          {renderPlayerCard(topSeat, topLabel)}

          {/* Checkmate / Result Banner */}
          {chessState.status === 'finished' && resultHeadline && (
            <div
              className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                chessState.resultReason === 'checkmate'
                  ? 'bg-red-600/15 border-red-500 text-red-800 dark:text-red-200'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div>
                <p className="font-display text-lg font-extrabold">{resultHeadline}</p>
                <p className="text-xs opacity-85">
                  {chessState.resultReason === 'checkmate'
                    ? 'The defeated King is highlighted in red on the board.'
                    : 'Click Rematch below to play another game with swapped colors.'}
                </p>
              </div>
              {mySeat && chessState.players.length === 2 && (
                <button
                  onClick={() => sendGameAction({ type: 'vote_rematch' })}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {chessState.rematchVotes.includes(session.sessionId)
                      ? `Waiting Opponent (${chessState.rematchVotes.length}/2)`
                      : `Rematch (${chessState.rematchVotes.length}/2)`}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* 8x8 Chess Board */}
          <div className="relative rounded-2xl overflow-hidden border-2 border-slate-800 bg-slate-900 shadow-lg max-w-[560px] mx-auto">
            <div className="grid grid-cols-8 aspect-square">
              {rowOrder.map((r) =>
                colOrder.map((c) => {
                  const sq = `${FILES[c]}${RANKS[r]}`;
                  const piece = chessState.board[r][c];
                  const isDarkSq = (r + c) % 2 === 1;
                  const isSelected = selectedSq === sq;
                  const hint = legalForSelected.find((h) => h.to === sq);
                  const isLastMove =
                    chessState.lastMove?.from === sq || chessState.lastMove?.to === sq;
                  const isCheckmateKing = chessState.checkmateKingSquare === sq;
                  const isCheckKing =
                    !isCheckmateKing &&
                    chessState.inCheck &&
                    piece?.type === 'k' &&
                    piece.color === chessState.inCheck;

                  let bgClass = isDarkSq ? 'bg-slate-600' : 'bg-amber-100';
                  if (isLastMove) bgClass = isDarkSq ? 'bg-amber-700/80' : 'bg-amber-300';
                  if (isSelected) bgClass = 'bg-emerald-500';
                  if (isCheckKing) bgClass = 'bg-orange-500';
                  if (isCheckmateKing) bgClass = 'bg-red-600 ring-4 ring-inset ring-red-300';

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareClick(sq, piece)}
                      className={`relative flex items-center justify-center aspect-square transition-colors ${bgClass} focus:outline-none`}
                      aria-label={`Square ${sq}`}
                    >
                      {/* Coordinate labels on left edge & bottom rank */}
                      {c === colOrder[0] && (
                        <span
                          className={`absolute top-0.5 left-1 text-[10px] font-mono font-bold ${
                            isDarkSq ? 'text-amber-100/75' : 'text-slate-700/75'
                          }`}
                        >
                          {RANKS[r]}
                        </span>
                      )}
                      {r === rowOrder[7] && (
                        <span
                          className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-bold ${
                            isDarkSq ? 'text-amber-100/75' : 'text-slate-700/75'
                          }`}
                        >
                          {FILES[c]}
                        </span>
                      )}

                      {piece && <ChessPieceSvg piece={piece} />}

                      {/* Legal move indicators */}
                      {hint && !hint.isCapture && (
                        <span className="absolute w-3.5 h-3.5 rounded-full bg-emerald-500/80 shadow-sm pointer-events-none" />
                      )}
                      {hint && hint.isCapture && (
                        <span className="absolute inset-1 rounded-full border-4 border-emerald-400/90 pointer-events-none" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* Pawn Promotion Selector Overlay */}
            {promotionChoice && (
              <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-20">
                <div className="rounded-2xl bg-slate-900 border border-amber-400/40 p-5 text-center space-y-3 text-white">
                  <p className="font-display text-base font-bold">Promote Pawn</p>
                  <div className="flex items-center gap-3">
                    {(['q', 'r', 'b', 'n'] as ChessPieceType[]).map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => handlePromote(pt)}
                        className="w-14 h-14 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 border border-slate-700 text-3xl flex items-center justify-center transition-colors"
                      >
                        {PIECE_UNICODE[mySeat?.color || 'w'][pt]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {renderPlayerCard(bottomSeat, bottomLabel)}
        </div>

        {/* Right Controls & Move List */}
        <aside className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-5">
          {chessState.status === 'playing' && mySeat && (
            <div className="space-y-3">
              <h2 className="font-display text-sm font-bold">Match Controls</h2>

              {chessState.drawOfferBy && chessState.drawOfferBy !== mySeat.color && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3 space-y-2">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                    Opponent offered a Draw
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => sendGameAction({ type: 'respond_draw', accept: true })}
                      className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold"
                    >
                      Accept Draw
                    </button>
                    <button
                      onClick={() => sendGameAction({ type: 'respond_draw', accept: false })}
                      className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={() => sendGameAction({ type: 'offer_draw' })}
                  disabled={chessState.drawOfferBy === mySeat.color}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  <span>
                    {chessState.drawOfferBy === mySeat.color ? 'Draw Offered' : 'Offer Draw'}
                  </span>
                </button>
                <button
                  onClick={() => sendGameAction({ type: 'resign' })}
                  className="flex-1 py-2 px-3 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Resign</span>
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">Move Log</h2>
              <span className="font-mono text-xs text-slate-500">
                {chessState.moveHistory.length} Moves
              </span>
            </div>
            {chessState.moveHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No moves played yet.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto grid grid-cols-2 gap-1.5 text-xs font-mono">
                {chessState.moveHistory.map((m, idx) => (
                  <div
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 flex items-center justify-between"
                  >
                    <span className="text-slate-400">
                      {m.color === 'w' ? `${m.moveNumber}.` : `${m.moveNumber}...`}
                    </span>
                    <span className="font-semibold">{m.notation}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
