import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Home,
  MapPin,
  Power,
  RotateCcw,
  ScrollText,
  Users,
} from 'lucide-react';
import { AWAIS_BOARD_SPACES, PROPERTY_GROUP_META } from '../../shared/awaisBoardData';
import {
  AwaisBoardGameState,
  BoardPlayerState,
  BoardSpaceDefinition,
  BoardTransactionEvent,
} from '../../shared/types';
import { RoleInlineTag } from '../IdentityBadge';
import { BoardTokenPiece } from './BoardIllustrations';

interface MonopolyRightPanelProps {
  boardState: AwaisBoardGameState;
  mySessionId: string;
  isHost: boolean;
  isStaff: boolean;
  canKickPlayer: (p: BoardPlayerState) => boolean;
  onRequestKickPlayer: (p: BoardPlayerState) => void;
  onOpenTradeModal: () => void;
  onSelectProperty: (space: BoardSpaceDefinition) => void;
  onAction: (payload: Record<string, any>, fx?: 'coin' | 'tap') => void;
  onRequestTerminateRoom: () => void;
}

export const MonopolyRightPanel: React.FC<MonopolyRightPanelProps> = ({
  boardState,
  mySessionId,
  isHost,
  isStaff,
  canKickPlayer,
  onRequestKickPlayer,
  onOpenTradeModal,
  onSelectProperty,
  onAction,
  onRequestTerminateRoom,
}) => {
  const [confirmBankruptcy, setConfirmBankruptcy] = useState(false);

  // Floating server-driven cash transaction animations per player
  const [floatingTx, setFloatingTx] = useState<BoardTransactionEvent[]>([]);
  const seenTxIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef<boolean>(false);

  useEffect(() => {
    const txs = boardState.recentTransactions || [];
    if (!initializedRef.current) {
      // Seed existing transaction IDs on initial room mount so we don't replay stale history
      for (const tx of txs) seenTxIdsRef.current.add(tx.id);
      initializedRef.current = true;
      return;
    }

    const newlyAdded: BoardTransactionEvent[] = [];
    for (const tx of txs) {
      if (!seenTxIdsRef.current.has(tx.id)) {
        seenTxIdsRef.current.add(tx.id);
        newlyAdded.push(tx);
      }
    }
    if (newlyAdded.length === 0) return;

    setFloatingTx((prev) => [...prev, ...newlyAdded]);
    const timer = setTimeout(() => {
      const removeSet = new Set(newlyAdded.map((t) => t.id));
      setFloatingTx((prev) => prev.filter((item) => !removeSet.has(item.id)));
    }, 2200);

    return () => clearTimeout(timer);
  }, [boardState.recentTransactions]);

  const playersById = useMemo(() => {
    const map = new Map<string, BoardPlayerState>();
    for (const p of boardState.players) map.set(p.sessionId, p);
    return map;
  }, [boardState.players]);

  const currentTurnSid = boardState.turnOrder[boardState.currentTurnIndex];
  const myPlayer = playersById.get(mySessionId) || null;
  const incomingTrades = boardState.activeTrades.filter((t) => t.toSessionId === mySessionId);
  const outgoingTrades = boardState.activeTrades.filter((t) => t.fromSessionId === mySessionId);

  const myProperties = useMemo(() => {
    return Object.entries(boardState.properties)
      .filter(([, pr]) => pr.ownerSessionId === mySessionId)
      .map(([idxStr, pr]) => ({
        space: AWAIS_BOARD_SPACES[Number(idxStr)],
        ownership: pr,
      }))
      .filter((item) => Boolean(item.space))
      .sort((a, b) => a.space.index - b.space.index);
  }, [boardState.properties, mySessionId]);

  const canCreateTrade =
    boardState.status === 'playing' &&
    Boolean(myPlayer && !myPlayer.bankrupt) &&
    boardState.players.filter((p) => !p.bankrupt).length >= 2;

  const isMyTurn = boardState.status === 'playing' && currentTurnSid === mySessionId;
  const isMyDebt =
    boardState.status === 'playing' &&
    boardState.turnPhase === 'resolve_debt' &&
    boardState.pendingDebt?.debtorSessionId === mySessionId;

  const canDeclareBankruptcy = Boolean(
    boardState.status === 'playing' &&
      myPlayer &&
      !myPlayer.bankrupt &&
      (isMyTurn || isMyDebt)
  );

  return (
    <div className="space-y-3 min-w-0">
      {/* 1. PLAYERS */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Players</span>
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            {boardState.players.filter((p) => !p.bankrupt).length} active
          </span>
        </div>

        <div className="space-y-2">
          {boardState.players.map((p) => {
            const isTurn = boardState.status === 'playing' && p.sessionId === currentTurnSid;
            const deedCount = Object.values(boardState.properties).filter(
              (pr) => pr.ownerSessionId === p.sessionId
            ).length;
            const spaceName = AWAIS_BOARD_SPACES[p.position]?.name || 'GO';
            const showKick = canKickPlayer(p);
            const playerDeltas = floatingTx.filter((t) => t.sessionId === p.sessionId);

            return (
              <div
                key={p.sessionId}
                className={`relative rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                  p.bankrupt
                    ? 'opacity-55 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                    : isTurn
                    ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BoardTokenPiece player={p} compact />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <p className="text-xs font-extrabold truncate">
                        {p.username}
                        {p.sessionId === mySessionId && (
                          <span className="ml-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            (You)
                          </span>
                        )}
                      </p>
                      {isTurn && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold uppercase">
                          Turn
                        </span>
                      )}
                      {p.inJail && !p.bankrupt && (
                        <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-700 dark:text-orange-300 text-[9px] font-bold">
                          Jail
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <RoleInlineTag role={p.role} /> · {deedCount} deeds ·{' '}
                      {p.bankrupt ? 'Bankrupt' : spaceName}
                    </p>
                  </div>
                </div>

                <div className="relative flex items-center gap-1.5 shrink-0">
                  {/* Floating +$X / -$X Cash Transaction Animation */}
                  {playerDeltas.length > 0 && (
                    <div className="pointer-events-none absolute -top-6 right-0 flex flex-col items-end gap-0.5 z-20">
                      {playerDeltas.slice(-2).map((tx) => (
                        <span
                          key={tx.id}
                          className={`tx-float-anim font-mono text-xs font-extrabold px-2 py-0.5 rounded-md shadow-sm whitespace-nowrap ${
                            tx.delta >= 0
                              ? 'bg-emerald-600 text-white'
                              : 'bg-red-600 text-white'
                          }`}
                        >
                          {tx.delta >= 0
                            ? `+$${tx.delta.toLocaleString()}`
                            : `-$${Math.abs(tx.delta).toLocaleString()}`}
                        </span>
                      ))}
                    </div>
                  )}

                  <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    ${p.cash.toLocaleString()}
                  </span>

                  {showKick && (
                    <button
                      type="button"
                      onClick={() => onRequestKickPlayer(p)}
                      title={`Kick ${p.username}`}
                      className="px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70 text-[10px] font-semibold transition-colors"
                    >
                      Kick
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. TRADES */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-amber-500" />
            <span>Trades</span>
          </h2>
          {canCreateTrade && (
            <button
              type="button"
              onClick={onOpenTradeModal}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Create Trade</span>
            </button>
          )}
        </div>

        {incomingTrades.length === 0 && outgoingTrades.length === 0 ? (
          <p className="text-xs text-slate-400">
            {canCreateTrade
              ? 'No active trade offers. Click Create Trade to propose a deal.'
              : 'Trade offers will appear here once the match starts.'}
          </p>
        ) : (
          <div className="space-y-2">
            {incomingTrades.map((t) => {
              const sender = playersById.get(t.fromSessionId);
              return (
                <div
                  key={t.tradeId}
                  className="rounded-xl bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 space-y-2 text-xs"
                >
                  <p className="font-bold">From {sender?.username || 'Player'}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Offers: ${t.offerCash.toLocaleString()}
                    {t.offerProperties.length > 0 &&
                      ` + ${t.offerProperties
                        .map((i) => AWAIS_BOARD_SPACES[i].name)
                        .join(', ')}`}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Requests: ${t.requestCash.toLocaleString()}
                    {t.requestProperties.length > 0 &&
                      ` + ${t.requestProperties
                        .map((i) => AWAIS_BOARD_SPACES[i].name)
                        .join(', ')}`}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'accept_trade', tradeId: t.tradeId }, 'coin')}
                      className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'reject_trade', tradeId: t.tradeId }, 'tap')}
                      className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}

            {outgoingTrades.map((t) => {
              const target = playersById.get(t.toSessionId);
              return (
                <div
                  key={t.tradeId}
                  className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate">
                    Sent to <span className="font-bold">{target?.username}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'cancel_trade', tradeId: t.tradeId }, 'tap')}
                    className="text-red-600 dark:text-red-400 font-bold shrink-0 hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. MY PROPERTIES */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-500" />
            <span>My Properties</span>
          </h2>
          <span className="font-mono text-[11px] text-slate-500">{myProperties.length} owned</span>
        </div>

        {!myPlayer ? (
          <p className="text-xs text-slate-400">
            Inspecting table as staff observer. Tap any board tile to inspect ownership &amp; rents.
          </p>
        ) : myProperties.length === 0 ? (
          <p className="text-xs text-slate-400">
            You do not own any properties yet. Land on unowned tiles or win auctions to collect
            deeds.
          </p>
        ) : (
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {myProperties.map(({ space, ownership }) => {
              const hex = space.group ? PROPERTY_GROUP_META[space.group].hex : '#475569';
              return (
                <button
                  key={space.index}
                  type="button"
                  onClick={() => onSelectProperty(space)}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 hover:bg-slate-100 dark:hover:bg-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-6 rounded-sm shrink-0"
                      style={{ backgroundColor: hex }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{space.name}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {space.group
                          ? PROPERTY_GROUP_META[space.group].name
                          : space.type === 'railway'
                          ? 'Railway'
                          : 'Utility'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {ownership.mortgaged ? (
                      <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-400 text-[10px] font-bold">
                        Mortgaged
                      </span>
                    ) : ownership.houses === 5 ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                        <Building2 className="w-2.5 h-2.5" />
                        <span>Hotel</span>
                      </span>
                    ) : ownership.houses > 0 ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                        <Home className="w-2.5 h-2.5" />
                        <span>{ownership.houses}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-400">
                        ${space.rents?.[0] || 25}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. OTHER ACTIONS + MATCH LEDGER */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
        <h2 className="font-display text-sm font-extrabold">Other Actions</h2>

        <div className="flex flex-wrap gap-2">
          {canDeclareBankruptcy && (
            <button
              type="button"
              onClick={() => setConfirmBankruptcy(true)}
              className="flex-1 min-w-[130px] py-2 px-3 rounded-xl border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Bankruptcy</span>
            </button>
          )}

          {isHost && boardState.status !== 'waiting' && (
            <button
              type="button"
              onClick={() => onAction({ type: 'reset_game' }, 'tap')}
              className="flex-1 min-w-[120px] py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Match</span>
            </button>
          )}

          {isStaff && (
            <button
              type="button"
              onClick={onRequestTerminateRoom}
              className="flex-1 min-w-[120px] py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Power className="w-3.5 h-3.5" />
              <span>End Room</span>
            </button>
          )}
        </div>

        {/* Compact Match Ledger */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <ScrollText className="w-3.5 h-3.5 text-slate-400" />
              <span>Match Ledger</span>
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              {boardState.matchStats?.turnsPlayed ?? 0} turns
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-slate-600 dark:text-slate-300 pr-1">
            {boardState.activityLog.length === 0 ? (
              <p className="text-slate-400">Events will appear once the match starts.</p>
            ) : (
              boardState.activityLog.slice(0, 15).map((entry) => (
                <p
                  key={entry.id}
                  className="leading-snug border-b border-slate-100 dark:border-slate-800/80 pb-1 last:border-0"
                >
                  {entry.text}
                </p>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bankruptcy Confirmation Modal */}
      {confirmBankruptcy && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmBankruptcy(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="font-display text-base font-extrabold">Declare Bankruptcy?</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Your cash and remaining properties will be surrendered and you will exit the active
              turn rotation for this match.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBankruptcy(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'declare_bankruptcy' }, 'tap');
                  setConfirmBankruptcy(false);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                Confirm Bankruptcy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
